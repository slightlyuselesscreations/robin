"""Interactive search against Prowlarr.

Prowlarr is not running in tests, so the wire format is pinned instead: the request Robin
sends, and what it makes of the answer. Those are the two halves that break silently.
"""

from collections.abc import Callable

import httpx
import pytest
from httpx import AsyncClient

from robin import db, prowlarr, upstream

Stub = Callable[[Callable[[httpx.Request], httpx.Response]], list[httpx.Request]]


def configured() -> None:
    db.save_settings({"prowlarr_url": "http://prowlarr.test", "prowlarr_api_key": "secret"})


RELEASES = [
    {
        "guid": "a",
        "title": "Cyberpunk.2077-CODEX",
        "indexerId": 3,
        "indexer": "TorrentLeech",
        "size": 60_000_000_000,
        "seeders": 12,
        "leechers": 2,
        "age": 40,
        "protocol": "torrent",
        "infoUrl": "http://tl/1",
        "indexerFlags": ["FreeLeech", "Internal"],
        "categories": [{"id": 4050, "name": "PC/Games"}],
    },
    {
        "guid": "b",
        "title": "Cyberpunk.2077.REPACK-RUNE",
        "indexerId": 3,
        "indexer": "TorrentLeech",
        "size": 40_000_000_000,
        "seeders": 90,
        "leechers": 1,
        "age": 5,
        "protocol": "torrent",
        "categories": [],
    },
    {
        "guid": "c",
        "title": "Cyberpunk.2077.Usenet",
        "indexerId": 4,
        "indexer": "Newz",
        "size": 50_000_000_000,
        "seeders": None,
        "leechers": None,
        "age": 1,
        "protocol": "usenet",
    },
]


async def test_the_search_request_is_what_prowlarr_expects(
    prowlarr_stub: Stub,
) -> None:
    configured()
    seen = prowlarr_stub(lambda _: httpx.Response(200, json=RELEASES))

    await prowlarr.raw("Cyberpunk 2077")

    request = seen[0]
    assert request.method == "GET"
    assert str(request.url).startswith("http://prowlarr.test/api/v1/search")
    assert request.headers["X-Api-Key"] == "secret"

    params = request.url.params
    assert params["query"] == "Cyberpunk 2077"
    assert params["type"] == "search"
    assert params.get_list("categories") == ["4050"], "PC games, not the whole PC parent"


async def test_nothing_is_sent_until_prowlarr_is_configured(
    prowlarr_stub: Stub,
) -> None:
    seen = prowlarr_stub(lambda _: httpx.Response(200, json=[]))

    with pytest.raises(upstream.NotConfigured, match="not configured"):
        await prowlarr.raw("Cyberpunk 2077")
    assert seen == []


async def test_a_rejected_key_says_so(prowlarr_stub: Stub) -> None:
    configured()
    prowlarr_stub(lambda _: httpx.Response(401))

    with pytest.raises(upstream.UpstreamError, match="rejected the API key"):
        await prowlarr.raw("Cyberpunk 2077")


async def test_every_indexer_is_searched_when_none_are_chosen(prowlarr_stub: Stub) -> None:
    configured()
    seen = prowlarr_stub(lambda _: httpx.Response(200, json=RELEASES))

    await prowlarr.raw("Cyberpunk 2077")

    assert "indexerIds" not in seen[0].url.params


async def test_only_the_chosen_indexers_are_searched(prowlarr_stub: Stub) -> None:
    """Scoped at Prowlarr rather than filtered afterwards, so a tracker with no games is
    never asked in the first place."""
    configured()
    db.save_settings({"prowlarr_indexer_ids_json": "[3, 9]"})
    seen = prowlarr_stub(lambda _: httpx.Response(200, json=RELEASES))

    await prowlarr.raw("Cyberpunk 2077")

    assert seen[0].url.params.get_list("indexerIds") == ["3", "9"]


async def test_the_sync_is_scoped_the_same_way(prowlarr_stub: Stub) -> None:
    configured()
    db.save_settings({"prowlarr_indexer_ids_json": "[5]"})
    seen = prowlarr_stub(lambda _: httpx.Response(200, json=RELEASES))

    await prowlarr.raw("")

    assert seen[0].url.params.get_list("indexerIds") == ["5"]
    assert seen[0].url.params["query"] == ""


async def test_the_indexer_list_is_shaped_for_the_settings_page(prowlarr_stub: Stub) -> None:
    configured()
    prowlarr_stub(
        lambda _: httpx.Response(
            200,
            json=[
                {"id": 3, "name": "TorrentLeech", "enable": True},
                {"id": 9, "name": "Anime Only", "enable": False},
            ],
        )
    )

    assert await prowlarr.indexers() == [
        {"id": 3, "name": "TorrentLeech", "enabled": True},
        {"id": 9, "name": "Anime Only", "enabled": False},
    ]


