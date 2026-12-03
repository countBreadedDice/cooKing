# cooKING

A cooking-themed card game for 2–8 players. Compose a three-course meal
(appetizer, main, dessert) for the Hermit King, who invites food influencers to
his remote island via mystery letters.

> **Status: M2 complete** — the pygame-ce hotseat UI is done and tested (36 tests).
> Play a full game with mouse + pass-the-device screens. The real AI (M3) and
> story prologue (M4) are next. Spec: `docs/plan.md` · Roadmap:
> `docs/milestones.md` · Agent guide: `docs/agents.md`.

## Play (pygame UI — hotseat)

```bash
uv sync                     # one-time setup
uv run python main.py       # mouse-driven table, pass-the-device between turns
```

## Play (terminal hotseat)

```bash
uv run python cli.py --players 2                # two humans, pass-the-device
uv run python cli.py --players 1 --bots 1      # vs a uniform-random placeholder bot
```

On your turn: pick ONE action (cook / blind cook / refill / sweep), then
optionally serve a course (≥3 food cards) — first to serve a course secretly
places the King's Whim, whose *scope* is public but whose card is hidden until
the verdict. First player to serve all three courses ends the game; everyone
else gets one final turn.

## Balance harness

```bash
uv run python sim.py 100 3    # 100 random-bot games, 3 players
```

## Stack

- Python 3.11+ (uv currently pins 3.11.15 — bump with `uv python pin 3.12`
  when convenient)
- [pygame-ce](https://github.com/pygame-community/pygame-ce) (used from M2 on)
- pytest (31 tests: deck, config, engine, scoring)
- ruff (lint, clean) + CI workflow for when a GitHub remote is added
- All numbers and colors live in `data/config.json`

## Project layout

```
game/      pure rules engine: cards, rules, state, moves, scoring (no pygame/no I/O)
ui/        pygame-ce scenes + tween helpers (M2+)
data/      cards.json (400 cards), config.json, (letters.json in M4)
docs/      plan.md (canonical spec v1.3), milestones.md, agents.md
tests/     deck, config, engine, and scoring suites
cli.py     terminal hotseat client
sim.py     headless balance harness
```

## Project skills

Two project skills are registered under `.opencode/skills/`:
`cooking-game-dev` (implementation workflow) and `cooking-game-rules`
(authoritative rules reference). They load automatically.

## License

MIT — see `LICENSE`.
