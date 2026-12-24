"""Relay for scrambled events. It orders and passes them on but can't read them."""

import asyncio
import base64
import binascii
import hashlib
import os
import secrets
import time
from collections import defaultdict, deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass, field
from datetime import timedelta
from pathlib import PurePath
from typing import Annotated
from uuid import UUID

from fastapi import (
    Depends,
    FastAPI,
    Header,
    HTTPException,
    Query,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, ValidationError
from pydantic.alias_generators import to_camel
from starlette.types import ASGIApp, Message, Receive, Scope, Send

import db
from db import Device

# Defaults are for local work only. A live server sets both variables, and WEB_DIR
# too if it also hands out the phone app.
LOCAL_DATABASE_URL = "postgresql://localhost/nextcheck_dev"
LOCAL_ORIGIN = "http://localhost:5173"

# Asks a host's proxy not to add scripts to the page or keep an old copy of it.
# Built files in here have a new name for each version, so they don't need it.
BUILT_FILES = "assets"
APP_FILE_RULES = "no-cache, no-transform"

INVITE_LASTS = timedelta(minutes=10)
JOINS_PER_MINUTE = 10
MAX_BATCH = 200
PAGE_SIZE = 500
IV_BYTES = 12
MAX_BODY_BYTES = 16 * 1024
# Room for a full batch of the largest events, which base64 makes a third bigger.
MAX_REQUEST_BYTES = 5 * 1024 * 1024
MAX_BIGINT = 2**63 - 1
HELLO_TIMEOUT_SECONDS = 10
WS_REFUSED = 1008


def _decode_base64(text: str) -> bytes:
    try:
        return base64.b64decode(text, validate=True)
    except binascii.Error as error:
        raise ValueError("not valid base64") from error


def _iv(text: str) -> str:
    if len(_decode_base64(text)) != IV_BYTES:
        raise ValueError(f"must be {IV_BYTES} bytes")
    return text


def _body(text: str) -> str:
    if not 1 <= len(_decode_base64(text)) <= MAX_BODY_BYTES:
        raise ValueError(f"must be 1 to {MAX_BODY_BYTES} bytes")
    return text


class Payload(BaseModel):
    # Extra fields are refused so readable data can't be sent by mistake.
    model_config = ConfigDict(alias_generator=to_camel, extra="forbid")


class CircleIn(Payload):
    circle_id: UUID
    device_id: UUID


class JoinIn(CircleIn):
    invite: str = Field(max_length=200)


class EventIn(Payload):
    id: UUID
    circle_id: UUID
    device_id: UUID
    clock: str = Field(pattern=r"^[ -~]{1,128}$")
    iv: Annotated[str, AfterValidator(_iv)]
    body: Annotated[str, AfterValidator(_body)]


class EventsIn(Payload):
    events: list[EventIn] = Field(max_length=MAX_BATCH)


class LiveHello(Payload):
    token: str


class RateLimiter:
    """Allows `limit` tries per address in any stretch of `seconds`."""

    def __init__(self, limit: int, seconds: float) -> None:
        self._limit = limit
        self._seconds = seconds
        self._tries: dict[str, deque[float]] = {}

    def __len__(self) -> int:
        return len(self._tries)

    def allow(self, address: str, now: float) -> bool:
        self._forget_before(now - self._seconds)
        tries = self._tries.setdefault(address, deque())
        if len(tries) >= self._limit:
            return False
        tries.append(now)
        return True

    def _forget_before(self, cutoff: float) -> None:
        for address, tries in list(self._tries.items()):
            while tries and tries[0] <= cutoff:
                tries.popleft()
            if not tries:
                del self._tries[address]


@dataclass(eq=False)
class Listener:
    """One open socket. It only remembers the newest number, so a slow phone
    never holds up a save and never builds up a queue."""

    device: Device
    head: int = -1
    revoked: bool = False
    changed: asyncio.Event = field(default_factory=asyncio.Event)

    def ring(self, head: int) -> None:
        self.head = max(self.head, head)
        self.changed.set()

    def revoke(self) -> None:
        self.revoked = True
        self.changed.set()


class Doorbell:
    """Open sockets by circle, in this process only. A phone on another process
    misses the ring and catches up with its 5 second check."""

    def __init__(self) -> None:
        self._listeners: defaultdict[UUID, set[Listener]] = defaultdict(set)

    @asynccontextmanager
    async def listen(self, device: Device) -> AsyncIterator[Listener]:
        listener = Listener(device)
        self._listeners[device.circle_id].add(listener)
        try:
            yield listener
        finally:
            self._listeners[device.circle_id].discard(listener)
            if not self._listeners[device.circle_id]:
                del self._listeners[device.circle_id]

    def ring(self, circle_id: UUID, head: int) -> None:
        for listener in self._listeners.get(circle_id, ()):
            listener.ring(head)

    def revoke(self, device: Device) -> None:
        for listener in self._listeners.get(device.circle_id, ()):
            if listener.device == device:
                listener.revoke()


class LimitRequestSize:
    """Stops reading a request once it is too big, whatever length it claims."""

    def __init__(self, app: ASGIApp, max_bytes: int) -> None:
        self._app = app
        self._max_bytes = max_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return
        read = 0

        async def limited_receive() -> Message:
            nonlocal read
            message = await receive()
            read += len(message.get("body", b""))
            if read > self._max_bytes:
                raise HTTPException(413, "Request is too big")
            return message

        await self._app(scope, limited_receive, send)


def _hash(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


async def _current_device(
    request: Request, authorization: Annotated[str, Header()] = ""
) -> Device:
    scheme, _, token = authorization.partition(" ")
    device = None
    if scheme.lower() == "bearer" and token:
        device = await db.find_device(request.app.state.pool, _hash(token))
    if device is None:
        raise db.DeviceRefused
    return device


CurrentDevice = Annotated[Device, Depends(_current_device)]


async def _limit_joins(request: Request) -> None:
    # Async on purpose: a plain function would run in threads and lose count.
    address = request.client.host if request.client else "unknown"
    if not request.app.state.join_limiter.allow(address, time.monotonic()):
        raise HTTPException(429, "Too many tries. Wait a minute.")


async def _refuse_invalid(_: Request, error: RequestValidationError) -> JSONResponse:
    # The default reply repeats the input, which could hold a token.
    details = [{key: e[key] for key in ("type", "loc", "msg")} for e in error.errors()]
    return JSONResponse({"detail": details}, 422)


async def _refuse_device(_: Request, __: db.DeviceRefused) -> JSONResponse:
    return JSONResponse(
        {"detail": "Unknown or removed device"}, 401, {"WWW-Authenticate": "Bearer"}
    )


async def _read_hello(socket: WebSocket) -> LiveHello | None:
    """The token comes in the first message, because addresses end up in logs."""
    try:
        message = await asyncio.wait_for(socket.receive(), HELLO_TIMEOUT_SECONDS)
        return LiveHello.model_validate_json(message.get("text") or "")
    except (TimeoutError, ValidationError):
        return None


async def _send_heads(socket: WebSocket, listener: Listener) -> None:
    sent = -1
    while True:
        await listener.changed.wait()
        listener.changed.clear()
        if listener.revoked:
            await socket.close(WS_REFUSED)
            return
        if listener.head > sent:
            sent = listener.head
            await socket.send_json({"head": sent})


async def _wait_for_hang_up(socket: WebSocket) -> None:
    while (await socket.receive())["type"] != "websocket.disconnect":
        pass


@asynccontextmanager
async def _lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.pool = await db.connect(
        os.environ.get("DATABASE_URL", LOCAL_DATABASE_URL)
    )
    try:
        yield
    finally:
        await app.state.pool.close()


def _add_circle_routes(app: FastAPI) -> None:
    @app.post("/circles", status_code=201)
    async def create_circle(body: CircleIn) -> dict:
        token = secrets.token_urlsafe(32)
        device = Device(body.device_id, body.circle_id)
        try:
            await db.create_circle(app.state.pool, device, _hash(token))
        except db.IdInUse:
            raise HTTPException(409, "Circle or device id already in use") from None
        return {"token": token}

    @app.post("/invites", status_code=201)
    async def create_invite(device: CurrentDevice) -> dict:
        invite = secrets.token_urlsafe(32)
        expires_at = await db.create_invite(
            app.state.pool, device, _hash(invite), INVITE_LASTS
        )
        return {"invite": invite, "expiresAt": expires_at}

    @app.post("/join", status_code=201, dependencies=[Depends(_limit_joins)])
    async def join(body: JoinIn) -> dict:
        token = secrets.token_urlsafe(32)
        device = Device(body.device_id, body.circle_id)
        try:
            await db.join_circle(
                app.state.pool, device, _hash(body.invite), _hash(token)
            )
        except db.InviteRefused:
            raise HTTPException(410, "This invite no longer works") from None
        except db.IdInUse:
            raise HTTPException(409, "Device id already in use") from None
        return {"token": token}

    @app.delete("/devices/{device_id}", status_code=204)
    async def revoke_device(device_id: UUID, device: CurrentDevice) -> Response:
        if not await db.revoke_device(app.state.pool, device, device_id):
            raise HTTPException(404, "No such device")
        app.state.doorbell.revoke(Device(device_id, device.circle_id))
        return Response(status_code=204)


def _add_event_routes(app: FastAPI) -> None:
    @app.post("/events")
    async def post_events(body: EventsIn, device: CurrentDevice) -> dict:
        if any(event.circle_id != device.circle_id for event in body.events):
            raise HTTPException(404, "No such circle")
        if any(event.device_id != device.id for event in body.events):
            raise HTTPException(403, "Events must come from this device")
        head = await db.save_events(
            app.state.pool,
            device,
            [
                db.NewEvent(e.id, e.clock, _decode_base64(e.iv), _decode_base64(e.body))
                for e in body.events
            ],
        )
        app.state.doorbell.ring(device.circle_id, head)
        return {"head": head}

    @app.get("/events")
    async def get_events(
        device: CurrentDevice, after: Annotated[int, Query(ge=0, le=MAX_BIGINT)] = 0
    ) -> dict:
        head = await db.get_head(app.state.pool, device.circle_id)
        rows = await db.events_after(app.state.pool, device.circle_id, after, PAGE_SIZE)
        events = [
            {
                "seq": row["seq"],
                "id": row["id"],
                "circleId": row["circle_id"],
                "deviceId": row["device_id"],
                "clock": row["clock"],
                "iv": base64.b64encode(row["iv"]).decode(),
                "body": base64.b64encode(row["body"]).decode(),
            }
            for row in rows
        ]
        return {"events": events, "head": head}

    @app.websocket("/live")
    async def live(socket: WebSocket) -> None:
        await socket.accept()
        with suppress(WebSocketDisconnect):
            await _serve_live(app, socket)


async def _serve_live(app: FastAPI, socket: WebSocket) -> None:
    hello = await _read_hello(socket)
    token_hash = _hash(hello.token) if hello else b""
    device = await db.find_device(app.state.pool, token_hash)
    if device is None:
        await socket.close(WS_REFUSED)
        return
    async with app.state.doorbell.listen(device) as listener:
        # Look again now that we are listening, so nothing that happened between
        # the first look and now is missed.
        if await db.find_device(app.state.pool, token_hash) is None:
            listener.revoke()
        listener.ring(await db.get_head(app.state.pool, device.circle_id))
        async with asyncio.TaskGroup() as tasks:
            sending = tasks.create_task(_send_heads(socket, listener))
            await _wait_for_hang_up(socket)
            sending.cancel()


class _PhoneApp(StaticFiles):
    async def get_response(self, path: str, scope: Scope) -> Response:
        response = await super().get_response(path, scope)
        if PurePath(path).parts[:1] != (BUILT_FILES,):
            response.headers["Cache-Control"] = APP_FILE_RULES
        return response


def create_app() -> FastAPI:
    app = FastAPI(title="NextCheck relay", lifespan=_lifespan)
    app.state.doorbell = Doorbell()
    app.state.join_limiter = RateLimiter(JOINS_PER_MINUTE, seconds=60)
    app.add_exception_handler(RequestValidationError, _refuse_invalid)
    app.add_exception_handler(db.DeviceRefused, _refuse_device)
    app.add_middleware(LimitRequestSize, max_bytes=MAX_REQUEST_BYTES)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[os.environ.get("ALLOWED_ORIGIN", LOCAL_ORIGIN).rstrip("/")],
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.get("/health")
    def health() -> dict[str, bool]:
        return {"ok": True}

    _add_circle_routes(app)
    _add_event_routes(app)
    # Last, because it answers every address that nothing above has taken.
    if web_dir := os.environ.get("WEB_DIR"):
        app.mount("/", _PhoneApp(directory=web_dir, html=True))
    return app


app = create_app()
