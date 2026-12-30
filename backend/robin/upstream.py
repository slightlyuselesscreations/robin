"""One request to a service Robin talks to, failing with a message that names the service.

The data sources Robin borrows from, IGDB, TMDB, Hardcover, Metron and PreDB, are
asked through `ask`, by a `Limit` each: a pace under what the owner publishes, a cap on
requests in flight, and a pause once the source says slow down or stops answering, during which
Robin does not ask it at all. A key a source refuses is not sent again until one is saved: some
block an address that keeps sending one. All of it is kept in the cache table, so a restart does
not cut it short. Integrations are the user's own services and pass no `source`, so they are
never paced or paused.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import deque
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any, Literal

import httpx

from robin import db

log = logging.getLogger(__name__)


class UpstreamError(RuntimeError):
    """A service failed. `status` is the HTTP status it answered with, None when it never did.

    `retry_after` is its Retry-After header, when it sent one.
    """

    def __init__(
        self, message: str, *, status: int | None = None, retry_after: str | None = None
    ) -> None:
        super().__init__(message)
        self.status = status
        self.retry_after = retry_after


class NotConfigured(UpstreamError):
    """A source or integration Settings leaves unset. Answered as 409, never retried."""


# What a pause says, kept with it in the cache row: a source that asked Robin to slow down, one
# that did not answer, and one that refused the last two keys saved.
SLOW_DOWN = "asked Robin to slow down"
SILENT = "has not answered"
REFUSED_TWICE = "refused two keys in a row"


def not_ready(on: bool, name: str, section: str, missing: str) -> NotConfigured:
    """Why a service is not asked: its switch is off, or `missing`, what it still needs."""
    return NotConfigured(
        f"{name} is off. Turn it on in Settings, {section}." if not on else missing
    )


class RateLimited(UpstreamError):
    """Robin is not asking a data source until `until`, and `why` says the reason. `since` is
    when a source that does not answer was first asked in vain."""

    def __init__(
        self, name: str, until: datetime, *, why: str = SLOW_DOWN, since: datetime | None = None
    ) -> None:
        super().__init__(f"{name} {why}", status=429)
        self.name = name
        self.until = until
        self.since = since


# ---------------------------------------------------------------- source limits

Source = Literal["igdb", "tmdb", "hardcover", "metron", "predb", "github"]


@dataclass(frozen=True)
class Limit:
    name: str
    # At most `rate` requests start in any `per` seconds.
    rate: int
    per: float
    in_flight: int
    # Statuses that mean slow down. A 503 counts too, only when it names a time.
    refused: frozenset[int]
    # The pause when a refusal names no time, doubling on each refusal in a row up to `longest`.
    first_pause: float
    longest: float


LIMITS: dict[Source, Limit] = {
    # IGDB publishes 4 a second and 8 in flight.
    "igdb": Limit("IGDB", 4, 1.0, 4, frozenset({429}), 60, 3600),
    # TMDB holds a soft cap around 40 a second, half of it is plenty.
    "tmdb": Limit("TMDB", 20, 1.0, 8, frozenset({429}), 60, 3600),
    # Hardcover publishes 60 a minute.
    "hardcover": Limit("Hardcover", 50, 60.0, 2, frozenset({429}), 60, 3600),
    # Metron publishes 20 a minute and 5000 a day. 18 leaves room for a clock off by a call, and
    # what is not a page's is spread at half that pace, `comics._get`, so a page goes at once.
    "metron": Limit("Metron", 18, 60.0, 2, frozenset({429}), 60, 3600),
    # PreDB.net publishes 30 a minute and blocks an address that overloads it.
    "predb": Limit("PreDB", 20, 60.0, 1, frozenset({429}), 60, 3600),
    # GitHub publishes 60 an hour for an address without a token, refused with 403 or 429.
    "github": Limit("GitHub", 30, 3600.0, 1, frozenset({403, 429}), 3600, 86400),
}

# Never wait longer than this on a Retry-After, whatever the source says.
LONGEST_RETRY_AFTER = 86400.0


@dataclass
class _Pace:
    """One source's pace in one event loop. asyncio primitives belong to the loop they wait in."""

    loop: asyncio.AbstractEventLoop
    flight: asyncio.Semaphore
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    started: deque[float] = field(default_factory=deque)


