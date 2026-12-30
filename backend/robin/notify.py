"""Notifications, through Apprise, to every destination set in Settings.

Anything Robin announces goes through `send` with the category's channel, and lands on each
destination, at the category's own place there when one is set: an ntfy topic, a Telegram
chat, a Matrix room. A notice inside the category's quiet hours is kept, and `send_held`
sends what was kept once they end, a digest when there is more than one.

The games checks live here too: one at each notice of the games schedule before a game is
due out, and one when a game IGDB listed as TBA finally gets a date. The checks run on a loop
inside the app rather than from a cron entry, so a single container is still the whole
deployment.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any
from urllib.parse import quote, urlencode, urlsplit

import apprise

from robin import db, hidden, igdb, notices, updates, upstream

log = logging.getLogger(__name__)

# How often the watcher wakes. Release dates move by days, so hourly is plenty and keeps the
# log quiet.
CHECK_INTERVAL_SECONDS = 3600

# How long a destination's last failure is kept for Health.
ERROR_TTL = 7 * 24 * 3600

# What a service shows as the sender: its name, and the species Settings picks as its icon,
# where a service draws one, as ntfy, Discord and Slack do. Apprise would send its own. The
# icon is fetched by the phone or the service, never by Robin, so it is served from the public
# repository: an install that cannot reach GitHub shows none.
APP = "Robin"
APP_URL = f"https://github.com/{updates.REPOSITORY}"
ICON = f"https://raw.githubusercontent.com/{updates.REPOSITORY}/main/frontend/public/robin-{{theme}}.png"


def asset(theme: str) -> apprise.AppriseAsset:
    icon = ICON.format(theme=theme)
    return apprise.AppriseAsset(
        app_id=APP, app_desc=APP, app_url=APP_URL, image_url_mask=icon, image_url_logo=icon
    )


class NotifyError(upstream.UpstreamError):
    pass


@dataclass(frozen=True)
class Field:
    key: str
    label: str
    example: str
    secret: bool = False
    optional: bool = False


Values = dict[str, str]


@dataclass(frozen=True)
class Service:
    label: str
    fields: tuple[Field, ...]
    url: Callable[[Values], str]
    # The field naming where on the service a notice lands, which a category can change.
    place: str | None = None
    # ntfy takes the image as an option of its address. Any other service gets it as an
    # attachment.
    options: bool = False


def _q(value: str) -> str:
    return quote(value.strip(), safe="")


def _server(value: str, plain: str, secure: str) -> str:
    """`https://host:port/path` as an Apprise address, its schema the secure one over HTTPS."""
    raw = value.strip()
    parts = urlsplit(raw if "://" in raw else f"https://{raw}")
    schema = secure if parts.scheme == "https" else plain
    return f"{schema}://{parts.netloc}{parts.path.rstrip('/')}"


def _ntfy(v: Values) -> str:
    schema, _, rest = _server(v["server"], "ntfy", "ntfys").partition("://")
    token = f"{_q(v['token'])}@" if v.get("token") else ""
    return f"{schema}://{token}{rest}/{_q(v['topic'])}"


SERVER = "Server"

# What the picker offers, each a service set by a URL, a token or two, and a place. Every
# other Apprise service goes in as its own address, `apprise`.
SERVICES: dict[str, Service] = {
    "ntfy": Service(
        "ntfy",
        (
            Field("server", SERVER, "https://ntfy.sh"),
            Field("topic", "Topic", "robin"),
            Field("token", "Token", "tk_AgQdq7mVBoFD37zQVN29RhuMzNIz2", secret=True, optional=True),
        ),
        _ntfy,
        place="topic",
        options=True,
    ),
    "discord": Service(
        "Discord",
        (
            Field(
                "webhook",
                "Webhook",
                "https://discord.com/api/webhooks/123456789012345678/AbCdEfGhIjKlMnOp",
                secret=True,
            ),
        ),
        lambda v: v["webhook"].strip(),
        place="webhook",
    ),
    "slack": Service(
        "Slack",
        (
            Field(
                "webhook",
                "Webhook",
                "https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXXXXXX",
                secret=True,
            ),
        ),
        lambda v: v["webhook"].strip(),
        place="webhook",
    ),
    "telegram": Service(
        "Telegram",
        (
            Field("token", "Bot token", "123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ", secret=True),
            Field("chat", "Chat ID", "-1001234567890"),
        ),
        lambda v: f"tgram://{_q(v['token'])}/{_q(v['chat'])}",
        place="chat",
    ),
    "matrix": Service(
        "Matrix",
        (
            Field("server", SERVER, "https://matrix.org"),
            Field("token", "Access token", "syt_cm9iaW4_AbCdEfGhIjKlMnOpQrSt", secret=True),
            Field("room", "Room", "#robin:matrix.org"),
        ),
        lambda v: (
            f"{_server(v['server'], 'matrix', 'matrixs')}/{_q(v['room'])}"
            f"?{urlencode({'token': v['token'].strip()})}"
        ),
        place="room",
    ),
    "gotify": Service(
        "Gotify",
        (
            Field("server", SERVER, "https://gotify.example.com"),
            Field("token", "App token", "AbCdEf.GhIjKl", secret=True),
        ),
        lambda v: f"{_server(v['server'], 'gotify', 'gotifys')}/{_q(v['token'])}",
    ),
    "pushover": Service(
        "Pushover",
        (
            Field("user", "User key", "uQiRzpo4DXghDmr9QzzfQu27cmVRsG", secret=True),
            Field("token", "App token", "azGDORePK8gMaC0QOYAMyEEuzJnyUi", secret=True),
            Field("device", "Device", "phone", optional=True),
        ),
        lambda v: f"pover://{_q(v['user'])}@{_q(v['token'])}/{_q(v.get('device', ''))}",
        place="device",
    ),
    "pushbullet": Service(
        "Pushbullet",
        (
            Field("token", "Access token", "o.AbCdEfGhIjKlMnOpQrStUvWxYz012345", secret=True),
            Field("target", "Device or #channel", "#robin", optional=True),
        ),
        lambda v: f"pbul://{_q(v['token'])}/{_q(v.get('target', ''))}",
        place="target",
    ),
    "homeassistant": Service(
        "Home Assistant",
        (
            Field("server", SERVER, "https://homeassistant.local:8123"),
            Field("token", "Long-lived token", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9", secret=True),
        ),
        lambda v: f"{_server(v['server'], 'hassio', 'hassios')}/{_q(v['token'])}",
    ),
    "signal": Service(
        "Signal",
        (
            Field("server", SERVER, "http://signal-cli-rest-api:8080"),
            Field("sender", "From", "+15551234567"),
            Field("to", "To", "+15557654321"),
        ),
        lambda v: f"{_server(v['server'], 'signal', 'signals')}/{_q(v['sender'])}/{_q(v['to'])}",
        place="to",
    ),
    "prowl": Service(
        "Prowl",
        (Field("key", "API key", "f00d4a1c0ffee5b2d8e7a6c3b9f1e0d2c4a6b8e0", secret=True),),
        lambda v: f"prowl://{_q(v['key'])}",
    ),
    "apprise": Service(
        "Other",
        (Field("url", "Apprise URL", "schema://credentials/target", secret=True),),
        lambda v: v["url"].strip(),
    ),
}

CATEGORIES: tuple[db.Category, ...] = ("games", "comics", "screens", "books")

Destination = dict[str, Any]


def values(destination: Destination, category: db.Category | None = None) -> Values:
    """A destination's fields, its place the category's own when it has one there."""
    found = {k: str(v) for k, v in destination["values"].items()}
    service = SERVICES[destination["service"]]
    place = (destination.get("places") or {}).get(category) if category else None
    if service.place and place:
        found[service.place] = place
    return found


def address(destination: Destination, category: db.Category | None = None) -> str:
    return SERVICES[destination["service"]].url(values(destination, category))


def check(destination: Destination) -> None:
    """Raise ValueError unless every required field is set and Apprise reads the address, at
    the destination's own place and at each category's."""
    service = SERVICES.get(destination.get("service", ""))
    if service is None:
        raise ValueError("Unknown service")
    given = values(destination)
    for f in service.fields:
        if not f.optional and not given.get(f.key, "").strip():
            raise ValueError(f"{service.label}: {f.label} is required")
    for category in (None, *CATEGORIES):
        if apprise.Apprise.instantiate(address(destination, category)) is None:
            raise ValueError(f"{service.label}: not a valid address")


def secrets(destinations: list[Destination]) -> list[str]:
    """Every secret the destinations hold, a place that is one included, for log redaction."""
    found = []
    for destination in destinations:
        service = SERVICES.get(destination.get("service", ""))
        if service is None:
            continue
        for f in service.fields:
            if f.secret:
                found.append(str(destination["values"].get(f.key, "")))
                if f.key == service.place:
                    found.extend(str(p) for p in (destination.get("places") or {}).values())
    return [s for s in found if s]


def masked(destinations: list[Destination]) -> list[Destination]:
    """As the API reports them: each secret blank and named in `saved` while one is kept, and
    a place that is a secret named by its category in `saved_places`."""
    out = []
    for destination in destinations:
        service = SERVICES[destination["service"]]
        secret = {f.key for f in service.fields if f.secret}
        places = dict(destination.get("places") or {})
        hide = service.place in secret
        out.append(
            {
                "id": destination["id"],
                "service": destination["service"],
                "values": {k: "" if k in secret else v for k, v in destination["values"].items()},
                "saved": sorted(k for k in secret if destination["values"].get(k)),
                "places": {c: "" if hide else p for c, p in places.items()},
                "saved_places": sorted(places) if hide else [],
            }
        )
    return out


def merged(sent: list[Destination], stored: list[Destination]) -> list[Destination]:
    """The destinations as sent, a blank secret keeping the one stored for the same
    destination. One whose address moved keeps none, so a key never goes on to a host it was
    not given for."""
    before = {d["id"]: d for d in stored}
    out = []
    for destination in sent:
        service = SERVICES[destination["service"]]
        secret = {f.key for f in service.fields if f.secret}
        kept = before.get(destination["id"])
        vals = {k: str(v).strip() for k, v in destination["values"].items()}
        places = {c: str(p).strip() for c, p in (destination.get("places") or {}).items()}
        if kept and kept["service"] == destination["service"]:
            moved = any(
                vals.get(f.key, "") != kept["values"].get(f.key, "")
                for f in service.fields
                if not f.secret and f.key != service.place
            )
            if not moved:
                for key in secret:
                    vals[key] = vals.get(key) or kept["values"].get(key, "")
                if service.place in secret:
                    old = kept.get("places") or {}
                    places = {c: p or old.get(c, "") for c, p in places.items()}
        out.append(
            {
                "id": destination["id"],
                "service": destination["service"],
                "values": {k: v for k, v in vals.items() if v},
                "places": {c: p for c, p in places.items() if p},
            }
        )
    return out


# ---------------------------------------------------------------- sending


def game_item(row: dict[str, Any]) -> db.Notified:
    """A monitored game as a notification about it records it."""
    cover = (db.get_game(int(row["igdb_id"])) or {}).get("cover_image_id")
    image = f"/img/cover_big/{cover}.jpg" if cover else None
    return db.Notified(row["game_name"], f"game={row['igdb_id']}", image)


async def send(
    settings: db.Settings,
    channel: db.Channel,
    *,
    about: db.Notified | list[db.Notified],
    title: str,
    message: str,
    attach: str | None = None,
) -> None:
    """Send one notice on a category's channel to every destination, or keep it while the
    category's quiet hours last. `about` is the item it tells of, or each item of a digest.
    Raises NotifyError when no destination took it."""
    items = about if isinstance(about, list) else [about]
    if not settings.notify_destinations:
        raise NotifyError("No notification destination. Add one in Settings.")
    if held_until(channel.quiet, notices.local_now()) is not None:
        db.hold_notice(channel.category, title, message, attach, items)
        log.info("notify: %r kept until quiet hours end", title)
        return
    await deliver(
        settings.notify_destinations,
        channel.category,
        title=title,
        message=message,
        attach=attach,
    )
    db.sent_notice(channel.category, items)


async def deliver(
    destinations: list[Destination],
    category: db.Category | None,
    *,
    title: str,
    message: str,
    attach: str | None = None,
) -> None:
    """Send to each destination now. One that fails is logged and kept for Health, and only
    when every one failed is it raised, so a retry never repeats a notice to one it reached."""
    failures = []
    theme = db.get_settings().theme
    for destination in destinations:
        service = SERVICES[destination["service"]]
        url = address(destination, category)
        image = attach
        if service.options:
            if attach:
                url += ("&" if "?" in url else "?") + urlencode({"attach": attach})
            image = None
        error = await _deliver(url, title=title, body=message, attach=image, theme=theme)
        if error and image:
            # An image that cannot be fetched never holds a notice back.
            error = await _deliver(url, title=title, body=message, attach=None, theme=theme)
        key = f"notify:error:{destination['id']}"
        if error:
            failures.append(f"{service.label}: {error}")
            db.cache_put(key, error, ERROR_TTL)
            log.warning("notify: %s did not take %r: %s", service.label, title, error)
        else:
            db.cache_drop(key)
    if failures and len(failures) == len(destinations):
        raise NotifyError("; ".join(failures))


async def _deliver(
    url: str, *, title: str, body: str, attach: str | None, theme: str
) -> str | None:
    """One message to one Apprise address, sent as Robin. None once sent, else why not."""

    def run() -> str | None:
        notifier = apprise.Apprise(asset=asset(theme))
        if not notifier.add(url):
            return "not a valid address"
        said: list[str] = []
        sent = notifier.notify(
            body=body,
            title=title,
            attach=attach,
            log_callback=lambda entry, _plugin: said.append(entry.message),
            log_level=logging.WARNING,
        )
        return None if sent else (said[-1] if said else "not delivered")

    return await asyncio.to_thread(run)


LABELS: dict[db.Category, str] = {
    "games": "Games",
    "comics": "Comics",
    "screens": "Screens",
    "books": "Books",
}

# The category each source with a key serves.
SOURCE_CATEGORY: dict[upstream.Source, db.Category] = {
    "igdb": "games",
    "metron": "comics",
    "tmdb": "screens",
    "hardcover": "books",
}


def digest(rows: list[dict[str, Any]]) -> str:
    """Every notice kept, oldest first: its title and its text."""
    return "\n\n".join(f"• {row['title']}\n  {row['message']}" for row in rows)


async def send_held(now: datetime | None = None) -> int:
    """Send what quiet hours kept, per category once they are over: a notice alone as it was,
    several as one While you were away digest. Returns how many were sent."""
    held = db.held_notices()
    if not held:
        return 0
    settings = db.get_settings()
    now = now or notices.local_now()
    sent = 0
    for category, rows in held.items():
        channel = settings.notices(category)
        if channel is None or held_until(channel.quiet, now) is not None:
            continue
        one = rows[0]
        alone = len(rows) == 1
        try:
            await deliver(
                settings.notify_destinations,
                category,
                title=(
                    one["title"]
                    if alone
                    else f"While you were away: {len(rows)} {LABELS[category]} notifications"
                ),
                message=one["message"] if alone else digest(rows),
                attach=one["attach"] if alone else None,
            )
        except NotifyError as exc:
            log.warning("notify: %s kept notifications wait: %s", category, exc)
            continue
        for row in rows:
            db.sent_notice(category, [db.Notified(*i) for i in json.loads(row["items_json"])])
        db.drop_held([int(r["id"]) for r in rows])
        sent += 1
    return sent


async def tell_refused_keys(now: datetime | None = None) -> int:
    """Tell once of each source that refused its key, which stops everything it serves, whether
    or not its category sends notices. Waits for the category's quiet hours to end. Returns how
    many were sent."""
    settings = db.get_settings()
    if not settings.notify_ready:
        return 0
    sent = 0
    for source, refusal in upstream.untold_refusals():
        category = SOURCE_CATEGORY[source]
        quiet = settings.channel(category).quiet
        if not settings.source_ready(category) or held_until(quiet, now or notices.local_now()):
            continue
        name = upstream.LIMITS[source].name
        try:
            await deliver(
                settings.notify_destinations,
                category,
                title=f"{LABELS[category]} stopped: {name} refused the key",
                message=str(refusal),
            )
        except NotifyError as exc:
            log.warning("notify: could not tell of %s: %s", name, exc)
            continue
        upstream.told_refusal(source)
        sent += 1
    return sent


async def health(settings: db.Settings) -> None:
    """Raise with why while a destination is not a valid address or failed its last notice.
    It never sends one, so healthy means the last notice was taken."""
    errors = []
    for destination in settings.notify_destinations:
        check(destination)
        error = db.cache_get(f"notify:error:{destination['id']}")
        if error:
            errors.append(f"{SERVICES[destination['service']].label}: {error}")
    if errors:
        raise ValueError("; ".join(errors))


def held_until(quiet: tuple[int, int] | None, now: datetime) -> datetime | None:
    """When the quiet hours `now` falls in end, or None outside them. They may span midnight."""
    if quiet is None:
        return None
    start, end = quiet
    inside = start <= now.hour < end if start < end else now.hour >= start or now.hour < end
    if not inside:
        return None
    ends = now.replace(hour=end, minute=0, second=0, microsecond=0)
    return ends if ends > now else ends + timedelta(days=1)


def _release_date(timestamp: int) -> date:
    return datetime.fromtimestamp(timestamp, tz=UTC).date()


def due_for_notice(
    rows: list[dict[str, Any]], window: notices.Window
) -> list[tuple[dict[str, Any], notices.Due]]:
    """Monitored games with a notice of the schedule due. The marker holds the release it was
    sent for, so a date that moves is announced again: an Early Access date replaced by the
    full one, or a plain delay."""
    found = []
    for row in rows:
        if not row["first_release_date"]:
            continue
        due = window.pending(_release_date(row["first_release_date"]), row["notified_for"])
        if due is not None:
            found.append((row, due))
    return found


def _shown(settings: db.Settings) -> list[dict[str, Any]]:
    """Monitored games, but those Settings hides."""
    return [row for row in db.notifiable_requests() if hidden.game(settings, row)]


async def notify_upcoming_releases(now: datetime | None = None) -> int:
    """Send each notice due for a monitored game. Returns how many were sent."""
    settings = db.get_settings()
    channel = settings.notices("games")
    window = notices.window(settings, "games", now)
    if channel is None or window is None:
        return 0

    sent = 0
    for row, due in due_for_notice(_shown(settings), window):
        release = _release_date(row["first_release_date"])
        try:
            await send(
                settings,
                channel,
                about=game_item(row),
                title=f"{row['game_name']} is out {window.relative(release)}",
                message=f"Releases {release.isoformat()}.{_kind(row['release_status'])}",
            )
        except NotifyError as exc:
            # Leave the marker unset so the next pass tries again.
            log.warning("notify: could not notify for %s: %s", row["game_name"], exc)
            continue

        db.mark_release_notified(int(row["id"]), due.marker, done=due.last)
        log.info("notify: notified that %s releases %s", row["game_name"], release)
        sent += 1

    return sent


def _kind(status: str | None) -> str:
    """Names the release only when it is not a full one, which is what a game is taken to be.

    A grab that turns out to be an Early Access build is the surprise worth warning about.
    """
    return "" if not status or status == igdb.FULL_RELEASE_STATUS else f" {status}."


def game_dated_as(game: dict[str, Any]) -> str:
    """A game's date as `notices.date_change` reads it: its exact day, else IGDB's own wording
    of a partial date such as "Q2 2026", else empty while it is TBA."""
    stamp = game.get("first_release_date")
    if stamp:
        return _release_date(int(stamp)).isoformat()
    return str(game.get("release_label") or "")


async def notify_date_changes(now: datetime | None = None) -> int:
    """Tell the user when a monitored game's date changes on IGDB: a full day where there was
    none, a day or a partial date that moves, or a date that is dropped. Returns how many were
    sent.

    Every monitored game still to come is asked of IGDB again, one call, so a move is seen
    within the hour. A game already out is left alone. What each was last read as is kept in
    `dated_as`, so each change is told once, and nothing is told the first time a game is read.
    """
    settings = db.get_settings()
    if not settings.igdb_ready:
        return 0
    channel = settings.notices("games")
    today = (now or datetime.now(UTC)).date()
    coming = [
        row
        for row in _shown(settings)
        if not row["first_release_date"] or _release_date(row["first_release_date"]) >= today
    ]
    if not coming:
        return 0

    fresh = await igdb.refresh_games([int(row["igdb_id"]) for row in coming])

    sent = 0
    for row in coming:
        game = fresh.get(int(row["igdb_id"]), row)

        async def tell(
            change: notices.Change,
            game: dict[str, Any] = game,
            row: dict[str, Any] = row,
        ) -> None:
            assert channel is not None
            await send(
                settings,
                channel,
                about=game_item(row),
                title=change.title,
                message=f"{change.message}{_kind(game.get('release_status'))}",
            )
            log.info("notify: %s", change.title)

        def store(value: str, request_id: int = int(row["id"])) -> None:
            db.set_dated_as("requests", request_id, value)

        try:
            sent += await notices.tell_change(
                row["game_name"],
                row["dated_as"],
                game_dated_as(game),
                today,
                tell if channel else None,
                store,
            )
        except NotifyError as exc:
            # Kept as it was, so the next pass tells it again.
            log.warning("notify: could not tell of %s: %s", row["game_name"], exc)

    return sent


async def watch(*checks: Callable[[], Awaitable[int]], every: int = CHECK_INTERVAL_SECONDS) -> None:
    """Background loop over `checks`. Cancelled on shutdown by the lifespan handler."""
    while True:
        for check in checks:
            try:
                await check()
            except (upstream.RateLimited, upstream.NotConfigured) as exc:
                # Logged when it began, or the user's choice. It runs again on the next pass.
                log.info("notify: %s waits, %s", check.__name__, exc)
            except Exception:  # noqa: BLE001
                # A loop that dies takes every future notification with it.
                log.exception("notify: %s failed", check.__name__)
        await asyncio.sleep(every)
