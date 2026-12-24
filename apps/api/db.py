"""Every database query. Raw tokens never get here, only their SHA-256 hashes."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from uuid import UUID

import asyncpg

SCHEMA = Path(__file__).with_name("schema.sql").read_text()


@dataclass(frozen=True)
class Device:
    id: UUID
    circle_id: UUID


@dataclass(frozen=True)
class NewEvent:
    id: UUID
    clock: str
    iv: bytes
    body: bytes


class IdInUse(Exception):
    """The circle or device id is already taken."""


class InviteRefused(Exception):
    """The invite is unknown, used, expired or for another circle."""


class DeviceRefused(Exception):
    """The token is unknown, or the device was removed, maybe mid-request."""


async def connect(url: str) -> asyncpg.Pool:
    pool = await asyncpg.create_pool(url)
    await pool.execute(SCHEMA)
    return pool


async def create_circle(pool: asyncpg.Pool, device: Device, token_hash: bytes) -> None:
    try:
        async with pool.acquire() as db, db.transaction():
            await db.execute("INSERT INTO circles (id) VALUES ($1)", device.circle_id)
            await _add_device(db, device, token_hash)
    except asyncpg.UniqueViolationError as error:
        raise IdInUse from error


async def find_device(pool: asyncpg.Pool, token_hash: bytes) -> Device | None:
    row = await pool.fetchrow(
        "SELECT id, circle_id FROM devices WHERE token_hash = $1 AND revoked_at IS NULL",
        token_hash,
    )
    return Device(row["id"], row["circle_id"]) if row else None


async def create_invite(
    pool: asyncpg.Pool, device: Device, token_hash: bytes, lasts: timedelta
) -> datetime:
    async with pool.acquire() as db, db.transaction():
        await _lock_circle(db, device)
        return await db.fetchval(
            "INSERT INTO invites (token_hash, circle_id, expires_at)"
            " VALUES ($1, $2, now() + $3) RETURNING expires_at",
            token_hash,
            device.circle_id,
            lasts,
        )


async def join_circle(
    pool: asyncpg.Pool, device: Device, invite_hash: bytes, token_hash: bytes
) -> None:
    """Use up the invite and add the device. If either fails, neither happens."""
    try:
        async with pool.acquire() as db, db.transaction():
            invite = await db.fetchrow(
                "UPDATE invites SET used_at = now()"
                " WHERE token_hash = $1 AND circle_id = $2"
                " AND used_at IS NULL AND expires_at > now() RETURNING circle_id",
                invite_hash,
                device.circle_id,
            )
            if invite is None:
                raise InviteRefused
            await _add_device(db, device, token_hash)
    except asyncpg.UniqueViolationError as error:
        raise IdInUse from error


async def revoke_device(pool: asyncpg.Pool, device: Device, target_id: UUID) -> bool:
    """Cut the target off. False if the device's circle has no such target."""
    async with pool.acquire() as db, db.transaction():
        await _lock_circle(db, device)
        found = await db.fetchval(
            "UPDATE devices SET revoked_at = coalesce(revoked_at, now())"
            " WHERE id = $1 AND circle_id = $2 RETURNING true",
            target_id,
            device.circle_id,
        )
        # Whoever has the lost phone may have just made an invite to get back in.
        if found:
            await db.execute(
                "DELETE FROM invites WHERE circle_id = $1 AND used_at IS NULL",
                device.circle_id,
            )
    return bool(found)


async def save_events(
    pool: asyncpg.Pool, device: Device, events: Sequence[NewEvent]
) -> int:
    """Save the events not seen before and return the circle's newest number."""
    async with pool.acquire() as db, db.transaction():
        head = await _lock_circle(db, device)
        seen = await db.fetch(
            "SELECT id FROM events WHERE circle_id = $1 AND id = ANY($2::uuid[])",
            device.circle_id,
            [event.id for event in events],
        )
        seen_ids = {row["id"] for row in seen}
        # setdefault keeps the first of any repeats inside the batch, in order.
        fresh: dict[UUID, NewEvent] = {}
        for event in events:
            if event.id not in seen_ids:
                fresh.setdefault(event.id, event)
        await db.executemany(
            "INSERT INTO events (circle_id, seq, id, device_id, clock, iv, body)"
            " VALUES ($1, $2, $3, $4, $5, $6, $7)",
            [
                (device.circle_id, seq, e.id, device.id, e.clock, e.iv, e.body)
                for seq, e in enumerate(fresh.values(), start=head + 1)
            ],
        )
        return await db.fetchval(
            "UPDATE circles SET head = $2 WHERE id = $1 RETURNING head",
            device.circle_id,
            head + len(fresh),
        )


async def get_head(pool: asyncpg.Pool, circle_id: UUID) -> int:
    return await pool.fetchval("SELECT head FROM circles WHERE id = $1", circle_id)


async def events_after(
    pool: asyncpg.Pool, circle_id: UUID, after: int, limit: int
) -> list[asyncpg.Record]:
    return await pool.fetch(
        "SELECT seq, id, circle_id, device_id, clock, iv, body FROM events"
        " WHERE circle_id = $1 AND seq > $2 ORDER BY seq LIMIT $3",
        circle_id,
        after,
        limit,
    )


async def _lock_circle(db: asyncpg.pool.PoolConnectionProxy, device: Device) -> int:
    """Make changes to one circle take turns, and return its newest number.

    Without turns, event 6 could be visible before 5 and a phone would skip 5
    forever. The device is checked again after the wait, since it may have been
    removed meanwhile. NO KEY lets a join, which only refers to the circle, go on.
    """
    head = await db.fetchval(
        "SELECT head FROM circles WHERE id = $1 FOR NO KEY UPDATE", device.circle_id
    )
    active = await db.fetchval(
        "SELECT true FROM devices WHERE id = $1 AND revoked_at IS NULL", device.id
    )
    if not active:
        raise DeviceRefused
    return head


async def _add_device(
    db: asyncpg.pool.PoolConnectionProxy, device: Device, token_hash: bytes
) -> None:
    await db.execute(
        "INSERT INTO devices (id, circle_id, token_hash) VALUES ($1, $2, $3)",
        device.id,
        device.circle_id,
        token_hash,
    )
