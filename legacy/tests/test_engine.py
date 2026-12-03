"""Engine behavior: setup, turn flow, legality, whims, endgame, privacy."""
from __future__ import annotations

import json
import random
from pathlib import Path

from game.cards import load_cards
from game.moves import Move, apply, legal_moves
from game.rules import Rules
from game.scoring import score_game
from game.state import COURSES, Whim, from_dict, new_game, to_dict, view

from .helpers import build_state, inst, put_in_course

REPO_ROOT = Path(__file__).resolve().parent.parent
DECK_PATH = REPO_ROOT / "data" / "cards.json"


def test_new_game_deals_and_reveals_individual_featured():
    cards = load_cards(DECK_PATH)
    state = new_game(["A", "B"], cards, Rules(), seed=1)
    assert all(len(p.hand) == 7 for p in state.players)
    for course in COURSES:
        assert len(state.featured[course]) == 3
        for i in state.featured[course]:
            assert state.card(i).type == "individual"
    assert len(state.deck) == 400 - 14 - 9


def test_new_game_is_deterministic():
    cards = load_cards(DECK_PATH)
    first = new_game(["A", "B"], cards, Rules(), seed=123)
    second = new_game(["A", "B"], cards, Rules(), seed=123)
    assert to_dict(first) == to_dict(second)


def test_turn_flow_requires_action_before_serve():
    state = build_state(hands={0: [("salmon", 0), ("beef", 0)], 1: [("pear", 0)]})
    kinds = {m.kind for m in legal_moves(state)}
    assert kinds == {"cook", "blind_cook", "refill"}  # no sweep: row is empty

    state = apply(state, Move("cook", course="appetizer", inst_id="salmon#0"))
    assert state.action_taken is True
    assert {m.kind for m in legal_moves(state)} == {"end_turn"}

    state = apply(state, Move("end_turn"))
    assert state.current == 1
    assert state.action_taken is False


def test_refill_is_two_phase_and_public_discard():
    state = build_state()  # deck has exactly 2 cards
    state = apply(state, Move("refill"))
    assert len(state.pending_refill) == 2
    moves = legal_moves(state)
    assert {m.kind for m in moves} == {"refill_keep"}

    chosen, discarded = moves[0].inst_id, moves[1].inst_id
    state = apply(state, Move("refill_keep", inst_id=chosen))
    assert [i.inst_id for i in state.players[0].hand] == [chosen]
    assert [i.inst_id for i in state.row] == [discarded]
    assert {m.kind for m in legal_moves(state)} == {"end_turn"}


def test_sweep_takes_the_whole_row():
    state = build_state()
    state.row = [inst("pear", 0), inst("mushroom", 0)]
    state = apply(state, Move("sweep"))
    assert state.players[0].sweeps == 1
    assert len(state.players[0].hand) == 2
    assert state.row == []


def test_served_course_is_locked():
    state = build_state(hands={0: [("salmon", 0)], 1: []})
    put_in_course(state, 0, "appetizer", [("beef", 0, True), ("pear", 0, True)],
                  served=True)
    moves = legal_moves(state)
    assert not any(m.kind == "cook" and m.course == "appetizer" for m in moves)
    assert not any(m.kind == "blind_cook" and m.course == "appetizer" for m in moves)


def test_equipment_cap_blocks_second_deliberate_cook():
    state = build_state(hands={0: [("oven", 0), ("grill", 0)], 1: []})
    put_in_course(state, 0, "main", [("oven", 3, True)])
    moves = legal_moves(state)
    grill_courses = {m.course for m in moves if m.kind == "cook" and m.inst_id == "grill#0"}
    assert "main" not in grill_courses
    assert "appetizer" in grill_courses
    # blind cooks ignore the cap — you can't see what you're placing
    assert Move("blind_cook", course="main") in moves


def test_serve_minimum_counts_blind_food_but_not_blind_equipment():
    state = build_state(hands={0: [], 1: []}, action_taken=True)
    put_in_course(state, 0, "appetizer",
                  [("salmon", 0, True), ("beef", 0, True), ("pear", 0, False)])
    assert Move("serve", course="appetizer") in legal_moves(state)

    state = build_state(hands={0: [], 1: []}, action_taken=True)
    put_in_course(state, 0, "appetizer",
                  [("salmon", 0, True), ("beef", 0, True), ("oven", 0, False)])
    assert Move("serve", course="appetizer") not in legal_moves(state)


def test_first_server_places_whim_with_shadow_scope():
    # Alice serves appetizer first with a generalist in hand -> category scope.
    state = build_state(hands={0: [("fresh_meat", 0)], 1: [("pear", 0)]},
                        action_taken=True)
    put_in_course(state, 0, "appetizer",
                  [("salmon", 0, True), ("beef", 0, True), ("pear", 0, True)])
    state = apply(state, Move("serve", course="appetizer"))
    assert state.players[0].courses["appetizer"].served
    assert state.pending_whim == "appetizer"
    moves = legal_moves(state)
    assert {m.kind for m in moves} == {"place_whim"}

    state = apply(state, Move("place_whim", course="appetizer",
                              inst_id="fresh_meat#0"))
    whim = state.whims["appetizer"]
    assert whim is not None and whim.placed_by == 0
    assert whim.scope == "category"
    assert whim.inst.inst_id == "fresh_meat#0"
    assert len(state.players[0].hand) == 0  # the Whim card left the hand

    # Bob serving later does not get to place a second Whim for the course.
    state = apply(state, Move("end_turn"))
    put_in_course(state, 1, "appetizer",
                  [("pear", 1, True), ("beef", 1, True), ("salmon", 1, True)])
    state = apply(state, Move("cook", course="main", inst_id="pear#0"))
    state = apply(state, Move("serve", course="appetizer"))
    assert state.pending_whim is None
    assert state.whims["appetizer"].placed_by == 0


