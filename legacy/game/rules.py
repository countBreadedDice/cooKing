"""Game rules and tunables, loaded from data/config.json by the caller.

The engine never reads files; callers build a Rules from config and pass it
in (docs/plan.md §6: every number is data, never hardcoded).
"""
from __future__ import annotations

from dataclasses import dataclass, field

DEFAULT_POINTS: dict[str, int | None] = {
    "card_base": 1,
    "featured_exact": 5,
    "category_match": 3,
    "equipment": 2,
    "whim_hit": -5,
    "hand_card_end": -1,
    "unserved_card": 1,
    "whim_cap_per_course": None,  # null = uncapped (docs/plan.md §6)
    "sweep_bonus": 0,
}


@dataclass(frozen=True)
class Rules:
    hand_size: int = 7
    featured_per_course: int = 3
    serve_minimum_food: int = 3
    refill_draw: int = 2
    deck_mode: str = "full"
    points: dict[str, int | None] = field(default_factory=lambda: dict(DEFAULT_POINTS))

    @classmethod
    def from_config(cls, tunables: dict) -> Rules:
        points = dict(DEFAULT_POINTS)
        points.update(tunables.get("points", {}))
        return cls(
            hand_size=tunables.get("hand_size", 7),
            featured_per_course=tunables.get("featured_per_course", 3),
            serve_minimum_food=tunables.get("serve_minimum_food_cards", 3),
            refill_draw=tunables.get("refill_draw", 2),
            deck_mode=tunables.get("deck_mode", "full"),
            points=points,
        )
