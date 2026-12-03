"""Scoring tests — the King's verdict, per docs/plan.md §3.6 (v1.3)."""
from __future__ import annotations

from game.rules import Rules
from game.scoring import score_game
from game.state import Whim

from .helpers import build_state, inst, put_in_course


def test_worked_example_from_the_spec_totals_14():
    state = build_state()
    state.featured["main"] = [inst("salmon", 0), inst("butter", 0),
                              inst("mushroom", 0)]
    put_in_course(state, 0, "main",
                  [("salmon", 1, True), ("ocean_bounty", 0, True),
                   ("oven", 0, True), ("pear", 0, True)],
                  served=True)

    main = score_game(state)[0].courses["main"]
    assert main.subtotal == 14  # 4 base + 5 featured + 3 category + 2 equipment
    tags = [line.tags for line in main.lines]
    assert ["base", "featured_exact"] in tags
    assert ["base", "category"] in tags
    assert ["base", "equipment"] in tags
    assert ["base"] in tags  # Pear: base only, no double count


def test_individual_whim_hits_retroactively_per_card():
    state = build_state()
    state.featured["main"] = [inst("salmon", 0), inst("butter", 0)]
    put_in_course(state, 0, "main",
                  [("salmon", 1, True), ("salmon", 2, True), ("pear", 0, True)],
                  served=True)
    # Bob served first and banned Salmon — after Alice had already cooked two.
    state.whims["main"] = Whim("main", placed_by=1, inst=inst("salmon", 3),
                               scope="specific")

    main = score_game(state)[0].courses["main"]
    assert main.whim_total == -10
    assert main.subtotal == (3 + 5 + 5) - 10  # base + two exact featured - whim
    hit = [line for line in main.lines if "whim" in line.tags]
    assert len(hit) == 2  # both Salmon cards hit, Pear untouched


def test_generalist_whim_bans_a_whole_category():
    state = build_state()
    state.featured["main"] = [inst("butter", 0)]
    put_in_course(state, 0, "main",
                  [("beef", 0, True), ("salmon", 0, True), ("oven", 0, True)],
                  served=True)
    state.whims["main"] = Whim("main", placed_by=1, inst=inst("fresh_meat", 0),
                               scope="category")

    main = score_game(state)[0].courses["main"]
    assert main.whim_total == -5  # Beef is meat; Salmon and Oven are not
    assert main.subtotal == 3 - 5 + 2  # base - whim + one equipment bonus


def test_match_bonuses_never_stack():
    state = build_state()
    state.featured["main"] = [inst("tomato", 0), inst("mushroom", 0)]
    put_in_course(state, 0, "main",
                  [("tomato", 1, True), ("pear", 0, True)], served=True)

    main = score_game(state)[0].courses["main"]
    # Tomato: exact featured (+5) — not also +3 for sharing "vegetable".
    # Pear: one +3 for "fruit" (tomato is dual [vegetable, fruit]) — not two.
    assert main.subtotal == 6 + 4


def test_only_one_equipment_per_course_scores_its_bonus():
    state = build_state()
    put_in_course(state, 0, "main", [("oven", 0, True), ("oven", 1, True)],
                  served=True)
    main = score_game(state)[0].courses["main"]
    assert main.subtotal == 3 + 1  # first Oven +2, second Oven base only


def test_unserved_courses_score_flat_and_ignore_whims():
    state = build_state()
    state.whims["main"] = Whim("main", placed_by=1, inst=inst("salmon", 0),
                               scope="specific")
    put_in_course(state, 0, "main",
                  [("salmon", 1, True), ("pear", 0, False)], served=False)

    main = score_game(state)[0].courses["main"]
    assert main.subtotal == 2  # unserved_card per card, no bonuses, no whim
    assert main.whim_total == 0


def test_hand_penalty_and_sweep_bonus():
    rules = Rules.from_config({"points": {"sweep_bonus": 1}})
    state = build_state(hands={0: [("pear", 0), ("pear", 1)]}, rules=rules)
    state.players[0].sweeps = 3

    score = score_game(state)[0]
    assert score.hand_penalty == -2
    assert score.sweep_points == 3
    assert score.total == 1


def test_whim_damage_cap_per_course():
    rules = Rules.from_config({"points": {"whim_cap_per_course": -10}})
    state = build_state(rules=rules)
    put_in_course(state, 0, "main",
                  [("salmon", 0, True), ("salmon", 1, True), ("salmon", 2, True)],
                  served=True)
    state.whims["main"] = Whim("main", placed_by=1, inst=inst("salmon", 3),
                               scope="specific")

    main = score_game(state)[0].courses["main"]
    assert main.whim_total == -10  # capped from -15
    assert main.whim_capped is True


def test_blind_cards_are_revealed_at_scoring():
    state = build_state()
    state.featured["main"] = [inst("beef", 0)]
    put_in_course(state, 0, "main", [("beef", 1, False)], served=True)

    main = score_game(state)[0].courses["main"]
    assert len(main.lines) == 1
    line = main.lines[0]
    assert line.name == "Beef"
    assert line.points == 6  # base 1 + exact featured 5 — identity revealed
