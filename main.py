"""cooKING — entry point (M0 placeholder).

The real game loop (pygame-ce) arrives in M1/M2. For now this confirms the
engine can load the deck and that the project is wired up.
"""
from __future__ import annotations

from game.cards import load_cards


def main() -> None:
    cards = load_cards()
    total = sum(c.copies for c in cards)
    print(f"cooKING: loaded {len(cards)} card definitions -> {total} physical cards.")
    print("Run `uv run pytest` to verify the deck. Full game lands in M1+.")


if __name__ == "__main__":
    main()
