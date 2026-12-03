"""Terminal hotseat client for cooKING — the M1 playtest harness.

Run from the repo root:
    uv run python cli.py [--players N] [--bots N] [--seed S]

Bots are uniform-random placeholders; the real AI arrives in M3.
"""
from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

from game.cards import load_cards
from game.moves import Move, apply, legal_moves
from game.rules import Rules
from game.scoring import score_game
from game.state import COURSES, new_game, view

SCOPE_LABELS = {
    "specific": "ONE specific ingredient",
    "category": "an ENTIRE category",
}


def load_rules() -> Rules:
    config = json.loads(Path("data/config.json").read_text(encoding="utf-8"))
    return Rules.from_config(config["tunables"])


def hand_map(v: dict) -> dict[str, dict]:
    you = v["players"][v["you"]]
    return {card["inst_id"]: card for card in you["hand"]}


def describe(move: Move, v: dict) -> str:
    hand = hand_map(v)
    if move.kind == "cook":
        return f"Cook {hand[move.inst_id]['name']} -> {move.course}"
    if move.kind == "blind_cook":
        return f"Blind cook (face-down, even to you) -> {move.course}"
    if move.kind == "refill":
        return "Refill: draw 2, keep 1, discard 1 to the row"
    if move.kind == "refill_keep":
        keep = next(c for c in v["pending_refill"] if c["inst_id"] == move.inst_id)
        return f"Keep {keep['name']} (the other goes to the row)"
    if move.kind == "sweep":
        return f"Sweep the row ({len(v['row'])} cards — take them ALL)"
    if move.kind == "serve":
        already = any(move.course in p["served"] for p in v["players"])
        extra = "" if already else " — FIRST! You place the King's Whim"
        return f"SERVE the {move.course}{extra} (locks it)"
    if move.kind == "place_whim":
        card = hand[move.inst_id]
        scope = SCOPE_LABELS["category" if card["type"] == "generalist" else "specific"]
        return f"Whim: ban {card['name']} ({scope})"
    return "End turn"


def show(v: dict) -> None:
    print(f"\n=== turn {v['turn']} | deck {v['deck_count']} | {v['phase']} ===")
    print(f"Row: {', '.join(c['name'] for c in v['row']) or '(empty)'}")
    for course in COURSES:
        feats = ", ".join(c["name"] for c in v["featured"][course])
        whim = v["whims"][course]
        extra = f" | Whim: {SCOPE_LABELS[whim['scope']]}" if whim else ""
        print(f"Featured {course}: {feats or '-'}{extra}")
    you = v["players"][v["you"]]
    for p in v["players"]:
        if p["pid"] == v["you"]:
            continue
        served = "+".join(p["served"]) or "-"
        print(f"{p['name']}: {p['hand_count']} cards | served: {served}")
    print(f"Your hand ({len(you['hand'])}):")
    for card in you["hand"]:
        cats = "/".join(card["categories"]) or "equipment"
        print(f"  - {card['name']} [{card['type']}: {cats}]")
    for course in COURSES:
        info = you["courses"][course]
        face_up = ", ".join(c["name"] for c in info["face_up"]) or "-"
        blind = f" + {info['face_down_count']} blind" if info["face_down_count"] else ""
        lock = " (SERVED)" if info["served"] else ""
        print(f"Your {course}{lock}: {face_up}{blind}")


def show_verdict(state) -> None:
    print("\n=== THE KING'S VERDICT ===")
    for course in COURSES:
        whim = state.whims[course]
        if whim:
            card = state.card(whim.inst)
            print(f"Whim on {course}: {card.name} "
                  f"(placed by {state.players[whim.placed_by].name})")
    scores = score_game(state)
    best = max(s.total for s in scores)
    for s in scores:
        print(f"\n{s.name}: {s.total} points")
        for course in COURSES:
            cs = s.courses[course]
            parts = [f"{line.name}:{line.points}" for line in cs.lines]
            if cs.whim_total:
                parts.append(f"whim:{cs.whim_total}")
            status = "served" if cs.served else "UNSERVED"
            detail = " | ".join(parts) if parts else "-"
            print(f"  {course} ({status}): {cs.subtotal}  [{detail}]")
        if s.hand_penalty:
            print(f"  hand penalty: {s.hand_penalty}")
    winners = [s.name for s in scores if s.total == best]
    print(f"\nThe King favors: {', '.join(winners)}")


def main() -> None:
    parser = argparse.ArgumentParser(description="cooKING — terminal hotseat")
    parser.add_argument("--players", type=int, default=2)
    parser.add_argument("--bots", type=int, default=0)
    parser.add_argument("--seed", type=int, default=None)
    args = parser.parse_args()
    total = args.players + args.bots
    if not 2 <= total <= 8:
        raise SystemExit("total seats (players + bots) must be 2-8")

    names = [f"Player {i + 1}" for i in range(args.players)]
    names += [f"Bot {i + 1}" for i in range(args.bots)]
    seed = args.seed if args.seed is not None else random.randint(0, 10**9)
    state = new_game(names, load_cards(), load_rules(), seed=seed)

    bot_rng = random.Random(1337)
    while state.phase != "done":
        pid = state.current
        player = state.players[pid]
        if player.name.startswith("Bot"):
            state = apply(state, bot_rng.choice(legal_moves(state)))
            continue
        input(f"\n>>> Pass the device to {player.name}, then press Enter.")
        while state.phase != "done" and state.current == pid:
            v = view(state, pid)
            show(v)
            moves = legal_moves(state)
            print("\nMoves:")
            for index, move in enumerate(moves):
                print(f"  {index + 1}. {describe(move, v)}")
            choice = input("Pick a move number: ").strip()
            if choice.isdigit() and 1 <= int(choice) <= len(moves):
                state = apply(state, moves[int(choice) - 1])
            else:
                print("Invalid choice.")
    show_verdict(state)


if __name__ == "__main__":
    main()