def test_individual_whim_gets_specific_scope():
    state = build_state(hands={0: [("pear", 2)], 1: []}, action_taken=True)
    put_in_course(state, 0, "dessert",
                  [("pear", 0, True), ("butter", 0, True), ("mushroom", 0, True)])
    state = apply(state, Move("serve", course="dessert"))
    state = apply(state, Move("place_whim", course="dessert", inst_id="pear#2"))
    assert state.whims["dessert"].scope == "specific"


def test_first_server_with_empty_hand_places_no_whim():
    state = build_state(hands={0: [], 1: []}, action_taken=True)
    put_in_course(state, 0, "main",
                  [("salmon", 0, True), ("beef", 0, True), ("pear", 0, True)])
    state = apply(state, Move("serve", course="main"))
    assert state.pending_whim is None
    assert state.whims["main"] is None
    assert state.first_server["main"] == 0


def test_race_endgame_gives_each_other_player_one_final_turn():
    state = build_state(hands={0: [("fresh_meat", 0)], 1: [("pear", 0)]},
                        action_taken=True)
    put_in_course(state, 0, "appetizer", [("beef", 0, True), ("pear", 1, True)],
                  served=True)
    put_in_course(state, 0, "dessert", [("butter", 0, True), ("mushroom", 0, True)],
                  served=True)
    put_in_course(state, 0, "main",
                  [("salmon", 0, True), ("salmon", 1, True), ("beef", 1, True)])
    state.first_server.update({"appetizer": 0, "dessert": 0})

    state = apply(state, Move("serve", course="main"))
    assert state.phase == "final_turns"
    assert state.final_queue == [1]
    assert state.pending_whim == "main"

    state = apply(state, Move("place_whim", course="main", inst_id="fresh_meat#0"))
    state = apply(state, Move("end_turn"))
    assert state.current == 1 and state.phase == "final_turns"

    state = apply(state, Move("blind_cook", course="appetizer"))
    state = apply(state, Move("end_turn"))
    assert state.phase == "done"
    assert legal_moves(state) == []
    assert len(score_game(state)) == 2


def test_no_legal_action_means_pass():
    state = build_state()
    state.deck = []
    state.row = []
    assert legal_moves(state) == [Move("end_turn")]
    state = apply(state, Move("end_turn"))
    assert state.current == 1


def test_view_privacy():
    state = build_state(hands={0: [("grill", 0)], 1: [("pear", 0)]})
    put_in_course(state, 0, "appetizer",
                  [("salmon", 0, True), ("beef", 0, False)])
    state.featured["main"] = [inst("salmon", 2)]
    state.whims["main"] = Whim("main", placed_by=1, inst=inst("fresh_meat", 1),
                               scope="category")

    bob = view(state, 1)
    bob_view = json.dumps(bob)
    for secret in ("grill", "Grill", "fresh_meat", "Fresh Meat", "Beef", "beef"):
        assert secret not in bob_view, f"leaked to opponent: {secret}"
    assert "salmon" in bob_view  # featured is public
    alice_entry = next(p for p in bob["players"] if p["pid"] == 0)
    assert alice_entry["hand_count"] == 1  # counts are public
    assert "hand" not in alice_entry       # contents are not

    alice_view = json.dumps(view(state, 0))
    assert "grill" in alice_view  # your own hand is visible to you
    assert "Beef" not in alice_view  # but your own blind card is not
    assert view(state, 1)["whims"]["main"]["scope"] == "category"


def test_to_dict_roundtrip_and_play_continues():
    from .helpers import SYNTH_CATALOG

    state = build_state(hands={0: [("salmon", 0)], 1: [("pear", 0)]})
    put_in_course(state, 0, "main", [("salmon", 1, True), ("beef", 0, False)])
    state.row = [inst("mushroom", 0)]
    state.whims["main"] = Whim("main", placed_by=1, inst=inst("pear", 1),
                              scope="specific")

    data = to_dict(state)
    rebuilt = from_dict(data, SYNTH_CATALOG, Rules())
    assert to_dict(rebuilt) == data

    state = apply(rebuilt, Move("cook", course="appetizer", inst_id="salmon#0"))
    assert len(state.players[0].courses["appetizer"].cards) == 1


def test_random_bot_fuzz_completes():
    cards = load_cards(DECK_PATH)
    rules = Rules()
    for game_index in range(3):
        rng = random.Random(1000 + game_index)
        state = new_game(["A", "B", "C"], cards, rules, seed=game_index)
        moves_made = 0
        while state.phase != "done":
            moves = legal_moves(state)
            assert moves, "no legal moves before the game ended"
            state = apply(state, rng.choice(moves))
            moves_made += 1
            assert moves_made < 3000, "random game did not converge"
        scores = score_game(state)
        assert len(scores) == 3
        assert all(isinstance(s.total, int) for s in scores)
