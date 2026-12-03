"""Shared test helpers: a synthetic catalog and direct state construction."""
from __future__ import annotations

from game.cards import Card, CardInstance
from game.rules import Rules
from game.state import CourseCard, GameState, PlayerState

SYNTH_CATALOG: list[Card] = [
    Card("salmon", "individual", "Salmon", ("seafood",), 4),
    Card("beef", "individual", "Beef", ("meat",), 4),
    Card("butter", "individual", "Butter", ("dairy",), 4),
    Card("mushroom", "individual", "Mushroom", ("vegetable",), 4),
    Card("pear", "individual", "Pear", ("fruit",), 4),
    Card("tomato", "individual", "Tomato", ("vegetable", "fruit"), 2),
    Card("ocean_bounty", "generalist", "Ocean Bounty", ("seafood",), 4),
    Card("fresh_meat", "generalist", "Fresh Meat", ("meat",), 4),
    Card("oven", "equipment", "Oven", (), 4),
    Card("grill", "equipment", "Grill", (), 2),
]


def inst(card_id: str, copy_index: int = 0) -> CardInstance:
    return CardInstance(f"{card_id}#{copy_index}", card_id)


def build_state(
    hands: dict[int, list[tuple[str, int]]] | None = None,
    rules: Rules | None = None,
    current: int = 0,
    action_taken: bool = False,
    served_this_turn: bool = False,
    phase: str = "playing",
) -> GameState:
    """A directly-constructed 2-player Alice/Bob state (no randomness)."""
    hands = hands or {}
    state = GameState(
        players=[PlayerState(pid=0, name="Alice"), PlayerState(pid=1, name="Bob")],
        catalog={c.id: c for c in SYNTH_CATALOG},
        rules=rules or Rules(),
    )
    for pid, hand in hands.items():
        state.players[pid].hand = [inst(card_id, n) for card_id, n in hand]
    state.deck = [inst("pear", 3), inst("mushroom", 3)]
    state.current = current
    state.action_taken = action_taken
    state.served_this_turn = served_this_turn
    state.phase = phase
    return state


def put_in_course(
    state: GameState,
    pid: int,
    course: str,
    cards: list[tuple[str, int, bool]],
    served: bool = False,
) -> None:
    """Place cards into a player's course. Each item: (card_id, copy, face_up)."""
    target = state.players[pid].courses[course]
    target.cards = [
        CourseCard(inst(card_id, copy_index), face_up=face_up)
        for card_id, copy_index, face_up in cards
    ]
    target.served = served
