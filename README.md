# cooKING

A cooking-themed card game for 2–8 players. Compose a three-course meal
(appetizer, main, dessert) for the Hermit King, who invites food influencers to
his remote island via mystery letters.

> **Status: M0** — project bootstrap + content. Engine implementation starts in
> M1. See `docs/plan.md` for the full rules spec, `docs/milestones.md` for the
> roadmap, and `docs/agents.md` for how OpenCode agents should work here.

## Stack

- Python 3.12+ (uv currently resolves to 3.11.15 — see note below)
- [pygame-ce](https://github.com/pygame-community/pygame-ce)
- pytest
- All numbers and colors live in `data/config.json`

> Note: `uv init` pinned CPython 3.11.15 in this environment. The plan targets
> 3.12+. To bump: `uv python pin 3.12` (or newer) once available in uv's cache.

## Setup

```bash
uv sync            # create the venv and install dependencies
```

## Run

```bash
uv run pytest            # verify the 400-card deck (tests/test_deck.py)
uv run python main.py    # prints deck stats (placeholder entry point)
```

## Project layout

```
game/      pure rules engine (no pygame, no I/O)
ui/        pygame-ce scenes + tween helpers
data/      cards.json, config.json, (letters.json in M4)
docs/      plan.md, milestones.md, agents.md
tests/     pytest suites
sim.py     headless balance harness (M1+)
```

## Project skills

Two project skills are registered under `.opencode/skills/`:
`cooking-game-dev` (implementation workflow) and `cooking-game-rules`
(authoritative rules reference). They load automatically.
