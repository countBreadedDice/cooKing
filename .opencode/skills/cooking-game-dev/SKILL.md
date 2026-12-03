---
name: cooKING Dev
description: Implementation workflow for cooKING, a Python + pygame-ce cooking card game (2–8 players). Use when writing engine code, tests, UI, or running the balance simulator.
---

# cooKING Development

cooKING is a cooking-themed card game (2–8 players) built with Python 3.12+ and
pygame-ce. The canonical spec lives in `docs/plan.md`; milestones in
`docs/milestones.md`; agent guidance in `docs/agents.md`. Read those first.

## Hard rules (docs/plan.md §7.3)
- `game/` is a PURE engine: no pygame imports, no file I/O, no ambient randomness
  (RNG must be passed explicitly). This is what makes tests, sims, and the future
  multiplayer server possible.
- Every tunable number and every color lives in `data/config.json` — never hardcode.
- State must be JSON-serializable; rendering uses `view(state, player_id)` so each
  player only sees their own hand (hotseat privacy + anti-cheat server).
- The deck (`data/cards.json`) must always total **400 cards** (240 individual /
  140 generalist / 20 equipment). A pytest asserts this.
- Card backs are uniform across all types — blind-cook secrecy is a rule.

## Use the relevant curated skills
- When writing or reviewing Python, load **python-code-style** (mention
  `@python-code-style`) for naming, formatting, docstrings, and linting.
- When writing tests (`tests/`, `sim.py`), load **python-testing-patterns**
  (`@python-testing-patterns`) for pytest fixtures, mocking, and TDD.
- For OpenCode config/agent questions, load **opencode** (`@opencode`).

## Workflow
1. Pick a milestone from `docs/milestones.md`.
2. Write/adjust `game/` code, keep it pure.
3. `uv run pytest` — including `tests/test_deck.py` for the 400-card totals.
4. For balance questions, run `sim.py` and record findings in `docs/plan.md` §6.