async def test_the_pc_parent_category_is_never_asked_for(prowlarr_stub: Stub) -> None:
    """4000 also carries 4010 PC/0day, 4020 PC/ISO and 4030 PC/Mac, so asking for it returns
    application software. Both paths are scoped to games alone."""
    configured()
    seen = prowlarr_stub(lambda _: httpx.Response(200, json=RELEASES))

    await prowlarr.raw("Cyberpunk 2077")

    for request in seen:
        assert request.url.params.get_list("categories") == ["4050"]


async def test_a_grab_hands_the_release_to_prowlarrs_download_client(prowlarr_stub: Stub) -> None:
    configured()
    seen = prowlarr_stub(lambda _: httpx.Response(200, json={}))
    await prowlarr.grab(RELEASES[0])
    assert (seen[0].method, seen[0].url.path) == ("POST", "/api/v1/search")
    assert seen[0].headers["X-Api-Key"] == "secret"
    assert httpx.Response(200, content=seen[0].content).json() == {"guid": "a", "indexerId": 3}


async def test_a_search_comes_back_best_seeded_first_without_prowlarrs_key(
    client: AsyncClient, prowlarr_stub: Stub
) -> None:
    configured()
    db.upsert_games([{"igdb_id": 1877, "name": "Baldur's Gate 3", "platforms": ["PC"]}])
    leaky = [{**r, "downloadUrl": "http://prowlarr.test/dl?apikey=secret"} for r in RELEASES]
    seen = prowlarr_stub(lambda _: httpx.Response(200, json=leaky))

    resp = await client.get("/api/prowlarr/search", params={"igdb_id": 1877})

    assert resp.status_code == 200
    assert resp.json()["term"] == "Baldurs Gate 3", "punctuation would throw away results"
    assert seen[0].url.params["query"] == "Baldurs Gate 3"
    releases = resp.json()["releases"]
    assert [r["guid"] for r in releases] == ["b", "a", "c"]
    assert releases[1]["flags"] == ["freeleech", "internal"]
    assert "secret" not in resp.text


async def test_a_picked_release_monitors_the_game_and_is_grabbed_once(
    client: AsyncClient, prowlarr_stub: Stub
) -> None:
    configured()
    db.upsert_games([{"igdb_id": 1877, "name": "Cyberpunk 2077", "platforms": ["PC"]}])
    seen = prowlarr_stub(lambda r: httpx.Response(200, json=RELEASES if r.method == "GET" else {}))

    pick = {"igdb_id": 1877, "guid": "a"}
    assert (await client.post("/api/prowlarr/grab", json=pick)).status_code == 204
    [grabbed] = [r for r in seen if r.method == "POST"]
    assert grabbed.read() == b'{"guid":"a","indexerId":3}'
    [row] = (await client.get("/api/monitored")).json()
    assert (row["status"], row["matched_release"]) == ("matched", "Cyberpunk.2077-CODEX")

    assert (await client.post("/api/prowlarr/grab", json=pick)).status_code == 409


async def test_other_words_are_searched_for_and_grabbed_by(
    client: AsyncClient, prowlarr_stub: Stub
) -> None:
    configured()
    db.upsert_games([{"igdb_id": 1877, "name": "Cyberpunk 2077", "platforms": ["PC"]}])
    seen = prowlarr_stub(lambda r: httpx.Response(200, json=RELEASES if r.method == "GET" else {}))
    found = await client.get("/api/prowlarr/search", params={"igdb_id": 1877, "q": "cyber: punk"})
    assert found.json()["term"] == "cyber punk"
    pick = {"igdb_id": 1877, "guid": "a", "q": "cyber: punk"}
    assert (await client.post("/api/prowlarr/grab", json=pick)).status_code == 204
    assert {r.url.params["query"] for r in seen if r.method == "GET"} == {"cyber punk"}
    # Nothing left of the words is the game's own name again, never everything lately listed.
    found = await client.get("/api/prowlarr/search", params={"igdb_id": 1877, "q": "!?"})
    assert found.json()["term"] == "Cyberpunk 2077"


async def test_a_console_game_is_not_searched(client: AsyncClient, prowlarr_stub: Stub) -> None:
    configured()
    db.upsert_games([{"igdb_id": 7, "name": "Console Only", "platforms": ["PS5"]}])
    seen = prowlarr_stub(lambda _: httpx.Response(200, json=[]))
    resp = await client.get("/api/prowlarr/search", params={"igdb_id": 7})
    assert resp.status_code == 409
    assert seen == []
