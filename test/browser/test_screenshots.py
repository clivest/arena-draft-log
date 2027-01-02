"""Reading real Arena screenshots into the form."""

import base64
from pathlib import Path

import pytest

# Real cards that are easy to confuse with the ones in the deck.
SIMILAR_CARDS = [
    "Dalkovan Encampment",
    "Salt Road Skirmish",
    "Mardu Monument",
    "Mardu Siegebreaker",
    "Shock",
    "Shocking Sharpshooter",
    "War Report",
    "Summit Sentinel",
    "Reigning Monarch",
    "Plainswalker",
    "Bearer of Silence",
    "Rally the Ranks",
]
SETS = ["Khans of Tarkir", "Dragons of Tarkir", "Tarkir: Dragonstorm"]
ICON = Path(__file__).parents[2] / "public" / "icon.png"


@pytest.fixture
def scryfall(arena):
    """Answers for Scryfall, with the deck's cards among similar ones."""
    cards = [*SIMILAR_CARDS, *(card["name"] for card in arena["deck"])]
    answers = {
        "/catalog/card-names": [*cards, "Stormshriek Feral // Flush Out"],
        "/sets": [{"name": name, "set_type": "expansion"} for name in SETS],
    }

    def answer(route):
        for path, data in answers.items():
            if route.request.url == f"https://api.scryfall.com{path}":
                headers = {"Access-Control-Allow-Origin": "*"}
                route.fulfill(json={"data": data}, headers=headers)
                return True
        return False

    return answer


def choose(page, *files):
    page.click("#add")
    page.set_input_files("#pick", files)
    wait_until_read(page)


def wait_until_read(page):
    page.wait_for_selector("#read:has-text('Check it below')", timeout=120_000)


def record_in(page):
    return {
        "set": page.input_value("#f-set"),
        "format": page.input_value("#f-format"),
        "wins": int(page.input_value("#f-wins")),
        "losses": int(page.input_value("#f-losses")),
    }


def colours_in(page):
    return "".join(colour for colour in "WUBRG" if page.is_checked(f"#c-{colour}"))


def deck_in(page):
    lines = [line.split(" ", 1) for line in page.input_value("#f-deck").splitlines()]
    return {name: int(count) for count, name in lines}


def expected_record(arena):
    return {name: arena[name] for name in ("set", "format", "wins", "losses")}


def expected_deck(arena):
    return {card["name"]: card["n"] for card in arena["deck"]}


def test_reads_everything_when_card_names_are_known(open_app, arena, scryfall, take_picture):
    page = open_app(answer=scryfall, color_scheme="dark")
    choose(page, arena["deck_page"], arena["event_page"])
    assert record_in(page) == expected_record(arena)
    assert colours_in(page) == arena["colours"]
    assert deck_in(page) == expected_deck(arena)
    take_picture(page, "form-dark")


def test_reads_nearly_everything_offline(open_app, arena, take_picture):
    page = open_app()
    choose(page, arena["deck_page"], arena["event_page"])
    assert record_in(page) == expected_record(arena)
    assert colours_in(page) == arena["colours"]
    found, expected = deck_in(page), expected_deck(arena)
    assert sum(found.values()) == sum(expected.values())
    assert len(expected.keys() - found.keys()) <= 3, "misread names"
    take_picture(page, "form")


def test_a_later_screenshot_updates_the_saved_draft(open_app, arena, make_draft, take_picture):
    earlier = make_draft(
        set=arena["set"],
        format=arena["format"],
        colours=["W", "R"],
        wins=arena["wins"] - 2,
        deck=arena["deck"],
        notes="Keep me",
    )
    page = open_app([earlier])
    choose(page, arena["event_page"])
    take_picture(page, "form-same-draft")

    page.click("#which button:has-text('Update')")
    assert record_in(page) == expected_record(arena)
    assert page.input_value("#f-date") == earlier["date"]
    assert page.input_value("#f-notes") == "Keep me"
    assert colours_in(page) == "WR"

    page.click("#saveBtn")
    assert page.locator(".run").count() == 1
    assert page.inner_text("#wl") == f"{arena['wins']}–{arena['losses']}"


def test_a_copied_screenshot_can_be_pasted(open_app, arena, make_draft):
    same_event = expected_record(arena)
    page = open_app([make_draft(**same_event)], permissions=["clipboard-read", "clipboard-write"])
    picture = base64.b64encode(arena["event_page"].read_bytes()).decode()
    page.evaluate(
        """async (picture) => {
            const bytes = Uint8Array.from(atob(picture), (letter) => letter.charCodeAt(0));
            const blob = new Blob([bytes], { type: 'image/png' });
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        }""",
        picture,
    )
    page.click("#add")
    page.click("#paste")
    wait_until_read(page)
    assert record_in(page) == same_event

    page.click("#which button:has-text('No, it is a new draft')")
    page.click("#saveBtn")
    assert page.locator(".run").count() == 2


def test_pasting_something_else_is_explained(open_app):
    page = open_app(permissions=["clipboard-read", "clipboard-write"])
    page.evaluate("navigator.clipboard.writeText('hello')")
    page.click("#add")
    page.click("#paste")
    page.wait_for_selector("#read:has-text('no picture to paste')")


def test_a_draft_cannot_be_saved_while_reading(open_app, arena, stored):
    page = open_app()
    page.click("#add")
    page.set_input_files("#pick", [arena["deck_page"]])
    assert page.is_disabled("#saveBtn")
    page.focus("#f-set")
    page.keyboard.press("Enter")
    assert stored(page) == []


def test_cancelling_stops_the_reading(open_app, arena):
    page = open_app()
    page.click("#add")
    page.set_input_files("#pick", [arena["deck_page"]])
    page.wait_for_selector("#read:has-text('column')")
    page.click("#cancel")

    page.click("#add")
    assert page.inner_text("#pickText") == "Choose screenshots"
    assert page.is_enabled("#pick")
    assert page.is_enabled("#saveBtn")
    page.set_input_files("#pick", [arena["event_page"]])
    wait_until_read(page)
    assert record_in(page) == expected_record(arena)
    assert deck_in(page) == {}


def test_other_pictures_are_refused(open_app):
    page = open_app()
    page.click("#add")
    page.set_input_files("#pick", [ICON])
    page.wait_for_selector("#read:has-text('full, sideways Arena screenshots')")
