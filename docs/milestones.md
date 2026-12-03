# cooKING — Milestones

Working plan for building cooKING milestone by milestone. Update the status
column as work progresses; detail lives under each heading.

| # | Milestone | Status | Depends on |
|---|---|---|---|
| M0 | Project bootstrap + content | **complete** (incl. M0.1 quality baseline) | — |
| M1 | Pure rules engine + tests | not started | M0 |
| M2 | Hotseat UI (placeholder art) | not started | M1 |
| M3 | Heuristic AI | not started | M1 |
| M4 | Story prologue (vertical slice) | not started | M2, M3 |
| M5 | Juice: tween, art, sound, menu | not started | M4 |
| M6 | Browser demo / multiplayer server | future | M5 |

## M0 — Project bootstrap + content

**Goal:** the repo exists, tooling works, all game content is authored.

- [x] `docs/plan.md` — canonical rules spec v1.2
- [x] `docs/agents.md` — OpenCode agent guidance
- [x] `docs/milestones.md` — this file
- [x] `data/cards.json` — full 400-card deck (172 unique entries)
- [x] `data/config.json` — tunables + color palette
- [x] `git init` + first commit
- [x] `uv init` → `pyproject.toml` + `uv add pygame-ce pytest`
- [x] Engine skeleton folders (`game/`, `ui/`, `tests/`, `sim.py`, `main.py`)
- [x] `README.md` (pitch + how to run)
- [x] `tests/test_deck.py` — asserts 400 cards, 240/140/20 split, 120/32/20
      unique, valid categories, uniform schema

M0.1 — quality baseline (added during the post-M0 review):
- [x] `LICENSE` (MIT)
- [x] ruff lint config + dev dependency
- [x] CI workflow (`.github/workflows/ci.yml`: uv sync → ruff → pytest)
- [x] `tests/test_config.py` — validates tunables + palette
- [x] Balance knobs as real config fields: `points.whim_cap_per_course`,
      `points.sweep_bonus` (both default off)

**Done when:** `uv run pytest` passes on a repo committed to git.

## M1 — Pure rules engine + tests

**Goal:** the complete game is playable through a command line, zero graphics.

Tasks: `game/cards.py` (load deck, categories), `game/state.py` (setup,
JSON-serializable state, per-player views, seeded RNG), `game/moves.py` (4
actions + serve + Whim placement, full legality checks), `game/scoring.py`
(all bonuses, Whims retroactive + category-wide, unserved-course rule).

Tests: scoring unit cases (each bonus type, worked example from plan §3.6),
legality (serve minimum, equipment caps, empty-row sweep, deck-empty actions),
endgame race + final turn, determinism (same seed → same game), deck totals.

**Done when:** two humans can play a full game via CLI and a 100-game random
bot harness runs clean (no illegal states, scores always computable).

## M2 — Hotseat UI, placeholder art

**Goal:** full game on one screen with ugly rectangles.

Tasks: pygame-ce main loop, table scene (3 course zones + featured rows +
central row), hand scene, pass-device privacy screens (view per player — the
core invariant), serve/Whim flows, basic scoring screen.

**Done when:** 2 humans play a full game to the verdict with no crash and no
hidden-info leaks between seats.

## M3 — Heuristic AI

**Goal:** competitive bots using public info only.

Tasks: `game/ai.py` — move valuation (individuals as jackpots, generalists as
safe filler, equipment as tempo, hand economy, race pressure), Whim heuristic
(counts publicly played categories per course type), fair-play guard (uses
`view(state, bot_id)` only).

**Done when:** solo game vs 1–3 AI feels competitive; first `sim.py` balance
pass logged into `docs/plan.md` §6.

## M4 — Story prologue (vertical slice)

**Goal:** the complete intended experience, placeholder art.

Tasks: title scene, 3 King's letters (typewriter reveal, wax seal; each letter
teaches one action set), guided hints toggle, verdict scene with theatrical
Whim reveals ("The King recoils in horror! −5"), color palette applied from
config (type frames, category chips, uniform backs).

**Done when:** a new player learns the game from the letters alone and plays
a full story prologue vs 1 AI.

## M5 — Juice

**Goal:** feels like a product demo.

Tasks: `ui/tween.py` (easings, sequences, parallel, on-complete) applied to
card plays/sweeps/serves, card art (illustrated ingredients), sound (chops,
sizzles, royal fanfare), menu/settings, game setup screen (players, AI seats).

**Done when:** a demo video of one round looks shareable.

## M6 — Browser demo / multiplayer server (future)

Two separate tracks, both pre-planned by the architecture:

- **pygbag browser demo** — same pygame code as a WASM page (demo-quality,
  no networking).
- **Multiplayer server** — FastAPI + websockets, authoritative: clients send
  Move JSON, server broadcasts per-player views. The engine's purity and
  view-split (M1 invariants) exist precisely to make this cheap.

Trigger: only after M5, when the owner is ready to commit to the online scope.
