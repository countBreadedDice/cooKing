"""Deck integrity tests. The deck must always be 400 cards.

These run with `uv run pytest` and are the M0 "done when" gate.
"""
from pathlib import Path

import pytest

from game.cards import load_cards

REPO_ROOT = Path(__file__).resolve().parent.parent
DECK_PATH = REPO_ROOT / "data" / "cards.json"

VALID_CATEGORIES = {
    "meat", "seafood", "vegetable", "fruit",
    "dairy", "grain_pastry", "herb_spice", "sweet",
}


@pytest.fixture(scope="module")
def cards():
    return load_cards(DECK_PATH)


def test_file_parses_and_lists_cards():
    import json
    data = json.loads(DECK_PATH.read_text(encoding="utf-8"))
    assert isinstance(data["cards"], list)
    assert len(data["cards"]) == 172  # unique catalog entries


def test_deck_has_400_physical_cards(cards):
    totals = {}
    for c in cards:
        totals[c.type] = totals.get(c.type, 0) + c.copies
    assert totals["individual"] == 240
    assert totals["generalist"] == 140
    assert totals["equipment"] == 20
    assert sum(totals.values()) == 400


def test_card_ids_are_unique(cards):
    ids = [c.id for c in cards]
    assert len(ids) == len(set(ids))


def test_categories_are_valid(cards):
    for c in cards:
        if c.type != "equipment":
            assert set(c.categories) <= VALID_CATEGORIES, f"bad category on {c.id}"


def test_copies_are_positive(cards):
    assert all(c.copies >= 1 for c in cards)
