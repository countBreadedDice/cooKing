"""Config integrity tests: tunables + palette stay complete and sane."""
from __future__ import annotations

import json
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
CONFIG_PATH = REPO_ROOT / "data" / "config.json"


def load_config() -> dict:
    return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))


def test_tunables_present_and_sane():
    t = load_config()["tunables"]
    assert t["hand_size"] == 7
    assert t["featured_per_course"] == 3
    assert t["serve_minimum_food_cards"] == 3
    assert t["max_equipment_per_course"] == 1
    assert t["equipment_counts_toward_minimum"] is False
    assert t["deck_mode"] in ("full", "scaled")


def test_points_table_complete():
    p = load_config()["tunables"]["points"]
    for key in (
        "card_base", "featured_exact", "category_match", "equipment",
        "whim_hit", "hand_card_end", "unserved_card",
        "whim_cap_per_course", "sweep_bonus",
    ):
        assert key in p, f"missing points knob: {key}"
    cap = p["whim_cap_per_course"]
    assert cap is None or isinstance(cap, int)
    assert p["sweep_bonus"] >= 0


def test_palette_has_all_eight_categories():
    cats = load_config()["palette"]["categories"]
    expected = {
        "meat", "seafood", "vegetable", "fruit",
        "dairy", "grain_pastry", "herb_spice", "sweet",
    }
    assert set(cats) == expected


def test_palette_types_and_specials():
    pal = load_config()["palette"]
    assert set(pal["card_types"]) == {"individual", "generalist", "equipment"}
    for key in ("featured_highlight", "whim_face_down", "card_back", "table_felt"):
        assert key in pal["special"], f"missing special color: {key}"
