"""Game state for cooKING: setup, per-player views (privacy), serialization.

Purity rules (docs/plan.md §7.3): no pygame, no network, no implicit file
access; all randomness flows through the seeded RNG stored on the state.
The renderer never touches raw state — it uses view(state, player_id), so
hotseat privacy and future anti-cheat multiplayer fall out of one design.
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field

from .cards import Card, CardInstance
from .rules import Rules

COURSES = ("appetizer", "main", "dessert")
WHIM_SPECIFIC = "specific"
WHIM_CATEGORY = "category"


@dataclass
class CourseCard:
    inst: CardInstance
    face_up: bool = True


@dataclass
class Course:
    cards: list[CourseCard] = field(default_factory=list)
    served: bool = False


@dataclass
class PlayerState:
    pid: int
    name: str
    hand: list[CardInstance] = field(default_factory=list)
    courses: dict[str, Course] = field(
        default_factory=lambda: {course: Course() for course in COURSES}
    )
    sweeps: int = 0


@dataclass
class Whim:
    course: str
    placed_by: int
    inst: CardInstance  # the banned card — secret until scoring
    scope: str  # WHIM_SPECIFIC | WHIM_CATEGORY (public: the Shadow Token)


@dataclass
class GameState:
    players: list[PlayerState]
    catalog: dict[str, Card]
    rules: Rules
    seed: int = 0
    rng: random.Random = field(default_factory=random.Random)
    deck: list[CardInstance] = field(default_factory=list)  # top of deck = deck[-1]
    row: list[CardInstance] = field(default_factory=list)
    featured: dict[str, list[CardInstance]] = field(
        default_factory=lambda: {course: [] for course in COURSES}
    )
    whims: dict[str, Whim | None] = field(
        default_factory=lambda: {course: None for course in COURSES}
    )
    first_server: dict[str, int] = field(default_factory=dict)
    current: int = 0
    turn_count: int = 0
    phase: str = "playing"  # playing | final_turns | done
    final_queue: list[int] = field(default_factory=list)
    action_taken: bool = False
    served_this_turn: bool = False
    pending_whim: str | None = None
    pending_refill: list[CardInstance] = field(default_factory=list)

    def card(self, inst: CardInstance) -> Card:
        return self.catalog[inst.card_id]

    @property
    def current_player(self) -> PlayerState:
        return self.players[self.current]


def expand_deck(catalog: list[Card]) -> list[CardInstance]:
    """Turn catalog entries into physical card instances."""
    deck: list[CardInstance] = []
    for card in catalog:
        for copy_index in range(card.copies):
            deck.append(CardInstance(f"{card.id}#{copy_index}", card.id))
    return deck


def new_game(
    player_names: list[str],
    catalog: list[Card],
    rules: Rules | None = None,
    seed: int = 0,
) -> GameState:
    """Deal a fresh game: shuffle, reveal featured individuals, deal hands."""
    if not 2 <= len(player_names) <= 8:
        raise ValueError("cooKING supports 2-8 players")
    rules = rules or Rules()
    rng = random.Random(seed)
    state = GameState(
        players=[
            PlayerState(pid=pid, name=name)
            for pid, name in enumerate(player_names)
        ],
        catalog={c.id: c for c in catalog},
        rules=rules,
        seed=seed,
        rng=rng,
    )
    state.deck = expand_deck(catalog)
    state.rng.shuffle(state.deck)
    # Featured cards: individuals only (docs/plan.md §3.1), drawn from the top.
    for course in COURSES:
        need = rules.featured_per_course
        index = len(state.deck) - 1
        while need > 0 and index >= 0:
            if state.card(state.deck[index]).type == "individual":
                state.featured[course].append(state.deck.pop(index))
                need -= 1
            index -= 1
        if need > 0:
            raise ValueError(f"not enough individual cards for featured: {course}")
    for player in state.players:
        for _ in range(rules.hand_size):
            player.hand.append(state.deck.pop())
    return state


def _card_public(card: Card) -> dict:
    return {
        "id": card.id,
        "name": card.name,
        "type": card.type,
        "categories": list(card.categories),
    }


def view(state: GameState, pid: int) -> dict:
    """What one player may see (docs/plan.md §7.3, invariant 2).

    Never exposed: other hands, the deck, face-down card identities (not even
    your own blind cooks), or the banned card under any Whim. Whim SCOPE is
    public (the v1.3 Shadow Token); the Whim card is not.
    """
    players = []
    for player in state.players:
        entry = {
            "pid": player.pid,
            "name": player.name,
            "hand_count": len(player.hand),
            "served": [c for c in COURSES if player.courses[c].served],
            "courses": {
                c: {
                    "served": player.courses[c].served,
                    "face_up": [
                        _card_public(state.card(cc.inst))
                        for cc in player.courses[c].cards
                        if cc.face_up
                    ],
                    "face_down_count": sum(
                        1 for cc in player.courses[c].cards if not cc.face_up
                    ),
                }
                for c in COURSES
            },
        }
        if player.pid == pid:
            entry["hand"] = [
                {**_card_public(state.card(i)), "inst_id": i.inst_id}
                for i in player.hand
            ]
        players.append(entry)
    v = {
        "you": pid,
        "phase": state.phase,
        "turn": state.turn_count,
        "current": state.current,
        "deck_count": len(state.deck),
        "row": [_card_public(state.card(i)) for i in state.row],
        "featured": {
            c: [_card_public(state.card(i)) for i in state.featured[c]]
            for c in COURSES
        },
        "whims": {
            c: (
                {
                    "placed_by": state.whims[c].placed_by,
                    "scope": state.whims[c].scope,
                }
                if state.whims[c]
                else None
            )
            for c in COURSES
        },
        "players": players,
    }
    if pid == state.current:
        if state.pending_refill:
            v["pending_refill"] = [
                {**_card_public(state.card(i)), "inst_id": i.inst_id}
                for i in state.pending_refill
            ]
        if state.pending_whim is not None:
            v["pending_whim"] = state.pending_whim
    return v


def to_dict(state: GameState) -> dict:
    """Serialize the full (arbiter) state to plain JSON data."""
    version, internal, gauss = state.rng.getstate()
    return {
        "seed": state.seed,
        "rng_state": [version, list(internal), gauss],
        "players": [
            {
                "pid": p.pid,
                "name": p.name,
                "hand": [i.inst_id for i in p.hand],
                "sweeps": p.sweeps,
                "courses": {
                    c: {
                        "served": p.courses[c].served,
                        "cards": [
                            {"inst_id": cc.inst.inst_id, "face_up": cc.face_up}
                            for cc in p.courses[c].cards
                        ],
                    }
                    for c in COURSES
                },
            }
            for p in state.players
        ],
        "deck": [i.inst_id for i in state.deck],
        "row": [i.inst_id for i in state.row],
        "featured": {c: [i.inst_id for i in state.featured[c]] for c in COURSES},
        "whims": {
            c: (
                {
                    "placed_by": state.whims[c].placed_by,
                    "inst_id": state.whims[c].inst.inst_id,
                    "scope": state.whims[c].scope,
                }
                if state.whims[c]
                else None
            )
            for c in COURSES
        },
        "first_server": dict(state.first_server),
        "current": state.current,
        "turn_count": state.turn_count,
        "phase": state.phase,
        "final_queue": list(state.final_queue),
        "action_taken": state.action_taken,
        "served_this_turn": state.served_this_turn,
        "pending_whim": state.pending_whim,
    }


def from_dict(data: dict, catalog: list[Card], rules: Rules | None = None) -> GameState:
    """Rebuild a serialized state; catalog and rules come from the caller."""
    rules = rules or Rules()
    insts: dict[str, CardInstance] = {}
    for card in catalog:
        for copy_index in range(card.copies):
            inst = CardInstance(f"{card.id}#{copy_index}", card.id)
            insts[inst.inst_id] = inst

    def inst(inst_id: str) -> CardInstance:
        return insts[inst_id]

    state = GameState(
        players=[
            PlayerState(pid=p["pid"], name=p["name"]) for p in data["players"]
        ],
        catalog={c.id: c for c in catalog},
        rules=rules,
        seed=data["seed"],
    )
    rng_version, rng_internal, rng_gauss = data["rng_state"]
    state.rng.setstate((rng_version, tuple(rng_internal), rng_gauss))
    for p_data, player in zip(data["players"], state.players):
        player.hand = [inst(i) for i in p_data["hand"]]
        player.sweeps = p_data["sweeps"]
        for c in COURSES:
            player.courses[c].served = p_data["courses"][c]["served"]
            player.courses[c].cards = [
                CourseCard(inst(cc["inst_id"]), face_up=cc["face_up"])
                for cc in p_data["courses"][c]["cards"]
            ]
    state.deck = [inst(i) for i in data["deck"]]
    state.row = [inst(i) for i in data["row"]]
    state.featured = {c: [inst(i) for i in data["featured"][c]] for c in COURSES}
    state.whims = {
        c: (
            Whim(
                course=c,
                placed_by=data["whims"][c]["placed_by"],
                inst=inst(data["whims"][c]["inst_id"]),
                scope=data["whims"][c]["scope"],
            )
            if data["whims"][c]
            else None
        )
        for c in COURSES
    }
    state.first_server = dict(data["first_server"])
    state.current = data["current"]
    state.turn_count = data["turn_count"]
    state.phase = data["phase"]
    state.final_queue = list(data["final_queue"])
    state.action_taken = data["action_taken"]
    state.served_this_turn = data["served_this_turn"]
    state.pending_whim = data["pending_whim"]
    return state
