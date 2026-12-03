"""Card model and deck loading for cooKING.

Pure data layer — no pygame, no network, no ambient randomness.
See docs/plan.md §7.3 (engine purity) and §3.7 (deck composition).
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

CATEGORY_ORDER = (
    "meat", "seafood", "vegetable", "fruit",
    "dairy", "grain_pastry", "herb_spice", "sweet",
)

VALID_CATEGORIES = set(CATEGORY_ORDER)


@dataclass(frozen=True)
class Card:
    id: str
    type: str  # "individual" | "generalist" | "equipment"
    name: str
    categories: tuple[str, ...] = ()
    copies: int = 1

    @property
    def is_food(self) -> bool:
        """Equipment is not food; it never counts toward the serve minimum."""
        return self.type in ("individual", "generalist")


@dataclass(frozen=True)
class CardInstance:
    """One physical card in play: a catalog entry plus a unique copy id."""

    inst_id: str
    card_id: str


def load_cards(path: str | Path = "data/cards.json") -> list[Card]:
    """Load the deck catalog from data/cards.json."""
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    cards: list[Card] = []
    for entry in data["cards"]:
        cards.append(Card(
            id=entry["id"],
            type=entry["type"],
            name=entry["name"],
            categories=tuple(entry.get("categories", ())),
            copies=int(entry["copies"]),
        ))
    return cards


def deck_totals(cards: list[Card]) -> dict[str, int]:
    """Return physical-card count per card type."""
    totals: dict[str, int] = {}
    for card in cards:
        totals[card.type] = totals.get(card.type, 0) + card.copies
    return totals
