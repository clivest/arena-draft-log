"""Opens the built site in a phone-sized Chrome. Nothing outside this computer is contacted."""

import functools
import http.server
import json
import os
import threading
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).parents[2]
PICTURES = ROOT / "test-output"
DRAFTS_KEY = "arena-draft-log-v1"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@pytest.fixture(scope="session")
def home():
    """The address of the built site."""
    handler = functools.partial(QuietHandler, directory=str(ROOT / "dist"))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}/"
    server.shutdown()


@pytest.fixture(scope="session")
def chrome():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        yield browser
        browser.close()


@pytest.fixture
def open_app(chrome, home):
    """Opens the app as a new phone would.

    drafts: saved before the app starts, as a list or as raw text
    answer: handles requests to other sites, which otherwise fail as if offline
    """
    contexts = []
    errors = []

    def open_page(drafts=None, answer=None, width=390, **options):
        context = chrome.new_context(
            viewport={"width": width, "height": 844},
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
            **options,
        )
        contexts.append(context)

        def route(request_route):
            if request_route.request.url.startswith((home, "blob:", "data:")):
                request_route.continue_()
            elif not (answer and answer(request_route)):
                request_route.abort()

        context.route("**/*", route)
        page = context.new_page()
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on(
            "console",
            lambda message: (
                errors.append(message.text) if "Content Security Policy" in message.text else None
            ),
        )
        page.goto(home)
        if drafts is not None:
            store_drafts(page, drafts)
        return page

    yield open_page
    for context in contexts:
        context.close()
    assert errors == [], "errors on the page"


def store_drafts(page, drafts):
    text = drafts if isinstance(drafts, str) else json.dumps(drafts)
    page.evaluate("([key, text]) => localStorage.setItem(key, text)", [DRAFTS_KEY, text])
    page.reload()


@pytest.fixture
def stored():
    """Reads the drafts the app has saved."""

    def read(page):
        return json.loads(page.evaluate("key => localStorage.getItem(key)", DRAFTS_KEY) or "[]")

    return read


@pytest.fixture
def make_draft():
    def make(**changes):
        draft = {
            "id": "a",
            "date": "2026-12-30",
            "set": "Foundations",
            "format": "Quick Draft",
            "colours": ["W"],
            "wins": 2,
            "losses": 0,
            "finished": False,
            "deck": [],
            "notes": "",
            "created": 1,
            "updated": 1000,
        }
        return draft | changes

    return make


@pytest.fixture
def take_picture():
    """Saves a picture of the whole page, and checks that nothing runs off the side."""
    PICTURES.mkdir(exist_ok=True)

    def take(page, name):
        page.screenshot(path=PICTURES / f"{name}.png", full_page=True)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (
            f"{name} is wider than the screen"
        )

    return take


@pytest.fixture(scope="session")
def arena():
    """Real screenshots, and what should be read from them.

    Set FIXTURES to a folder to use your own.
    """
    folder = Path(os.environ.get("FIXTURES", ROOT / "test" / "fixtures"))
    expected = json.loads((folder / "expected.json").read_text())
    return {"deck_page": folder / "deck.png", "event_page": folder / "event.png", **expected}
