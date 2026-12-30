"""What stops Robin asking a source: a key it refused, a silence, and its switch."""

import asyncio
import contextlib
from datetime import datetime, timedelta
from typing import Any

import httpx
import pytest
from httpx import AsyncClient

from robin import comics, db, grabs, igdb, notify, upstream
from robin.main import CHECKS, FREQUENT
from tests import metron
from tests.conftest import notify_to, stub_http

REFUSED = "Metron refused the API key. Enter a new one in Settings, Comics."


class Source:
    """A source answering every request with `status`, or never answering while it is None."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch, status: int | None) -> None:
        self.status = status
        self.asked = stub_http(monkeypatch, self.answer)

    def answer(self, request: httpx.Request) -> httpx.Response:
        if self.status is None:
            raise httpx.ConnectTimeout("timed out", request=request)
        return httpx.Response(self.status, json={"count": 0, "next": None, "results": []})


def rewind(key: str, *fields: str, by: timedelta) -> None:
    """Move the times kept in a row back, as if `by` had passed."""
    row: Any = db.cache_get(key)

    def back(value: Any) -> Any:
        if isinstance(value, list):
            return [back(v) for v in value]
        return (datetime.fromisoformat(value) - by).isoformat()

    db.cache_put(key, {**row, **{f: back(row[f]) for f in fields}}, 86400)


async def test_a_refused_key_is_sent_once_and_never_again_until_one_is_saved(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    await client.put("/api/settings", json={"metron_token": "wrong"})
    source = Source(monkeypatch, 401)
    asked = source.asked

    # A page, the hourly loop and Health all at once, as after a restart.
    await asyncio.gather(
        client.get("/api/comics/issues"),
        comics.prefetch_weeks(),
        client.get("/api/settings/health", params={"refresh": True}),
        return_exceptions=True,
    )
    assert len(asked) == 1

    for _ in range(3):
        page = await client.get("/api/comics/issues")
        assert (page.status_code, page.json()["detail"]) == (409, REFUSED)
        report = (await client.get("/api/settings/health", params={"refresh": True})).json()
        assert (report["metron"]["state"], report["metron"]["error"]) == ("faulty", REFUSED)
        for check in (*CHECKS, *FREQUENT):
            with contextlib.suppress(upstream.KeyRefused):
                await check()
    upstream._paces.clear()
    db.init_db()
    assert (await client.get("/api/comics/issues")).status_code == 409
    assert len(asked) == 1, "not even after a restart"

    # Another setting saved is not a key saved.
    await client.put("/api/settings", json={"theme": "pink", "metron_token": ""})
    assert (await client.get("/api/comics/issues")).status_code == 409
    assert len(asked) == 1

    source.status = 200
    asked.clear()
    await client.put("/api/settings", json={"metron_token": "right"})
    assert (await client.get("/api/comics/issues")).status_code == 200
    assert asked


async def test_a_key_saved_before_this_version_is_refused_at_most_twice(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    db.save_settings({"metron_token": "wrong"})
    asked = Source(monkeypatch, 401).asked
    await asyncio.gather(*(comics.ping() for _ in range(6)), return_exceptions=True)
    assert len(asked) <= 2


async def test_a_third_key_waits_after_two_refused_in_a_row(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked = Source(monkeypatch, 401).asked
    for key in ("one", "two", "three"):
        await client.put("/api/settings", json={"metron_token": key})
        resp = await client.get("/api/comics/issues")
    assert len(asked) == 2
    assert resp.status_code == 429
    assert resp.json()["detail"] == "Metron refused two keys in a row"

    rewind("key:v1:metron", "at", by=upstream.REFUSALS_APART)
    assert (await client.get("/api/comics/issues")).status_code == 409
    assert len(asked) == 3


async def test_a_refused_key_is_told_once_even_with_notifications_off(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch, delivered: list[dict[str, Any]]
) -> None:
    await client.put(
        "/api/settings", json={**notify_to(), "metron_token": "wrong", "comics_notify": False}
    )
    Source(monkeypatch, 401)
    await client.get("/api/comics/issues")

    assert await notify.tell_refused_keys() == 1
    assert await notify.tell_refused_keys() == 0
    [told] = delivered
    assert told["title"] == "Comics stopped: Metron refused the key"
    assert told["body" if "body" in told else "message"] == REFUSED


async def test_wrong_twitch_credentials_are_sent_once(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    twitch = {"twitch_client_id": "id", "twitch_client_secret": "wrong"}
    await client.put("/api/settings", json=twitch)
    asked = Source(monkeypatch, 403).asked
    monkeypatch.setattr(igdb, "_client", None)
    for _ in range(3):
        with pytest.raises(upstream.KeyRefused, match="IGDB refused the client id and secret"):
            await igdb.query("games", "fields id;")
    assert len(asked) == 1
    # The form sends the id back with every save. Unchanged, it is no new key.
    await client.put("/api/settings", json={"twitch_client_id": "id"})
    with pytest.raises(upstream.KeyRefused):
        await igdb.query("games", "fields id;")
    assert len(asked) == 1


async def test_a_long_silence_is_asked_once_every_two_hours_until_it_answers(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    db.save_settings({"tmdb_token": "key"})
    source = Source(monkeypatch, None)
    asked = source.asked
    row = "limit:v1:tmdb"

    async def pause() -> float:
        rewind(row, "until", by=timedelta(days=1))
        with pytest.raises(upstream.RateLimited):
            await ask()
        return float((db.cache_get(row) or {})["pause"])

    async def ask() -> None:
        await upstream.request(
            upstream.UpstreamError, "TMDB", "GET", "https://tmdb.test", timeout=5, source="tmdb"
        )

    with pytest.raises(upstream.RateLimited, match="TMDB has not answered") as first:
        await ask()
    assert first.value.since is not None
    assert [await pause() for _ in range(6)] == [120, 240, 480, 960, 1920, 3600]
    rewind(row, "since", by=timedelta(hours=1))
    assert [await pause() for _ in range(2)] == [7200, 7200]

    # Everything that wants it while it is tried waits for the one try.
    before = len(asked)
    rewind(row, "until", by=timedelta(days=1))
    await asyncio.gather(*(ask() for _ in range(5)), return_exceptions=True)
    assert len(asked) == before + 1

    # Health read from a page asks nothing, the check the user asks for tries at once.
    report = (await client.get("/api/settings/health")).json()["tmdb"]
    assert report["since"] and report["until"]
    assert len(asked) == before + 1
    source.status = 500
    asked.clear()
    await client.get("/api/settings/health", params={"refresh": True})
    assert len(asked) == 1
    assert db.cache_get(row) is None, "any answer ends it"


async def test_a_paused_page_says_since_when(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    db.save_settings({"metron_token": metron.KEY})
    Source(monkeypatch, None)
    body = (await client.get("/api/comics/issues")).json()
    assert body["silent_since"] < body["paused_until"]


# ---------------------------------------------------------------- switches

ALL_SET = {
    "twitch_client_id": "id",
    "twitch_client_secret": "secret",
    "metron_token": "key",
    "tmdb_token": "key",
    "hardcover_token": "key",
    "prowlarr_url": "http://prowlarr.test",
    "prowlarr_api_key": "key",
    "qbittorrent_url": "http://qbittorrent.test",
    "radarr_url": "http://radarr.test",
    "radarr_api_key": "key",
    "sonarr_url": "http://sonarr.test",
    "sonarr_api_key": "key",
    "suwayomi_url": "http://suwayomi.test",
    "suwayomi_source_id": "1",
}
# What each switch turns off, by readiness.
SWITCHES = {
    "igdb_on": {"igdb_ready"},
    "metron_on": {"comics_ready", "suwayomi_ready"},
    "tmdb_on": {"tmdb_ready", "radarr_ready", "sonarr_ready"},
    "hardcover_on": {"hardcover_ready"},
    "prowlarr_on": {"prowlarr_ready"},
    "qbittorrent_on": {"qbittorrent_ready"},
    "radarr_on": {"radarr_ready"},
    "sonarr_on": {"sonarr_ready"},
    "suwayomi_on": {"suwayomi_ready"},
}
READY = set().union(*SWITCHES.values())


@pytest.mark.parametrize("switch", SWITCHES)
async def test_a_switch_turns_off_its_service_and_keeps_its_key(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch, switch: str
) -> None:
    stub_http(monkeypatch, lambda _: httpx.Response(500))
    await client.put("/api/settings", json=ALL_SET)
    before = (await client.get("/api/settings")).json()
    assert all(before[name] for name in READY | set(SWITCHES))

    off = (await client.put("/api/settings", json={switch: False})).json()
    assert {name for name in READY if not off[name]} == SWITCHES[switch]
    kept = db.get_settings()
    assert all(getattr(kept, name) == value for name, value in ALL_SET.items())

    assert (await client.put("/api/settings", json={switch: True})).json() == before


async def test_everything_off_asks_nothing_and_says_so(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db.upsert_games([{"igdb_id": 1877, "name": "Cyberpunk 2077", "first_release_date": None}])
    await client.post("/api/monitored", json={"igdb_id": 1877})
    asked = stub_http(monkeypatch, lambda _: httpx.Response(500))
    db.save_settings({**ALL_SET, **notify_to(), **dict.fromkeys(SWITCHES, False)})
    for category, kind in (
        ("games", "company"),
        ("comics", "series"),
        ("screens", "network"),
        ("books", "author"),
    ):
        with db.conn() as c:
            columns = {r["name"] for r in c.execute("PRAGMA table_info(favourites)")}
            row = {
                "category": category,
                "kind": kind,
                "source_id": 7,
                "name": category,
                "created_at": db.now(),
            }
            row = {k: v for k, v in row.items() if k in columns}
            c.execute(
                f"INSERT INTO favourites ({', '.join(row)}) VALUES ({', '.join('?' * len(row))})",
                tuple(row.values()),
            )

    for check in (*CHECKS, *FREQUENT):
        assert not await check() or check.__name__ == "warm_pages", check.__name__
    report = (await client.get("/api/settings/health", params={"refresh": True})).json()
    services = {name.removesuffix("_on") for name in SWITCHES} | {"predb"}
    assert {name for name, one in report.items() if one["state"] == "off"} == services
    for path, said in {
        "/api/games/search?q=cyberpunk": "IGDB is off. Turn it on in Settings, Games.",
        "/api/comics/issues": "Metron is off. Turn it on in Settings, Comics.",
        "/api/comics/latest": "Metron is off. Turn it on in Settings, Comics.",
        "/api/screens/movie/550": "TMDB is off. Turn it on in Settings, Screens.",
        "/api/arr/radarr/profiles": "TMDB is off. Turn it on in Settings, Screens.",
        "/api/books/1": "Hardcover is off. Turn it on in Settings, Books.",
        "/api/prowlarr/indexers": "Prowlarr is off. Turn it on in Settings, Games.",
    }.items():
        resp = await client.get(path)
        assert (resp.status_code, resp.json()["detail"]) == (409, said), path
    assert asked == []


async def test_health_says_which_source_turned_a_service_off_and_at_once(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    stub_http(monkeypatch, lambda _: httpx.Response(500))
    await client.put("/api/settings", json=ALL_SET)
    assert (await client.get("/api/settings/health")).json()["radarr"]["state"] == "faulty"
    await client.put("/api/settings", json={"tmdb_on": False, "metron_on": False})
    report = (await client.get("/api/settings/health")).json()
    assert (report["tmdb"]["state"], report["tmdb"]["error"]) == ("off", "")
    assert (report["radarr"]["state"], report["radarr"]["error"]) == ("off", "TMDB is off")
    assert (report["suwayomi"]["state"], report["suwayomi"]["error"]) == ("off", "Metron is off")


async def test_prowlarr_turned_on_again_searches_for_what_waited(
    client: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    ran: list[bool] = []

    async def search() -> int:
        ran.append(True)
        return 0

    monkeypatch.setattr(grabs, "search_waiting", search)
    db.save_settings({**ALL_SET, "prowlarr_on": False})
    await client.put("/api/settings", json={"prowlarr_on": True})
    assert ran == [True]
