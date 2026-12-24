import pytest
from starlette.websockets import WebSocketDisconnect

from conftest import join_as_phone, start_circle


def test_the_socket_sends_the_newest_number_and_nothing_else(client, phone):
    other = join_as_phone(client, phone)
    phone.post(phone.event())

    with client.websocket_connect("/live") as socket:
        socket.send_json({"token": other.token})
        assert socket.receive_json() == {"head": 1}
        phone.post(phone.event(), phone.event())
        assert socket.receive_json() == {"head": 3}


def test_the_socket_stays_quiet_about_other_circles_and_repeats(client, phone):
    stranger, event = start_circle(client), phone.event()
    phone.post(event)

    with client.websocket_connect("/live") as socket:
        socket.send_json({"token": phone.token})
        assert socket.receive_json() == {"head": 1}
        stranger.post(*[stranger.event() for _ in range(5)])
        phone.post(event)
        phone.post(phone.event())
        assert socket.receive_json() == {"head": 2}


@pytest.mark.parametrize(
    "first_message", ['{"token": "nope"}', "not json", "[]", '{"token": 5}', "{}"]
)
def test_a_socket_with_a_bad_first_message_is_closed(client, first_message):
    with client.websocket_connect("/live") as socket:
        socket.send_text(first_message)
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()

    assert closed.value.code == 1008


def test_revoking_a_device_closes_its_open_socket(client, phone):
    lost = join_as_phone(client, phone)

    with client.websocket_connect("/live") as socket:
        socket.send_json({"token": lost.token})
        socket.receive_json()
        phone.revoke(lost.device_id)
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()

    assert closed.value.code == 1008


def test_a_phone_that_hangs_up_is_forgotten_and_saving_still_works(client, phone):
    with client.websocket_connect("/live") as socket:
        socket.send_json({"token": phone.token})
        socket.receive_json()

    assert not client.app.state.doorbell._listeners
    assert phone.post(phone.event()).json() == {"head": 1}


def test_a_socket_that_never_says_who_it_is_gets_closed(client, monkeypatch):
    monkeypatch.setattr("main.HELLO_TIMEOUT_SECONDS", 0.05)

    with client.websocket_connect("/live") as socket:
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()

    assert closed.value.code == 1008


def test_a_device_revoked_while_its_socket_is_opening_is_closed(
    client, phone, revoked_just_after_login
):
    with client.websocket_connect("/live") as socket:
        socket.send_json({"token": phone.token})
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()

    assert closed.value.code == 1008
