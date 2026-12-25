"""Monitored comic series: matching a #1 to a source series, adding it once readable, and
following the library from then on."""

import asyncio
import json
from typing import Any

import httpx
import pytest
from httpx import AsyncClient

from robin import comics, db, suwayomi
from tests.conftest import notify_to, stub_http

SOURCE = "7185601298150078890"


def test_the_series_is_the_issue_without_its_number() -> None:
    assert suwayomi.series_title("Midnight X-Men #1") == "Midnight X-Men"
    assert suwayomi.series_title("G.I. Joe: A Real American Hero / Tomb Raider #1") == (
        "G.I. Joe: A Real American Hero / Tomb Raider"
    )


def test_a_punctuated_title_is_also_searched_by_its_plain_words() -> None:
    assert suwayomi.queries("DC's Quoth the Raven... Whatever") == [
        "DC's Quoth the Raven... Whatever",
        "Quoth the Raven",
    ]
    assert suwayomi.queries("Avengelyne") == ["Avengelyne"]


def manga(manga_id: int, title: str, in_library: bool = False) -> dict[str, Any]:
    return {"id": manga_id, "title": title, "inLibrary": in_library}


def test_the_match_is_the_same_name_from_the_year_of_its_first_issue() -> None:
    results = [
        manga(1, "Batman: Tales of the Demon (2020)"),
        manga(2, "The Demon (1990-1995)"),
        manga(3, "The Demon (2026-)"),
        manga(4, "The Demon: Hell is Earth (2017-)"),
    ]
    assert suwayomi.pick(results, "The Demon", 2026) == results[2]
    # Only the older run is up, so nothing is taken.
    assert suwayomi.pick(results[:2], "The Demon", 2026) is None


def test_a_leading_the_does_not_stop_a_match() -> None:
    results = [manga(1, "The Avengers (2018-)"), manga(2, "The Avengers (2026-)")]
    assert suwayomi.pick(results, "Avengers", 2026) == results[1]
    assert suwayomi.pick([manga(3, "Avengers (2026-)")], "The Avengers", 2026) is not None
    assert "Avengers" in suwayomi.queries("The Avengers")


def test_punctuation_does_not_stop_a_match() -> None:
    results = [manga(9, "DC's Quoth the Raven… Whatever (2026-)")]
    assert suwayomi.pick(results, "DC's Quoth the Raven... Whatever", 2026) == results[0]


