"""Syncing with Google Drive, against a stand-in for Google."""

from urllib.parse import quote

import pytest
from google import SCOPE, FakeGoogle


@pytest.fixture
def google():
    return FakeGoogle()


@pytest.fixture
def open_phone(open_app, google):
    """Opens the app on another phone that shares the same Google account."""

    def open_page(drafts=None, client_id="test.apps.googleusercontent.com"):
        def answer(route):
            return google.answer(route)

        page = open_app(answer=answer)
        config = f"export const googleClientId = '{client_id}';"
        page.route(
            "**/config.js", lambda route: route.fulfill(content_type="text/javascript", body=config)
        )
        page.reload()
        for name, (wins, losses) in (drafts or {}).items():
            add_draft(page, name, wins, losses)
        return page

    return open_page


@pytest.fixture
def connected_phone(open_phone):
    def open_page(drafts=None):
        page = open_phone(drafts)
        sync(page)
        return page

    return open_page


def add_draft(page, name, wins, losses):
    page.click("#add")
    page.fill("#f-set", name)
    page.fill("#f-wins", str(wins))
    page.fill("#f-losses", str(losses))
    page.click("#saveBtn")


def sync(page):
    """Taps the button, which connects the first time, and waits for it to finish."""
    page.click("#driveGo")
    wait_until_synced(page)


def wait_until_synced(page):
    wait_for_status(page, "Saved in Google Drive")


def wait_for_status(page, text):
    page.wait_for_selector(f"#driveText:has-text('{text}')", timeout=8000)


def drafts_on(page):
    return {text.split(" · ")[0] for text in page.locator(".run .sub").all_inner_texts()}


def test_hidden_without_a_client_id(open_phone):
    assert open_phone(client_id="").is_hidden("#drive")


def test_connecting_saves_the_log(open_phone, google, home, take_picture):
    page = open_phone({"Alpha": (4, 1)})
    take_picture(page, "drive-not-connected")
    assert google.writes == 0
    sync(page)
    assert google.results() == {"Alpha": (4, 1)}
    assert google.file_details["name"] == "Magpick draft log.json"
    assert google.file_details["appProperties"] == {"app": "arena-draft-log"}
    assert "me@example.com" in page.inner_text("#driveText")
    take_picture(page, "drive-connected")

    [asked] = google.sign_ins
    assert asked["scope"] == SCOPE, "asks only for its own files"
    assert asked["redirect_uri"] == home


def test_the_sign_in_is_not_left_lying_around(connected_phone, google):
    page = connected_phone()
    assert page.evaluate("location.hash") == ""
    assert google.token not in page.evaluate("JSON.stringify(localStorage)")


def test_changes_are_sent_by_themselves(connected_phone, google):
    page = connected_phone({"Alpha": (4, 1)})
    writes = google.writes
    page.click("text=Won a game")
    wait_until_synced(page)
    assert google.results() == {"Alpha": (5, 1)}
    page.click("#toast button")
    wait_until_synced(page)
    assert google.results() == {"Alpha": (4, 1)}
    assert google.writes == writes + 2


def test_nothing_is_written_when_nothing_changed(connected_phone, google):
    page = connected_phone({"Alpha": (4, 1)})
    writes = google.writes
    sync(page)
    assert google.writes == writes


def test_two_phones_share_one_log(connected_phone, google):
    first = connected_phone({"Alpha": (4, 1)})
    second = connected_phone()
    assert drafts_on(second) == {"Alpha"}

    add_draft(second, "Beta", 2, 3)
    wait_until_synced(second)
    add_draft(first, "Gamma", 7, 0)
    wait_until_synced(first)
    assert google.results() == {"Alpha": (4, 1), "Beta": (2, 3), "Gamma": (7, 0)}
    assert drafts_on(first) == {"Alpha", "Beta", "Gamma"}


def test_a_deleted_draft_stays_deleted(connected_phone, google):
    first = connected_phone({"Alpha": (4, 1), "Beta": (2, 3)})
    second = connected_phone()
    first.click(".run > button:has-text('Beta')")
    first.click("text=Delete")
    wait_until_synced(first)
    sync(second)
    assert drafts_on(second) == {"Alpha"}
    assert set(google.results()) == {"Alpha"}


def test_an_expired_sign_in_is_flagged(connected_phone, google, take_picture):
    page = connected_phone({"Alpha": (4, 1)})
    google.token = "token-2"
    add_draft(page, "Beta", 3, 3)
    wait_for_status(page, "not in Google Drive yet")
    assert page.locator("#drive.due").count() == 1
    take_picture(page, "drive-changes-to-send")

    page.reload()
    wait_for_status(page, "not in Google Drive yet")
    assert drafts_on(page) == {"Alpha", "Beta"}
    sync(page)
    assert set(google.results()) == {"Alpha", "Beta"}
    assert google.sign_ins[-1]["login_hint"] == "me@example.com"


def test_offline_drafts_are_sent_later(connected_phone, google):
    page = connected_phone()
    google.is_down = True
    add_draft(page, "Alpha", 1, 3)
    wait_for_status(page, "could not be reached")
    google.is_down = False
    sync(page)
    assert set(google.results()) == {"Alpha"}


def test_a_damaged_file_is_not_overwritten(connected_phone, google):
    page = connected_phone({"Alpha": (4, 1)})
    google.file = '{"oops'
    page.click("#driveGo")
    wait_for_status(page, "left alone")
    assert google.file == '{"oops'


@pytest.mark.parametrize(
    ("reply", "message"),
    [
        ("deny", "was not connected"),
        ("grant_without_drive", "box ticked"),
        ("grant_someone_else", "had expired"),
    ],
)
def test_a_failed_sign_in_is_explained(open_phone, google, reply, message):
    google.reply = getattr(google, reply)
    page = open_phone()
    page.click("#driveGo")
    page.wait_for_selector(f"#msg:has-text('{message}')")
    assert page.evaluate("sessionStorage.length") == 0
    assert page.inner_text("#driveGo") == "Connect Google Drive"


def test_a_link_cannot_connect_someone_elses_drive(open_phone, home):
    page = open_phone()
    page.goto("about:blank")
    page.goto(f"{home}#state=abc&access_token=evil&expires_in=3599&scope={quote(SCOPE)}")
    page.wait_for_selector("#msg:has-text('different browser')")
    assert page.evaluate("sessionStorage.length") == 0
    assert page.evaluate("location.hash") == ""


def test_disconnecting_keeps_the_drafts(connected_phone):
    page = connected_phone({"Alpha": (4, 1)})
    page.click("#driveOff")
    assert drafts_on(page) == {"Alpha"}
    assert page.inner_text("#driveGo") == "Connect Google Drive"
