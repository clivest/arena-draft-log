"""Win rates, card rankings and progress, on a small phone."""

import pytest

COMMONS = [f"Common {i}" for i in range(12)]
RUNS = [(7, 2), (2, 3), (4, 3), (1, 3), (7, 1), (5, 3), (3, 3), (7, 2), (6, 3), (7, 0)]
SMALL_PHONE = 360


def deck(*names):
    return [*({"n": 1, "name": name} for name in names), {"n": 8, "name": "Plains"}]


@pytest.fixture
def mixed_drafts(make_draft):
    tarkir = {"set": "Tarkir: Dragonstorm"}
    return [
        make_draft(
            **tarkir, id="a", colours=["W", "R"], wins=7, losses=1, deck=deck(*COMMONS, "Strong")
        ),
        make_draft(
            **tarkir, id="b", colours=["B", "R"], wins=1, losses=3, deck=deck(*COMMONS, "Weak")
        ),
        make_draft(id="c", set="Bloomburrow", colours=["G"], wins=3, losses=3, deck=deck("Other")),
    ]


def rows(page):
    return [row.replace("\n", " ") for row in page.locator("#bars > div").all_inner_texts()]


def test_win_rate_by_colour_and_set(open_app, mixed_drafts, take_picture):
    page = open_app(mixed_drafts, width=SMALL_PHONE)
    assert len(rows(page)) == 4
    assert rows(page)[0].startswith("Red 67%")
    take_picture(page, "statistics-colour")
    page.select_option("#setPick", "Tarkir: Dragonstorm")
    assert len(rows(page)) == 3
    page.click("[data-by=deck]")
    assert sorted(row.split()[0] for row in rows(page)) == ["Boros", "Rakdos"]


def test_card_ranking(open_app, mixed_drafts, take_picture):
    page = open_app(mixed_drafts, width=SMALL_PHONE)
    page.select_option("#setPick", "Tarkir: Dragonstorm")
    page.click("[data-by=cards]")
    assert len(rows(page)) == 10
    assert "Strong" in rows(page)[0]
    page.click("#more")
    assert len(rows(page)) == 14
    assert "Weak" in rows(page)[-1]
    assert not any("Plains" in row or "Other" in row for row in rows(page))
    take_picture(page, "statistics-cards")
    page.select_option("#setPick", "Bloomburrow")
    assert rows(page)[0].startswith("1 Other")


@pytest.mark.parametrize("scheme", ["light", "dark"])
def test_progress(open_app, make_draft, take_picture, scheme):
    drafts = [
        make_draft(
            id=f"p{i}",
            date=f"2026-12-{10 + i}",
            colours=["W", "R"],
            wins=wins,
            losses=losses,
            finished=True,
        )
        for i, (wins, losses) in enumerate(RUNS)
    ]
    page = open_app(drafts, width=SMALL_PHONE, color_scheme=scheme)
    assert page.locator("#tiles dd").all_inner_texts() == ["72%", "4 of 10", "4.9"]

    page.locator("#plot").click(position={"x": 40, "y": 60})
    assert "Boros went 7–2. 78% over 1 draft." in page.inner_text("#tip")
    page.focus("#plot")
    page.keyboard.press("ArrowRight")
    assert "went 2–3" in page.inner_text("#tip")
    take_picture(page, f"statistics-progress-{scheme}")


def test_progress_waits_for_enough_drafts(open_app, make_draft):
    page = open_app([make_draft()])
    assert page.is_hidden("#prog")
    page = open_app([make_draft(), make_draft(id="b")])
    assert page.is_visible("#tiles")
    assert page.is_hidden("#trend")
