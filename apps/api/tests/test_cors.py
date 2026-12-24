import pytest

from conftest import ORIGIN


@pytest.mark.parametrize("method", ["GET", "POST", "DELETE"])
def test_the_phone_app_address_from_the_environment_is_allowed(client, method):
    response = client.options(
        "/events",
        headers={
            "Origin": ORIGIN,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ORIGIN


def test_any_other_address_is_not_allowed(client):
    response = client.get("/health", headers={"Origin": "https://evil.example"})

    assert "access-control-allow-origin" not in response.headers