_paces: dict[Source, _Pace] = {}


def _pace(source: Source) -> _Pace:
    loop = asyncio.get_running_loop()
    pace = _paces.get(source)
    if pace is None or pace.loop is not loop:
        pace = _Pace(loop=loop, flight=asyncio.Semaphore(LIMITS[source].in_flight))
        _paces[source] = pace
    return pace


def _key(source: Source) -> str:
    return f"limit:v1:{source}"


def _key_row(source: Source) -> str:
    return f"key:v1:{source}"


# The sources asked with a key of the user's: what it is called, and its section of Settings.
KEYS: dict[Source, tuple[str, str]] = {
    "igdb": ("client id and secret", "Games"),
    "metron": ("API key", "Comics"),
    "tmdb": ("API key", "Screens"),
    "hardcover": ("API key", "Books"),
}
KEY_ROW_TTL = 10 * 365 * 86400
# Metron blocks an address for a day at three refusals in five minutes, so a third key waits
# until the first refusal is older than that.
REFUSALS_APART = timedelta(minutes=6)


class KeyRefused(NotConfigured):
    """A source refused the key saved for it. It is not asked again until one is saved."""

    def __init__(self, source: Source) -> None:
        what, section = KEYS[source]
        super().__init__(
            f"{LIMITS[source].name} refused the {what}. Enter a new one in Settings, {section}."
        )


# A source silent for this long is asked once every `SILENT_PAUSE`.
SILENT_LONG = timedelta(hours=1)
SILENT_PAUSE = 2 * 3600.0
# How long a silence is remembered past its last try.
SILENT_TTL = 86400


def _rows(source: Source) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    """What is kept of a source's pause and of its key, each None when nothing is."""
    kept = db.cache_lookup_many([_key(source), _key_row(source)])
    return kept.get(_key(source)), kept.get(_key_row(source))


def _stopped(source: Source) -> UpstreamError | None:
    """Why the source is not asked now, a key it refused or a pause. None while it can be."""
    pause, key = _rows(source)
    name, now = LIMITS[source].name, datetime.now(UTC)
    if key is not None:
        if key["refused"]:
            return KeyRefused(source)
        if len(key["at"]) > 1:
            until = datetime.fromisoformat(key["at"][-2]) + REFUSALS_APART
            if until > now:
                return RateLimited(name, until, why=REFUSED_TWICE)
    if pause is None or (until := datetime.fromisoformat(pause["until"])) <= now:
        return None
    since = pause.get("since")
    return RateLimited(
        name,
        until,
        # A row kept before the reason was reads as slow down.
        why=pause.get("why") or SLOW_DOWN,
        since=datetime.fromisoformat(since) if since else None,
    )


def paused_until(source: Source) -> datetime | None:
    """When a pause on the source ends, or None while there is none."""
    stopped = _stopped(source)
    return stopped.until if isinstance(stopped, RateLimited) else None


def _unsure(source: Source) -> bool:
    """Whether the source may refuse or not answer: a key it has not taken yet, or a silence
    not broken yet. It is then asked one request at a time."""
    pause, key = _rows(source)
    return key is not None or (pause is not None and pause.get("why") == SILENT)


def new_key(source: Source) -> None:
    """A key was saved or removed: the source may be asked again. When it last refused one is
    kept, so a third in a row waits."""
    _, key = _rows(source)
    at = key["at"] if key else []
    db.cache_put(_key_row(source), {"refused": False, "at": at, "told": False}, KEY_ROW_TTL)


def untold_refusals() -> list[tuple[Source, KeyRefused]]:
    """Each source that refused its key and the user was not told of."""
    found = ((source, _rows(source)[1]) for source in KEYS)
    return [(s, KeyRefused(s)) for s, key in found if key and key["refused"] and not key["told"]]


