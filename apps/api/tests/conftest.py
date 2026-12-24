"""Shared helpers. Every test runs against a real PostgreSQL, never a fake one."""

import asyncio
import base64
import os
import uuid
from dataclasses import dataclass
from urllib.parse import urlsplit

import asyncpg
import pytest
from fastapi.testclient import TestClient

import db
from main import create_app

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql://localhost/nextcheck_test"
)
ORIGIN = "https://nextcheck.example"
DROP_TABLES = "DROP TABLE IF EXISTS events, invites, devices, circles"


def run_sql(sql: str, *args):
    """Look at, or change, the database behind the server's back."""

    async def go():
        connection = await asyncpg.connect(TEST_DATABASE_URL)
        try:
            return await connection.fetch(sql, *args)
        finally:
            await connection.close()

    return asyncio.run(go())


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def new_id() -> str:
    return str(uuid.uuid4())


@dataclass(frozen=True)
class Phone:
    client: TestClient
    circle_id: str
    device_id: str
    token: str

    @property
    def headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token}"}

    def event(self, **changes) -> dict:
        event = {
            "id": new_id(),
            "circleId": self.circle_id,
            "deviceId": self.device_id,
            "clock": "001766600000000-00000-a",
            "iv": b64(b"twelve bytes"),
            "body": b64(b"scrambled \x00\xff bytes"),
        }
        return {**event, **changes}

    def post(self, *events: dict):
        return self.client.post(
            "/events", json={"events": list(events)}, headers=self.headers
        )

    def get(self, after: int = 0):
        return self.client.get("/events", params={"after": after}, headers=self.headers)

    def invite(self):
        return self.client.post("/invites", headers=self.headers)

    def revoke(self, device_id: str):
        return self.client.delete(f"/devices/{device_id}", headers=self.headers)


def start_circle(client: TestClient) -> Phone:
    circle_id, device_id = new_id(), new_id()
    response = client.post(
        "/circles", json={"circleId": circle_id, "deviceId": device_id}
    )
    assert response.status_code == 201, response.text
    return Phone(client, circle_id, device_id, response.json()["token"])


def join(client: TestClient, circle_id: str, invite: str, device_id: str | None = None):
    return client.post(
        "/join",
        json={
            "circleId": circle_id,
            "deviceId": device_id or new_id(),
            "invite": invite,
        },
    )


def join_as_phone(client: TestClient, inviter: Phone) -> Phone:
    invite = inviter.invite().json()["invite"]
    device_id = new_id()
    response = join(client, inviter.circle_id, invite, device_id)
    assert response.status_code == 201, response.text
    return Phone(client, inviter.circle_id, device_id, response.json()["token"])


@pytest.fixture(autouse=True)
def fresh_database(monkeypatch):
    # These tests drop tables, so never let them near a real database.
    name = urlsplit(TEST_DATABASE_URL).path.lstrip("/")
    assert name.endswith("_test"), f"refusing to wipe database {name!r}"
    run_sql(DROP_TABLES)
    monkeypatch.setenv("DATABASE_URL", TEST_DATABASE_URL)
    monkeypatch.setenv("ALLOWED_ORIGIN", ORIGIN)


@pytest.fixture
def client():
    with TestClient(create_app()) as test_client:
        yield test_client


@pytest.fixture
def phone(client) -> Phone:
    return start_circle(client)


@pytest.fixture
def revoked_just_after_login(monkeypatch):
    """Every device is removed in the moment between its token check and its work."""
    find_device = db.find_device

    async def find_then_revoke(pool, token_hash):
        device = await find_device(pool, token_hash)
        await pool.execute("UPDATE devices SET revoked_at = now()")
        return device

    monkeypatch.setattr(db, "find_device", find_then_revoke)
