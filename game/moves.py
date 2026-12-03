"""Moves, legality, and application for cooKING.

Turn shape (docs/plan.md §3.3): exactly one action (cook / blind cook /
refill / sweep), then optionally serve ONE course — placing the King's Whim
first-of-course — then end the turn. Refill is two-phase: draw, then choose
which card to keep (the other goes face-up onto the central row).
"""
from __future__ import annotations

import copy
from dataclasses import dataclass

from .cards import CardInstance
from .state import (
    COURSES,
    WHIM_CATEGORY,
    WHIM_SPECIFIC,
    Course,
    CourseCard,
    GameState,
    PlayerState,
    Whim,
)

ACTION_KINDS = ("cook", "blind_cook", "refill", "sweep")


@dataclass(frozen=True)
class Move:
    kind: str
    course: str | None = None
    inst_id: str | None = None

    def __str__(self) -> str:
        if self.kind in ("cook", "blind_cook", "serve"):
            return f"{self.kind}:{self.course}"
        return self.kind


def course_food_count(state: GameState, player: PlayerState, course: str) -> int:
    """Food cards in a course — blind cards count (they are ingredients)."""
    return sum(1 for cc in player.courses[course].cards if state.card(cc.inst).is_food)


def _has_equipment(state: GameState, player: PlayerState, course: str) -> bool:
    return any(
        state.card(cc.inst).type == "equipment"
        for cc in player.courses[course].cards
    )


def legal_moves(state: GameState) -> list[Move]:
    """All legal moves for the current player given the turn phase."""
    if state.phase == "done":
        return []
    player = state.current_player
    if state.pending_refill:
        return [Move("refill_keep", inst_id=i.inst_id) for i in state.pending_refill]
    if state.pending_whim is not None:
        return [
            Move("place_whim", course=state.pending_whim, inst_id=i.inst_id)
            for i in player.hand
        ]
    moves: list[Move] = []
    if not state.action_taken:
        for course in COURSES:
            if player.courses[course].served:
                continue
            for inst in player.hand:
                card = state.card(inst)
                if card.type == "equipment" and _has_equipment(state, player, course):
                    continue
                moves.append(Move("cook", course=course, inst_id=inst.inst_id))
            if state.deck:
                moves.append(Move("blind_cook", course=course))
        if len(state.deck) >= state.rules.refill_draw:
            moves.append(Move("refill"))
        if state.row:
            moves.append(Move("sweep"))
        if not moves:
            # No legal action at all (empty hand, deck, and row): pass.
            moves.append(Move("end_turn"))
    else:
        if not state.served_this_turn:
            for course in COURSES:
                eligible = (
                    not player.courses[course].served
                    and course_food_count(state, player, course)
                    >= state.rules.serve_minimum_food
                )
                if eligible:
                    moves.append(Move("serve", course=course))
        moves.append(Move("end_turn"))
    return moves


def apply(state: GameState, move: Move) -> GameState:
    """Validate and apply a move, returning the new state."""
    if move not in legal_moves(state):
        raise ValueError(f"illegal move for player {state.current}: {move}")
    new_state = copy.deepcopy(state)
    _apply_validated(new_state, move)
    return new_state


def _take_from_hand(player: PlayerState, inst_id: str) -> CardInstance:
    for index, inst in enumerate(player.hand):
        if inst.inst_id == inst_id:
            return player.hand.pop(index)
    raise ValueError(f"card {inst_id} not in hand")


def _apply_validated(state: GameState, move: Move) -> None:
    player = state.current_player
    if move.kind == "cook":
        inst = _take_from_hand(player, move.inst_id)
        player.courses[move.course].cards.append(CourseCard(inst, face_up=True))
        state.action_taken = True
    elif move.kind == "blind_cook":
        inst = state.deck.pop()
        player.courses[move.course].cards.append(CourseCard(inst, face_up=False))
        state.action_taken = True
    elif move.kind == "refill":
        drawn = [state.deck.pop() for _ in range(state.rules.refill_draw)]
        state.pending_refill = drawn
        state.action_taken = True
    elif move.kind == "refill_keep":
        chosen = next(i for i in state.pending_refill if i.inst_id == move.inst_id)
        others = [i for i in state.pending_refill if i.inst_id != move.inst_id]
        state.pending_refill = []
        state.row.extend(others)
        player.hand.append(chosen)
    elif move.kind == "sweep":
        player.sweeps += 1
        player.hand.extend(state.row)
        state.row = []
        state.action_taken = True
    elif move.kind == "serve":
        course: Course = player.courses[move.course]
        course.served = True
        state.served_this_turn = True
        if move.course not in state.first_server:
            state.first_server[move.course] = player.pid
            if player.hand:
                state.pending_whim = move.course
        finished = all(player.courses[c].served for c in COURSES)
        if finished and state.phase == "playing":
            state.phase = "final_turns"
            count = len(state.players)
            state.final_queue = [(player.pid + k) % count for k in range(1, count)]
    elif move.kind == "place_whim":
        inst = _take_from_hand(player, move.inst_id)
        card = state.card(inst)
        scope = WHIM_CATEGORY if card.type == "generalist" else WHIM_SPECIFIC
        state.whims[move.course] = Whim(
            course=move.course, placed_by=player.pid, inst=inst, scope=scope
        )
        state.pending_whim = None
    elif move.kind == "end_turn":
        state.action_taken = False
        state.served_this_turn = False
        state.turn_count += 1
        if state.phase == "final_turns":
            if state.final_queue:
                state.current = state.final_queue.pop(0)
            else:
                state.phase = "done"
        else:
            state.current = (state.current + 1) % len(state.players)
    else:  # pragma: no cover - guarded by legality check
        raise ValueError(f"unknown move kind: {move.kind}")