def told_refusal(source: Source) -> None:
    _, key = _rows(source)
    if key is not None:
        db.cache_put(_key_row(source), {**key, "told": True}, KEY_ROW_TTL)


def try_now() -> None:
    """End the pause of each source that only did not answer, for a check the user asks for."""
    for source in KEYS:
        pause, _ = _rows(source)
        if pause is not None and pause.get("why") == SILENT:
            now = datetime.now(UTC).isoformat()
            db.cache_put(_key(source), {**pause, "until": now}, SILENT_TTL)


@asynccontextmanager
async def slot(source: Source) -> AsyncIterator[None]:
    """Wait for the source's turn, or fail at once while it is paused or refused its key."""
    if stopped := _stopped(source):
        raise stopped
    limit = LIMITS[source]
    pace = _pace(source)
    async with pace.flight:
        async with pace.lock:
            while True:
                now = time.monotonic()
                while pace.started and now - pace.started[0] >= limit.per:
                    pace.started.popleft()
                if len(pace.started) < limit.rate:
                    break
                await asyncio.sleep(limit.per - (now - pace.started[0]))
            # What was asked while this one waited may have stopped it.
            if stopped := _stopped(source):
                raise stopped
            pace.started.append(time.monotonic())
            if _unsure(source):
                # Asked while the turn is held, so the next one waits for this answer.
                yield
                return
        yield


async def ask(
    source: Source,
    send: Callable[[], Awaitable[httpx.Response]],
    refused: frozenset[int] = frozenset({401}),
) -> httpx.Response:
    """Ask a source once, in its turn: the only way any is asked. An answer that says slow down
    and one that never comes start a pause, and a status in `refused` stops the source until a
    key is saved."""
    async with slot(source):
        try:
            resp = await send()
        except httpx.ConnectTimeout as exc:
            if source not in KEYS:
                raise
            raise _unanswered(source) from exc
        status = resp.status_code
        if source in KEYS and status in refused:
            raise _key_refused(source, status)
        observe(source, status, resp.headers.get("retry-after"))
        pause, key = _rows(source)
        if pause is not None and pause.get("why") == SILENT:
            db.cache_drop(_key(source))
        if key is not None and (status < 400 or status == 404):
            db.cache_drop(_key_row(source))
        return resp


def _seconds(retry_after: str | None) -> float | None:
    """A Retry-After as seconds from now, in either of its two forms."""
    if not retry_after:
        return None
    try:
        return max(0.0, float(retry_after))
    except ValueError:
        pass
    try:
        when = parsedate_to_datetime(retry_after)
    except TypeError, ValueError:
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=UTC)
    return max(0.0, (when - datetime.now(UTC)).total_seconds())


def _key_refused(source: Source, status: int) -> KeyRefused:
    _, key = _rows(source)
    at = [*(key["at"] if key else []), datetime.now(UTC).isoformat()][-2:]
    told = bool(key and key["refused"] and key["told"])
    db.cache_put(_key_row(source), {"refused": True, "at": at, "told": told}, KEY_ROW_TTL)
    exc = KeyRefused(source)
    log.warning("%s (%s)", exc, status)
    return exc


def observe(source: Source, status: int, retry_after: str | None) -> None:
    """Read one answer. Slow down starts or lengthens a pause and raises RateLimited."""
    limit = LIMITS[source]
    named = _seconds(retry_after)
    if status not in limit.refused and not (status == 503 and named is not None):
        return
    held, _ = _rows(source)
    last = float(held["pause"]) if held and held.get("why") != SILENT else 0.0
    pause = (
        min(named, LONGEST_RETRY_AFTER)
        if named is not None
        else min(max(limit.first_pause, last * 2), limit.longest)
    )
    until = datetime.now(UTC) + timedelta(seconds=pause)
    # Kept past the pause, so a refusal soon after it ends doubles the pause rather than
    # starting over.
    row = {"until": until.isoformat(), "pause": pause, "why": SLOW_DOWN}
    db.cache_put(_key(source), row, int(pause * 2) + 60)
    log.warning("%s refused a request (%s), not asking it until %s", limit.name, status, until)
    raise RateLimited(limit.name, until)


