import pytest
from fastapi.testclient import TestClient

from main import create_app

PAGE = "<!doctype html><title>NextCheck</title>"


@pytest.fixture
def live_client(monkeypatch, tmp_path):
    """The server as it runs online, where it also hands out the phone app."""
    (tmp_path / "index.html").write_text(PAGE)
    (tmp_path / "sw.js").write_text("// offline")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app-abc123.js").write_text("// app")
    monkeypatch.setenv("WEB_DIR", str(tmp_path))
    with TestClient(create_app()) as client:
        yield client


def test_the_phone_app_is_served_at_the_top_address(live_client):
    response = live_client.get("/")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert response.text == PAGE


def test_the_offline_script_is_served_as_a_script(live_client):
    response = live_client.get("/sw.js")
    assert response.status_code == 200
    assert "javascript" in response.headers["content-type"]


def test_the_server_routes_still_answer_next_to_the_phone_app(live_client):
    assert live_client.get("/health").json() == {"ok": True}
    assert live_client.get("/events").status_code == 401
    with live_client.websocket_connect("/live") as socket:
        socket.send_text("not a hello")
        assert socket.receive()["type"] == "websocket.close"


def test_files_outside_the_phone_app_are_not_served(live_client):
    assert live_client.get("/%2e%2e/main.py").status_code == 404


def test_without_the_phone_app_only_the_server_routes_exist(client):
    assert client.get("/").status_code == 404


@pytest.mark.parametrize("path", ["/", "/sw.js"])
def test_hosts_may_not_change_the_app_or_keep_an_old_copy(live_client, path):
    rules = live_client.get(path).headers["cache-control"]
    assert "no-transform" in rules
    assert "no-cache" in rules


def test_an_unchanged_page_repeats_the_rules(live_client):
    tag = live_client.get("/").headers["etag"]
    response = live_client.get("/", headers={"If-None-Match": tag})
    assert response.status_code == 304
    assert "no-transform" in response.headers["cache-control"]


def test_built_files_with_a_fixed_name_can_be_kept_and_compressed(live_client):
    assert "cache-control" not in live_client.get("/assets/app-abc123.js").headers
