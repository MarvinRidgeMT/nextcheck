from concurrent.futures import ThreadPoolExecutor

import pytest

from conftest import b64, join_as_phone, new_id, run_sql, start_circle


def test_50_parallel_posts_give_seq_1_to_50_with_no_gaps(phone):
    events = [phone.event() for _ in range(50)]

    with ThreadPoolExecutor(50) as pool:
        responses = list(pool.map(phone.post, events))

    assert [r.status_code for r in responses] == [200] * 50
    saved = phone.get().json()["events"]
    assert [e["seq"] for e in saved] == list(range(1, 51))
    assert {e["id"] for e in saved} == {e["id"] for e in events}


def test_an_event_comes_back_exactly_as_it_was_sent(phone):
    event = phone.event()

    assert phone.post(event).json() == {"head": 1}

    assert phone.get().json() == {"events": [{**event, "seq": 1}], "head": 1}


def test_a_batch_keeps_the_order_it_was_sent_in(phone):
    events = [phone.event() for _ in range(20)]

    phone.post(*events)

    saved = phone.get().json()["events"]
    assert [e["id"] for e in saved] == [e["id"] for e in events]


def test_posting_the_same_event_twice_stores_it_once(phone):
    event = phone.event()
    phone.post(event)

    repeat = phone.post(event)

    assert (repeat.status_code, repeat.json()) == (200, {"head": 1})
    assert len(phone.get().json()["events"]) == 1


def test_repeats_mixed_with_new_events_leave_no_gap(phone):
    first, second = phone.event(), phone.event()
    phone.post(first)

    phone.post(first, second, second)

    saved = phone.get().json()["events"]
    assert [(e["seq"], e["id"]) for e in saved] == [
        (1, first["id"]),
        (2, second["id"]),
    ]


def test_the_same_event_posted_at_the_same_moment_is_stored_once(phone):
    event = phone.event()

    with ThreadPoolExecutor(10) as pool:
        responses = list(pool.map(phone.post, [event] * 10))

    assert [r.status_code for r in responses] == [200] * 10
    assert phone.get().json()["head"] == 1


def test_a_repeat_with_changed_contents_does_not_replace_the_first(phone):
    event = phone.event()
    phone.post(event)

    phone.post({**event, "body": b64(b"something else")})

    assert phone.get().json()["events"][0]["body"] == event["body"]


def test_get_returns_500_at_a_time_after_the_number_given(phone):
    for size in (200, 200, 101):
        phone.post(*[phone.event() for _ in range(size)])

    first_page, second_page = phone.get(0).json(), phone.get(500).json()

    assert [e["seq"] for e in first_page["events"]] == list(range(1, 501))
    assert first_page["head"] == 501
    assert [e["seq"] for e in second_page["events"]] == [501]


def test_both_phones_in_a_circle_see_each_others_events(client, phone):
    other = join_as_phone(client, phone)
    phone.post(phone.event())
    other.post(other.event())

    assert len(phone.get().json()["events"]) == 2
    assert phone.get().json() == other.get().json()


def test_an_event_for_another_circle_is_404_and_nothing_is_saved(client, phone):
    stranger = start_circle(client)

    response = stranger.post(stranger.event(), stranger.event(circleId=phone.circle_id))

    assert response.status_code == 404
    assert phone.get().json()["events"] == []
    assert stranger.get().json()["events"] == []


def test_a_device_never_sees_another_circles_events(client, phone):
    stranger = start_circle(client)
    phone.post(phone.event())

    assert stranger.get().json() == {"events": [], "head": 0}


def test_an_event_naming_another_device_is_refused(client, phone):
    other = join_as_phone(client, phone)

    assert phone.post(phone.event(deviceId=other.device_id)).status_code == 403
    assert phone.get().json()["head"] == 0


def test_200_events_are_accepted_and_201_refused(phone):
    events = [phone.event() for _ in range(201)]

    assert phone.post(*events).status_code == 422
    assert phone.get().json()["head"] == 0
    assert phone.post(*events[:200]).json() == {"head": 200}


def test_a_16_kb_event_body_is_accepted_and_one_byte_more_refused(phone):
    assert phone.post(phone.event(body=b64(b"x" * 16385))).status_code == 422
    assert phone.get().json()["head"] == 0
    assert phone.post(phone.event(body=b64(b"x" * 16384))).json() == {"head": 1}


def test_a_full_batch_of_the_largest_events_is_accepted(phone):
    biggest = b64(b"x" * 16384)

    response = phone.post(*[phone.event(body=biggest) for _ in range(200)])

    assert response.json() == {"head": 200}


def test_a_giant_request_is_cut_off_even_without_a_length_header(client):
    chunks = (b" " * 1_000_000 for _ in range(6))

    assert client.post("/circles", content=chunks).status_code == 413


@pytest.mark.parametrize(
    "changes",
    [
        {"iv": b64(b"short")},
        {"iv": "not base64!!"},
        {"body": "not base64!!"},
        {"body": ""},
        {"id": "not-a-uuid"},
        {"clock": ""},
        {"clock": "x" * 129},
        {"clock": "a\x00b"},
        {"type": "checkResult"},
    ],
)
def test_a_malformed_event_is_refused(phone, changes):
    assert phone.post(phone.event(**changes)).status_code == 422
    assert phone.get().json()["head"] == 0


@pytest.mark.parametrize("after", [-1, 2**63, "abc"])
def test_a_bad_after_number_is_refused(phone, after):
    assert phone.get(after).status_code == 422


def test_the_same_event_id_can_exist_in_two_circles(client, phone):
    stranger, shared_id = start_circle(client), new_id()

    phone.post(phone.event(id=shared_id))
    stranger.post(stranger.event(id=shared_id))

    assert len(run_sql("SELECT 1 FROM events")) == 2