def _unanswered(source: Source) -> UpstreamError:
    """Pause a source that did not answer: a minute, twice as long at each try in a row, and
    `SILENT_PAUSE` once the silence has lasted `SILENT_LONG`. Any answer ends it, `ask`."""
    if stopped := _stopped(source):
        # One asked beside this one had no answer either, and has paused it.
        return stopped
    limit, now = LIMITS[source], datetime.now(UTC)
    held, _ = _rows(source)
    silent = held if held and held.get("why") == SILENT else None
    since = datetime.fromisoformat(silent["since"]) if silent else now
    last = float(silent["pause"]) if silent else 0.0
    pause = (
        SILENT_PAUSE
        if now - since >= SILENT_LONG
        else min(max(limit.first_pause, last * 2), limit.longest)
    )
    until = now + timedelta(seconds=pause)
    row = {"until": until.isoformat(), "pause": pause, "why": SILENT, "since": since.isoformat()}
    db.cache_put(_key(source), row, int(pause) + SILENT_TTL)
    log.warning("%s does not answer, not asking it until %s", limit.name, until)
    return RateLimited(limit.name, until, why=SILENT, since=since)


# ---------------------------------------------------------------- requests


async def request(
    error: type[UpstreamError],
    name: str,
    method: str,
    url: str,
    *,
    timeout: float,
    rejected: str = "",
    missing: str = "",
    source: Source | None = None,
    **kwargs: Any,
) -> httpx.Response:
    """`rejected` answers a 401 or 403 and `missing` a 404, anything else 400 up is generic.

    A `source` is asked through `ask`.
    """

    async def send() -> httpx.Response:
        return await _client().request(method, url, timeout=timeout, **kwargs)

    try:
        resp = await (send() if source is None else ask(source, send))
    except httpx.HTTPError as exc:
        raise error(f"Could not reach {name}: {exc}") from exc
    status = resp.status_code
    retry_after = resp.headers.get("retry-after")
    if rejected and status in (401, 403):
        raise error(rejected, status=status, retry_after=retry_after)
    if missing and status == 404:
        raise error(missing, status=status)
    if status >= 400:
        path = resp.request.url.path
        raise error(
            f"{name} returned {status} for {path}: {resp.text[:300]}",
            status=status,
            retry_after=retry_after,
        )
    return resp


_shared: tuple[type[httpx.AsyncClient], httpx.AsyncClient] | None = None


def _client() -> httpx.AsyncClient:
    """One client for every source and integration, so a connection is kept between requests.

    Made again when `httpx.AsyncClient` is no longer the class it was made from, which is how
    the tests swap in their own transport.
    """
    global _shared
    factory = httpx.AsyncClient
    if _shared is None or _shared[0] is not factory or _shared[1].is_closed:
        _shared = (factory, factory())
    return _shared[1]


async def close() -> None:
    global _shared
    if _shared is not None:
        await _shared[1].aclose()
        _shared = None


async def graphql(
    error: type[UpstreamError],
    name: str,
    url: str,
    query: str,
    variables: dict[str, Any],
    *,
    timeout: float,
    partial: bool = False,
    **kwargs: Any,
) -> dict[str, Any]:
    """Run one GraphQL operation and return its `data`.

    An answer carrying `errors` fails, unless `partial` and some field still came back, which
    is how Suwayomi reports a fetch that half worked.
    """
    resp = await request(
        error,
        name,
        "POST",
        url,
        timeout=timeout,
        json={"query": query, "variables": variables},
        **kwargs,
    )
    body = resp.json()
    data: dict[str, Any] | None = body.get("data")
    errors = body.get("errors")
    answered = data is not None and any(data.values())
    if errors and not (partial and answered):
        first = errors[0]
        raise error(f"{name}: {first.get('message', first) if isinstance(first, dict) else first}")
    if not data or (partial and not answered):
        raise error(f"{name}: empty answer")
    return data
