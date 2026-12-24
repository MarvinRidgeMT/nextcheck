import hashlib
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from conftest import b64, join, join_as_phone, new_id, run_sql, start_circle


def test_starting_a_circle_uses_the_phones_own_ids(phone):
    rows = run_sql("SELECT id, circle_id FROM devices")

    assert [(str(r["id"]), str(r["circle_id"])) for r in rows] == [
        (phone.device_id, phone.circle_id)
    ]


def test_a_circle_or_device_id_already_in_use_is_refused(client, phone):
    for circle_id, device_id in [
        (phone.circle_id, new_id()),
        (new_id(), phone.device_id),
    ]:
        response = client.post(
            "/circles", json={"circleId": circle_id, "deviceId": device_id}
        )
        assert response.status_code == 409

    assert len(run_sql("SELECT 1 FROM circles")) == 1


def test_an_invite_lasts_10_minutes(phone):
    before = datetime.now(timezone.utc)

    response = phone.invite()

    assert response.status_code == 201
    lasts = datetime.fromisoformat(response.json()["expiresAt"]) - before
    assert abs(lasts - timedelta(minutes=10)) < timedelta(seconds=5)


def test_a_used_invite_is_refused(client, phone):
    invite = phone.invite().json()["invite"]
    assert join(client, phone.circle_id, invite).status_code == 201

    assert join(client, phone.circle_id, invite).status_code == 410


def test_an_invite_used_by_many_at_once_lets_in_only_one(client, phone):
    invite = phone.invite().json()["invite"]

    with ThreadPoolExecutor(8) as pool:
        codes = list(
            pool.map(
                lambda _: join(client, phone.circle_id, invite).status_code, range(8)
            )
        )

    assert sorted(codes) == [201] + [410] * 7


def test_an_expired_invite_is_refused(client, phone):
    invite = phone.invite().json()["invite"]
    run_sql("UPDATE invites SET expires_at = now() - interval '1 second'")

    assert join(client, phone.circle_id, invite).status_code == 410


def test_a_made_up_invite_is_refused(client, phone):
    assert join(client, phone.circle_id, "made-up").status_code == 410


def test_an_invite_does_not_open_another_circle_and_is_not_used_up(client, phone):
    stranger = start_circle(client)
    invite = phone.invite().json()["invite"]

    assert join(client, stranger.circle_id, invite).status_code == 410
    assert join(client, phone.circle_id, invite).status_code == 201


def test_joining_with_a_device_id_in_use_does_not_use_up_the_invite(client, phone):
    invite = phone.invite().json()["invite"]

    assert join(client, phone.circle_id, invite, phone.device_id).status_code == 409
    assert join(client, phone.circle_id, invite).status_code == 201


def test_joins_are_limited_to_10_a_minute_per_address(client, phone):
    guesses = [join(client, phone.circle_id, "wrong") for _ in range(10)]
    assert [r.status_code for r in guesses] == [410] * 10
    invite = phone.invite().json()["invite"]

    assert join(client, phone.circle_id, invite).status_code == 429

    elsewhere = TestClient(client.app, client=("203.0.113.9", 5000))
    elsewhere.portal = client.portal
    assert join(elsewhere, phone.circle_id, invite).status_code == 201


def test_a_revoked_device_gets_401_everywhere(client, phone):
    lost = join_as_phone(client, phone)

    assert phone.revoke(lost.device_id).status_code == 204

    assert lost.get().status_code == 401
    assert lost.post(lost.event()).status_code == 401
    assert lost.invite().status_code == 401
    assert lost.revoke(phone.device_id).status_code == 401
    assert phone.get().status_code == 200


@pytest.mark.parametrize("action", ["post events", "invite", "revoke"])
def test_a_request_under_way_when_its_device_is_revoked_does_nothing(
    client, phone, revoked_just_after_login, action
):
    response = {
        "post events": lambda: phone.post(phone.event()),
        "invite": phone.invite,
        "revoke": lambda: phone.revoke(phone.device_id),
    }[action]()

    assert response.status_code == 401
    assert run_sql("SELECT 1 FROM events") == []
    assert run_sql("SELECT 1 FROM invites") == []


def test_revoking_twice_is_fine(client, phone):
    lost = join_as_phone(client, phone)
    phone.revoke(lost.device_id)

    assert phone.revoke(lost.device_id).status_code == 204


def test_a_lost_phones_open_invites_stop_working(client, phone):
    lost = join_as_phone(client, phone)
    invite = lost.invite().json()["invite"]

    phone.revoke(lost.device_id)

    assert join(client, phone.circle_id, invite).status_code == 410


def test_a_device_in_another_circle_cannot_be_revoked(client, phone):
    stranger = start_circle(client)

    assert stranger.revoke(phone.device_id).status_code == 404
    assert phone.get().status_code == 200


@pytest.mark.parametrize("header", [None, "Bearer nope", "Basic abc", "Bearer "])
def test_a_missing_or_wrong_token_gets_401(client, header):
    headers = {"Authorization": header} if header else {}

    assert client.get("/events", headers=headers).status_code == 401


def test_only_hashes_of_tokens_are_stored(phone):
    invite = phone.invite().json()["invite"]

    device = run_sql("SELECT token_hash FROM devices")[0]
    stored_invite = run_sql("SELECT token_hash FROM invites")[0]

    assert device["token_hash"] == hashlib.sha256(phone.token.encode()).digest()
    assert stored_invite["token_hash"] == hashlib.sha256(invite.encode()).digest()


def test_tokens_and_bodies_are_never_logged_or_echoed(client, phone, caplog):
    caplog.set_level(logging.DEBUG)
    invite = phone.invite().json()["invite"]
    event = phone.event()

    phone.post(event)
    too_big = b64(b"private" * 3000)
    refused = phone.post({**event, "body": too_big})
    refused_join = client.post("/join", json={"invite": invite})
    with client.websocket_connect("/live") as socket:
        socket.send_json({"token": phone.token})
        socket.receive_json()

    assert (refused.status_code, refused_join.status_code) == (422, 422)
    assert too_big not in refused.text
    assert invite not in refused_join.text
    for secret in (phone.token, invite, event["body"], too_big):
        assert secret not in caplog.text