@pytest.fixture
def suwayomi_stub(monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    """A Suwayomi with one series on its source."""
    state: dict[str, Any] = {
        "listed": True,
        "chapters": [],
        "added": [],
        "searches": [],
        "kinds": [],
        "downloads": [],
        "removed": [],
        "library": [],
        # What Suwayomi already has from the source in its own database.
        "known": [],
    }

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        variables = body["variables"]
        if "fetchSourceManga" in body["query"]:
            assert variables["source"] == SOURCE
            state["kinds"].append(variables.get("type", "SEARCH"))
            if variables.get("type") != "LATEST":
                state["searches"].append(variables["query"])
            listed = [manga(1954, "Midnight X-Men (2026-)", 1954 in state["added"])]
            found = listed if state["listed"] else []
            return httpx.Response(200, json={"data": {"fetchSourceManga": {"mangas": found}}})
        if "fetchMangaAndChapters" in body["query"]:
            chapters = [{"id": c} for c in state["chapters"]]
            data = {"fetchMangaAndChapters": {"chapters": chapters}}
            errors = [] if chapters else [{"message": "No chapters found"}]
            return httpx.Response(200, json={"data": data, "errors": errors})
        if "fetchManga(" in body["query"]:
            series = {**manga(variables["id"], "Midnight X-Men (2026-)", True), "thumbnailUrl": ""}
            return httpx.Response(200, json={"data": {"fetchManga": {"manga": series}}})
        if "enqueueChapterDownloads" in body["query"]:
            assert "startDownloader" in body["query"]
            state["downloads"].append(variables["ids"])
            done = {"clientMutationId": None}
            queued = {"enqueueChapterDownloads": done, "startDownloader": done}
            return httpx.Response(200, json={"data": queued})
        if "includesInsensitive" in body["query"]:
            assert variables["source"] == SOURCE
            term = variables["title"].casefold()
            found = [m for m in state["known"] if term in m["title"].casefold()]
            return httpx.Response(200, json={"data": {"mangas": {"nodes": found}}})
        if "mangas(condition" in body["query"]:
            return httpx.Response(200, json={"data": {"mangas": {"nodes": state["library"]}}})
        if "inLibrary: false" in body["query"]:
            state["removed"].append(variables["id"])
            manga_row = {"id": variables["id"], "inLibrary": False}
            return httpx.Response(200, json={"data": {"updateManga": {"manga": manga_row}}})
        if "updateManga" in body["query"]:
            state["added"].append(variables["id"])
            manga_row = {"id": variables["id"], "inLibrary": True}
            return httpx.Response(200, json={"data": {"updateManga": {"manga": manga_row}}})
        raise AssertionError(body["query"])

    stub_http(monkeypatch, handler)
    return state


async def test_a_series_is_added_as_soon_as_the_source_lists_it(
    client: AsyncClient, suwayomi_stub: dict[str, Any], delivered: list[dict[str, Any]]
) -> None:
    await client.put(
        "/api/settings",
        json={
            "metron_token": "metron-key",
            "suwayomi_url": "https://suwayomi.test/",
            "suwayomi_source_id": SOURCE,
            **notify_to(comics="comics"),
        },
    )
    first = {
        "id": "8870001",
        "title": "Midnight X-Men #1",
        "url": "https://leagueofcomicgeeks.com/comic/8870001/midnight-x-men-1",
        "publisher": "Marvel Comics",
        "cover": "https://s3.test/large-8870001.jpg",
        "week": "2026-10-07",
        "suwayomi": True,
    }

    # Not on the source yet, so it waits.
    suwayomi_stub["listed"] = False
    monitored = (await client.post("/api/comics/monitored", json=first)).json()
    assert (monitored["status"], monitored["series"], monitored["year"]) == (
        "monitored",
        "Midnight X-Men",
        2026,
    )
    assert suwayomi_stub["searches"] == ["Midnight X-Men", "Midnight"]
    assert suwayomi_stub["added"] == []

    # Listed, with no issue out yet, which is enough.
    suwayomi_stub["listed"] = True
    assert await suwayomi.add_found_series() == 1
    assert suwayomi_stub["added"] == [1954]
    [notice] = delivered
    assert notice["url"].startswith("ntfys://ntfy.test/comics?")
    assert notice["title"] == "Midnight X-Men is in your library"
    assert notice["body"] == "No issue yet"

    [row] = (await client.get("/api/comics/monitored")).json()
    assert (row["status"], row["suwayomi_id"], row["issues"]) == ("tracking", 1954, 0)
    assert row["next"] is None, "Suwayomi announces its issues, it is not dated"

    # Suwayomi follows it now. Nothing looks for it again, monitoring it again changes nothing.
    searches = len(suwayomi_stub["searches"])
    assert await suwayomi.add_found_series() == 0
    again = (await client.post("/api/comics/monitored", json=first)).json()
    assert again["status"] == "tracking"
    assert len(suwayomi_stub["searches"]) == searches

    # Stopping it takes it out of the library too.
    assert (await client.delete(f"/api/comics/monitored/{row['id']}")).status_code == 204
    assert (await client.get("/api/comics/monitored")).json() == []
    assert suwayomi_stub["removed"] == [1954]


async def test_the_issue_count_is_taken_when_the_series_is_added(
    client: AsyncClient, suwayomi_stub: dict[str, Any], delivered: list[dict[str, Any]]
) -> None:
    await client.put(
        "/api/settings",
        json={
            "metron_token": "metron-key",
            "suwayomi_url": "https://suwayomi.test",
            "suwayomi_source_id": SOURCE,
        },
    )
    suwayomi_stub["chapters"] = [4100, 4101]
    first = {
        "id": "2",
        "title": "Midnight X-Men #1",
        "url": "https://x.test",
        "week": "2026-10-07",
        "suwayomi": True,
    }
    added = (await client.post("/api/comics/monitored", json=first)).json()
    assert (added["status"], added["issues"]) == ("tracking", 2)
    assert suwayomi_stub["downloads"] == [[4100, 4101]], "every issue downloads at once"
    assert delivered == []


async def test_nothing_is_looked_for_until_suwayomi_is_configured(
    client: AsyncClient, suwayomi_stub: dict[str, Any]
) -> None:
    first = {"id": "1", "title": "Avengelyne #1", "url": "https://x.test", "week": "2026-10-07"}
    assert (await client.post("/api/comics/monitored", json=first)).json()["status"] == "monitored"
    assert await suwayomi.add_found_series() == 0
    assert suwayomi_stub["searches"] == []


async def test_the_comics_search_answers_with_covers_suwayomi_can_serve(
    client: AsyncClient, suwayomi_stub: dict[str, Any]
) -> None:
    resp = await client.get("/api/comics/search", params={"q": "Midnight"})
    assert resp.status_code == 409, "a search needs a source to ask"

    await client.put(
        "/api/settings",
        json={
            "metron_token": "metron-key",
            "suwayomi_url": "https://suwayomi.test/",
            "suwayomi_source_id": SOURCE,
        },
    )
    [found] = (await client.get("/api/comics/search", params={"q": "Midnight"})).json()
    assert found["title"] == "Midnight X-Men (2026-)"
    assert found["url"] == "https://suwayomi.test/manga/1954"
    assert suwayomi_stub["added"] == [], "searching adds nothing to the library"

    suwayomi_stub["chapters"] = [4100]
    added = (await client.post("/api/comics/series/1954/library")).json()
    assert added["inLibrary"] is True
    assert added["issues"] == 1
    assert added["chapters"] == [{"id": 4100, "name": "", "downloaded": False}]
    assert suwayomi_stub["downloads"] == [[4100]], "adding from a search downloads too"
    assert (await client.post("/api/comics/series/1954/download")).status_code == 204
    assert suwayomi_stub["downloads"] == [[4100], [4100]]

    [recent] = (await client.get("/api/comics/latest")).json()
    assert recent["url"] == "https://suwayomi.test/manga/1954"
    assert recent["issues"] == 1, "a series with one issue is tagged #1"
    assert suwayomi_stub["kinds"] == ["SEARCH", "LATEST"]


async def test_clearing_found_comics_hides_them_and_keeps_their_status(client: AsyncClient) -> None:
    for issue_id, status in (("1", "added"), ("2", "monitored")):
        comic = db.monitor_comic(
            issue_id=issue_id,
            title=f"Series {issue_id} #1",
            series=f"Series {issue_id}",
            year=2026,
            publisher="DC Comics",
            url=f"https://leagueofcomicgeeks.com/comic/{issue_id}/x",
            cover=None,
        )
        if status == "added":
            db.mark_comic_added(int(comic["id"]), 77, 1)

    assert (await client.post("/api/comics/monitored/clear-found")).status_code == 204
    rows = {c["issue_id"]: c for c in db.rows("comics")}
    assert rows["1"]["cleared_at"] and rows["1"]["status"] == "added"
    assert rows["2"]["cleared_at"] is None


async def test_latest_is_kept_and_answered_at_once_while_it_is_asked_again(
    client: AsyncClient, suwayomi_stub: dict[str, Any]
) -> None:
    await client.put(
        "/api/settings",
        json={
            "metron_token": "metron-key",
            "suwayomi_url": "https://suwayomi.test/",
            "suwayomi_source_id": SOURCE,
        },
    )
    first = await client.get("/api/comics/latest")
    await client.get("/api/comics/latest")
    assert suwayomi_stub["kinds"] == ["LATEST"], "kept, not asked again"

    with db.conn() as c:
        c.execute("UPDATE cache SET expires_at = '2000-01-01' WHERE key LIKE 'suwayomi:latest:%'")
    suwayomi_stub["listed"] = False
    stale = await client.get("/api/comics/latest")
    assert stale.json() == first.json()

    while db._refreshing:
        await asyncio.sleep(0)
    fresh = await client.get("/api/comics/latest")
    assert fresh.json() == []
    assert suwayomi_stub["kinds"] == ["LATEST", "LATEST"], "asked once behind the page"


def shelved(
    manga_id: int,
    title: str,
    issues: int,
    downloaded: int | None = None,
    source: str = SOURCE,
) -> dict[str, Any]:
    """A library series, each of its issues downloaded up to `downloaded`, all by default."""
    done = issues if downloaded is None else downloaded
    return {
        "id": manga_id,
        "title": title,
        "sourceId": source,
        "thumbnailUrl": f"/api/v1/manga/{manga_id}/thumbnail",
        "chapters": {
            "totalCount": issues,
            "nodes": [
                {"sourceOrder": n, "name": f"#{n}", "isDownloaded": n <= done}
                for n in range(1, issues + 1)
            ],
        },
    }


async def suwayomi_on(client: AsyncClient) -> None:
    await client.put(
        "/api/settings",
        json={
            "metron_token": "metron-key",
            "suwayomi_url": "https://suwayomi.test",
            "suwayomi_source_id": SOURCE,
            **notify_to(comics="comics"),
        },
    )


async def test_the_library_is_monitored_and_each_new_issue_announced_once(
    client: AsyncClient, suwayomi_stub: dict[str, Any], delivered: list[dict[str, Any]]
) -> None:
    await suwayomi_on(client)
    suwayomi_stub["library"] = [shelved(209, "Corpse Knight (2026-)", 6)]

    # Taken in as it is, nothing announced.
    assert await suwayomi.sync_library() == 0
    [row] = (await client.get("/api/comics/monitored")).json()
    assert (row["status"], row["series"], row["year"], row["suwayomi_id"]) == (
        "tracking",
        "Corpse Knight",
        2026,
        209,
    )
    assert row["cover"] == "https://suwayomi.test/api/v1/manga/209/thumbnail"
    assert delivered == []

    suwayomi_stub["library"] = [shelved(209, "Corpse Knight (2026-)", 7)]
    assert await suwayomi.sync_library() == 1
    [notice] = delivered
    assert notice["title"] == "Corpse Knight #7"
    assert await suwayomi.sync_library() == 0, "an issue is announced once"

    suwayomi_stub["library"] = [shelved(209, "Corpse Knight (2026-)", 9)]
    assert await suwayomi.sync_library() == 1
    assert delivered[-1]["title"] == "2 new issues of Corpse Knight"

    # An empty library is not read as everything gone.
    suwayomi_stub["library"] = []
    assert await suwayomi.sync_library() == 0
    assert len(db.rows("comics")) == 1

    # Gone from the library, gone from Robin.
    suwayomi_stub["library"] = [shelved(300, "Elsewhere (2026-)", 1, source="1")]
    assert await suwayomi.sync_library() == 0
    assert (await client.get("/api/comics/monitored")).json() == []
    assert suwayomi_stub["removed"] == []


async def test_an_issue_is_notified_once_downloaded_and_back_issues_never(
    client: AsyncClient, suwayomi_stub: dict[str, Any], delivered: list[dict[str, Any]]
) -> None:
    await suwayomi_on(client)
    suwayomi_stub["library"] = [shelved(209, "Corpse Knight (2026-)", 6, downloaded=1)]
    await suwayomi.sync_library()

    # Its back issues finish downloading, and a new one is listed, not downloaded yet.
    suwayomi_stub["library"] = [shelved(209, "Corpse Knight (2026-)", 7, downloaded=6)]
    assert await suwayomi.sync_library() == 0

    suwayomi_stub["library"] = [shelved(209, "Corpse Knight (2026-)", 7)]
    assert await suwayomi.sync_library() == 1
    assert delivered[-1]["title"] == "Corpse Knight #7"
    assert await suwayomi.sync_library() == 0


async def test_a_series_of_another_source_stays_and_none_is_taken_in_from_it(
    client: AsyncClient, suwayomi_stub: dict[str, Any]
) -> None:
    await suwayomi_on(client)
    suwayomi_stub["library"] = [shelved(209, "Corpse Knight (2026-)", 6)]
    await suwayomi.sync_library()

    suwayomi_stub["library"] = [
        shelved(209, "Corpse Knight (2026-)", 6, source="1"),
        shelved(210, "Absolute Batman (2024-)", 6, source="1"),
    ]
    await suwayomi.sync_library()
    assert [r["suwayomi_id"] for r in db.rows("comics")] == [209]


async def test_a_waiting_series_the_library_holds_is_tracked_not_taken_in_twice(
    client: AsyncClient, suwayomi_stub: dict[str, Any]
) -> None:
    first = {"id": "2", "title": "Midnight X-Men #1", "url": "https://x.test", "week": "2026-10-07"}
    waiting = (await client.post("/api/comics/monitored", json=first)).json()
    assert waiting["status"] == "monitored"

    await suwayomi_on(client)
    suwayomi_stub["library"] = [shelved(1954, "Midnight X-Men (2026-)", 1)]
    await suwayomi.sync_library()
    [row] = (await client.get("/api/comics/monitored")).json()
    assert (row["id"], row["status"], row["suwayomi_id"]) == (waiting["id"], "tracking", 1954)


async def test_a_week_names_the_metron_series_of_a_library_series(
    client: AsyncClient, suwayomi_stub: dict[str, Any]
) -> None:
    await suwayomi_on(client)
    suwayomi_stub["library"] = [
        shelved(209, "Corpse Knight (2026-)", 6),
        shelved(300, "The Demon (1990-)", 4),
    ]
    await suwayomi.sync_library()
    week = [
        {"series_id": 77, "series": "Corpse Knight", "year": 2026, "publisher": "Image"},
        {"series_id": 78, "series": "The Demon", "year": 2026, "publisher": "DC Comics"},
    ]
    suwayomi.link(week)
    linked = {r["series"]: (r["series_id"], r["publisher"]) for r in db.rows("comics")}
    assert linked == {"Corpse Knight": (77, "Image"), "The Demon": (None, "")}, (
        "another run of the same name is not it"
    )


async def test_the_library_is_not_asked_without_suwayomi(
    client: AsyncClient, suwayomi_stub: dict[str, Any]
) -> None:
    assert await suwayomi.sync_library() == 0
    assert suwayomi_stub["kinds"] == []


async def test_any_issue_opens_in_suwayomi_while_the_source_carries_its_run(
    client: AsyncClient, suwayomi_stub: dict[str, Any]
) -> None:
    await suwayomi_on(client)
    asked: dict[str, str | int] = {"series": "Midnight X-Men", "year": 2026}
    found = (await client.get("/api/comics/on-suwayomi", params=asked)).json()
    assert (found["id"], found["url"]) == (1954, "https://suwayomi.test/manga/1954")
    assert suwayomi_stub["added"] == [], "nothing is added to the library"

    searches = len(suwayomi_stub["searches"])
    await client.get("/api/comics/on-suwayomi", params=asked)
    assert len(suwayomi_stub["searches"]) == searches, "kept"

    older: dict[str, str | int] = {"series": "Midnight X-Men", "year": 2027}
    assert (await client.get("/api/comics/on-suwayomi", params=older)).json() is None


async def test_what_suwayomi_already_knows_answers_without_searching_the_source(
    client: AsyncClient, suwayomi_stub: dict[str, Any]
) -> None:
    await suwayomi_on(client)
    suwayomi_stub["known"] = [manga(1097, "Lost Fantasy (2025-)")]
    asked: dict[str, str | int] = {"series": "Lost Fantasy", "year": 2025}
    found = (await client.get("/api/comics/on-suwayomi", params=asked)).json()
    assert found["id"] == 1097
    assert suwayomi_stub["searches"] == []


async def test_a_waiting_series_suwayomi_knows_is_added_on_the_next_library_pass(
    client: AsyncClient, suwayomi_stub: dict[str, Any], delivered: list[dict[str, Any]]
) -> None:
    await suwayomi_on(client)
    suwayomi_stub["listed"] = False
    first = {
        "id": "2",
        "title": "Midnight X-Men #1",
        "url": "https://x.test",
        "week": "2026-10-07",
        "suwayomi": True,
    }
    assert (await client.post("/api/comics/monitored", json=first)).json()["status"] == "monitored"
    suwayomi_stub["searches"] = []
    suwayomi_stub["known"] = [manga(1954, "Midnight X-Men (2026-)")]
    await suwayomi.sync_library()
    assert suwayomi_stub["added"] == [1954]
    assert suwayomi_stub["searches"] == [], "the source is not searched"
    assert delivered[-1]["title"] == "Midnight X-Men is in your library"


async def test_a_page_reads_the_library_again_at_most_once_a_minute(
    client: AsyncClient, suwayomi_stub: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    await suwayomi_on(client)
    monkeypatch.setattr(suwayomi, "_page_synced", 0.0)
    suwayomi_stub["library"] = [shelved(209, "Corpse Knight (2026-)", 6)]
    assert (await client.get("/api/comics/monitored")).json() == [], "the page does not wait"
    await asyncio.gather(*suwayomi._behind)
    [row] = (await client.get("/api/comics/monitored")).json()
    assert (row["series"], row["status"]) == ("Corpse Knight", "tracking")

    suwayomi_stub["library"] = []
    assert len((await client.get("/api/comics/monitored")).json()) == 1, "not again so soon"


async def test_monitoring_an_issue_of_a_series_the_library_holds_tracks_it_once_unannounced(
    client: AsyncClient, suwayomi_stub: dict[str, Any], delivered: list[dict[str, Any]]
) -> None:
    await suwayomi_on(client)
    suwayomi_stub["library"] = [shelved(1954, "Midnight X-Men (2026-)", 1)]
    await suwayomi.sync_library()
    suwayomi_stub["known"] = [manga(1954, "Midnight X-Men (2026-)", True)]

    first = {
        "id": "2",
        "title": "Midnight X-Men #1",
        "url": "https://metron.cloud/issue/2/",
        "series_id": 100,
        "week": "2026-10-07",
    }
    monitored = (await client.post("/api/comics/monitored", json=first)).json()
    assert (monitored["status"], monitored["issue_id"], monitored["series_id"]) == (
        "tracking",
        "2",
        100,
    )
    [row] = (await client.get("/api/comics/monitored")).json()
    assert row["suwayomi_id"] == 1954
    assert suwayomi_stub["added"] == []
    assert delivered == [], "the user put it in the library, nothing to announce"


async def test_a_waiting_series_already_in_the_library_is_linked_unannounced(
    client: AsyncClient, suwayomi_stub: dict[str, Any], delivered: list[dict[str, Any]]
) -> None:
    first = {"id": "2", "title": "Midnight X-Men #1", "url": "https://x.test", "week": "2026-10-07"}
    await client.post("/api/comics/monitored", json=first)
    await suwayomi_on(client)
    suwayomi_stub["known"] = [manga(1954, "Midnight X-Men (2026-)", True)]
    suwayomi_stub["library"] = [shelved(1954, "Midnight X-Men (2026-)", 1)]
    await suwayomi.sync_library()
    [row] = (await client.get("/api/comics/monitored")).json()
    assert (row["status"], row["suwayomi_id"], row["issue_id"]) == ("tracking", 1954, "2")
    assert delivered == []


async def test_monitor_alone_never_touches_suwayomi(
    client: AsyncClient, suwayomi_stub: dict[str, Any], delivered: list[dict[str, Any]]
) -> None:
    await suwayomi_on(client)
    suwayomi_stub["known"] = [manga(1954, "Midnight X-Men (2026-)")]
    first = {"id": "2", "title": "Midnight X-Men #1", "url": "https://x.test", "week": "2026-10-07"}
    monitored = (await client.post("/api/comics/monitored", json=first)).json()
    assert (monitored["status"], monitored["suwayomi"]) == ("monitored", 0)
    await suwayomi.sync_library()
    assert await suwayomi.add_found_series() == 0
    assert (suwayomi_stub["added"], suwayomi_stub["searches"], delivered) == ([], [], [])

    # Added to Suwayomi from there, the same series is looked for and added.
    again = (await client.post("/api/comics/monitored", json={**first, "suwayomi": True})).json()
    assert (again["id"], again["status"], again["suwayomi"]) == (monitored["id"], "tracking", 1)
    assert suwayomi_stub["added"] == [1954]


async def test_adding_to_suwayomi_needs_suwayomi(
    client: AsyncClient, suwayomi_stub: dict[str, Any]
) -> None:
    first = {"id": "2", "title": "Midnight X-Men #1", "url": "https://x.test", "week": "2026-10-07"}
    added = await client.post("/api/comics/monitored", json={**first, "suwayomi": True})
    assert added.status_code == 409


async def test_with_its_switch_on_monitor_adds_to_suwayomi(
    client: AsyncClient, suwayomi_stub: dict[str, Any]
) -> None:
    await suwayomi_on(client)
    await client.put("/api/settings", json={"suwayomi_add": True})
    assert (await client.get("/api/settings")).json()["suwayomi_add"] is True
    suwayomi_stub["known"] = [manga(1954, "Midnight X-Men (2026-)")]
    first = {"id": "2", "title": "Midnight X-Men #1", "url": "https://x.test", "week": "2026-10-07"}
    monitored = (await client.post("/api/comics/monitored", json=first)).json()
    assert (monitored["status"], monitored["suwayomi"]) == ("tracking", 1)
    assert suwayomi_stub["added"] == [1954]


async def test_removing_what_a_favourite_added_takes_it_out_of_suwayomi_too(
    client: AsyncClient,
    suwayomi_stub: dict[str, Any],
    monkeypatch: pytest.MonkeyPatch,
    delivered: list[dict[str, Any]],
) -> None:
    async def nothing_coming(kind: str, ids: list[int]) -> list[dict[str, Any]]:
        return []

    monkeypatch.setattr(comics, "favourite_releases", nothing_coming)
    await suwayomi_on(client)
    star = db.add_favourite("comics", "publisher", 1, "Marvel", None)
    suwayomi_stub["library"] = [shelved(209, "Corpse Knight (2026-)", 6)]
    await suwayomi.sync_library()
    why = {"kind": "favourite", "id": star["id"], "name": "Marvel"}
    with db.conn() as c:
        c.execute("UPDATE comics SET origin_json = ?", (json.dumps(why),))

    [reached] = (await client.get(f"/api/favourites/{star['id']}/reach")).json()["titles"]
    assert reached["places"] == ["Robin", "Suwayomi"]

    async def refused(settings: Any, manga_id: int) -> None:
        raise suwayomi.SuwayomiError("down")

    with monkeypatch.context() as down:
        down.setattr(suwayomi, "remove_from_library", refused)
        stopped = await client.post(f"/api/favourites/{star['id']}/stop", json={})
    assert stopped.json() == {"stopped": 0, "failed": 1}
    assert delivered[-1]["title"] == "Could not remove 1 from Suwayomi"
    stopped = await client.post(f"/api/favourites/{star['id']}/stop", json={})
    assert stopped.json() == {"stopped": 1, "failed": 0}
    assert suwayomi_stub["removed"] == [209]
    assert db.rows("comics") == []
