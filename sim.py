"""Headless balance harness — M1 edition: random-bot fuzz + baseline metrics.

Usage (from the repo root):
    uv run python sim.py [games=100] [players=3]

M1 scope: uniform-random bots prove the engine runs clean and gather baseline
numbers (game length, action mix, whims, featured hits, whim damage).
The real AI + tuning loops land in M3 (docs/milestones.md).
"""
from __future__ import annotations

import json
import random
import sys
from collections import Counter
from pathlib import Path

from game.cards import Card, load_cards
from game.moves import apply, legal_moves
from game.rules import Rules
from game.scoring import score_game
from game.state import new_game


def load_rules() -> Rules:
    config = json.loads(Path("data/config.json").read_text(encoding="utf-8"))
    return Rules.from_config(config["tunables"])


def run_game(seed: int, player_count: int, catalog: list[Card], rules: Rules) -> dict:
    rng = random.Random(seed)
    names = [f"P{i + 1}" for i in range(player_count)]
    state = new_game(names, catalog, rules, seed=seed)
    actions: Counter = Counter()
    moves_made = 0
    while state.phase != "done":
        move = rng.choice(legal_moves(state))
        state = apply(state, move)
        if move.kind in ("cook", "blind_cook", "refill", "sweep", "serve",
                        "place_whim"):
            actions[move.kind] += 1
        moves_made += 1
    scores = score_game(state)
    whim_damage = sum(
        course.whim_total for s in scores for course in s.courses.values()
    )
    featured_hits = sum(
        1
        for s in scores
        for course in s.courses.values()
        for line in course.lines
        if "featured_exact" in line.tags
    )
    return {
        "seed": seed,
        "moves": moves_made,
        "actions": actions,
        "whims_placed": sum(1 for w in state.whims.values() if w),
        "whim_damage": whim_damage,
        "featured_hits": featured_hits,
        "totals": [s.total for s in scores],
    }


def main() -> None:
    games = int(sys.argv[1]) if len(sys.argv) > 1 else 100
    player_count = int(sys.argv[2]) if len(sys.argv) > 2 else 3
    catalog = load_cards()
    rules = load_rules()
    results = [run_game(seed, player_count, catalog, rules) for seed in range(games)]

    def average(key: str) -> float:
        return sum(r[key] for r in results) / len(results)

    action_totals: Counter = Counter()
    for result in results:
        action_totals.update(result["actions"])
    all_totals = [t for r in results for t in r["totals"]]

    print(f"cooKING sim — {games} random-bot games, {player_count} players")
    print(f"avg moves per game:     {average('moves'):.1f}")
    print(f"avg whims placed:      {average('whims_placed'):.1f}")
    print(f"avg whim damage (sum): {average('whim_damage'):.1f}")
    print(f"avg featured +5 hits:  {average('featured_hits'):.1f}")
    print(f"avg score:             {sum(all_totals) / len(all_totals):.1f}")
    print("action mix:")
    for kind in ("cook", "blind_cook", "refill", "sweep", "serve", "place_whim"):
        print(f"  {kind:12s} {action_totals[kind]:6d}")


if __name__ == "__main__":
    main()
