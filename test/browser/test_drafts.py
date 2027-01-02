"""Saving, changing, backing up and restoring drafts."""

import json

import pytest


def add_draft(page, name, wins=0, losses=0):
    page.click("#add")
    page.fill("#f-set", name)
    page.fill("#f-wins", str(wins))
    page.fill("#f-losses", str(losses))
    page.click("#saveBtn")


def restore(page, drafts):
    """Restores a backup and returns what the app said about it."""
    backup = json.dumps({"app": "arena-draft-log", "version": 1, "drafts": drafts})
    file = {"name": "backup.json", "mimeType": "application/json", "buffer": backup.encode()}
    page.set_input_files("#restore", file)
    page.wait_for_selector("#toast:has-text('restored')")
    return page.inner_text("#toast span")


def test_drafts_are_kept(open_app, take_picture):
    page = open_app()
    take_picture(page, "home-empty")
    add_draft(page, "First", 4, 1)
    add_draft(page, "Second", 2, 3)
    page.reload()
    assert page.locator(".run").count() == 2
    assert page.inner_text("#wl") == "6–4"
    page.click(".run > button >> nth=0")
    take_picture(page, "home")


def test_results_can_be_added_and_undone(open_app, make_draft):
    page = open_app([make_draft(wins=6, losses=2)])
    page.click("text=Won a game")
    assert page.inner_text("#wl") == "7–2"
    assert "in progress" not in page.inner_text(".run")
    page.click("#toast button")
    assert page.inner_text("#wl") == "6–2"
    assert "in progress" in page.inner_text(".run")


def test_a_draft_can_be_edited(open_app, make_draft, stored):
    page = open_app([make_draft()])
    page.click(".run > button")
    page.click("text=Edit")
    page.click("[aria-label='One win more']")
    page.fill("#f-notes", "Good deck")
    page.click("#saveBtn")
    [draft] = stored(page)
    assert (draft["id"], draft["wins"], draft["notes"]) == ("a", 3, "Good deck")


def test_deleting_can_be_undone(open_app, make_draft):
    page = open_app([make_draft()])
    page.click(".run > button")
    page.click("text=Delete")
    assert page.locator(".run").count() == 0
    page.click("#toast button")
    assert page.locator(".run").count() == 1


def test_a_backup_brings_back_deleted_drafts(open_app, make_draft, tmp_path):
    page = open_app([make_draft(wins=5)])
    with page.expect_download() as download:
        page.click("#backup")
    backup = tmp_path / "backup.json"
    download.value.save_as(backup)
    page.click(".run > button")
    page.click("text=Delete")
    page.set_input_files("#restore", backup)
    page.wait_for_selector(".run")
    assert page.inner_text("#wl") == "5–0"


def test_an_old_backup_keeps_newer_drafts(open_app, make_draft, stored):
    page = open_app([make_draft(wins=6, updated=5000)])
    message = restore(page, [make_draft(wins=2), make_draft(id="lost", wins=7)])
    assert message == "1 draft restored. 1 already here and up to date"
    assert {draft["id"]: draft["wins"] for draft in stored(page)} == {"a": 6, "lost": 7}


def test_drafts_from_the_first_version_get_an_id(open_app, make_draft, stored):
    old = make_draft()
    del old["id"]
    page = open_app([old, old])
    ids = [draft["id"] for draft in stored(page)]
    page.reload()
    assert len(set(ids)) == 2
    assert [draft["id"] for draft in stored(page)] == ids


@pytest.mark.parametrize("damaged", ["{broken", '{"not": "a list"}', "null"])
def test_damaged_drafts_are_set_aside(open_app, make_draft, stored, damaged):
    page = open_app(damaged)
    assert "were damaged" in page.inner_text("#msg")
    assert page.evaluate("localStorage.getItem('arena-draft-log-v1-damaged')") == damaged
    restore(page, [make_draft()])
    assert len(stored(page)) == 1


def test_the_sideboard_is_not_counted(open_app):
    page = open_app()
    page.click("#add")
    page.fill("#f-deck", "Deck\n17 Plains\n23 Shock\n\nSideboard\n5 Opt")
    assert page.inner_text("#size") == "40 cards"


def test_date_and_format_boxes_match(open_app):
    page = open_app()
    page.click("#add")
    date = page.locator("#f-date").bounding_box()
    format_ = page.locator("#f-format").bounding_box()
    for side in ("y", "width", "height"):
        assert date[side] == format_[side]
