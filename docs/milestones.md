# cooKING — Milestones

Working plan for building cooKING milestone by milestone. Update the status
column as work progresses; detail lives under each heading.

| # | Milestone | Status | Depends on |
|---|---|---|---|
| M0 | Project bootstrap + content | **complete** (incl. M0.1 quality baseline) | — |
| M1 | Pure rules engine + tests | **complete** (34 tests green) | M0 |
| M2 | Hotseat UI (placeholder art) | **complete** (36 tests green) | M1 |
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

## M1 — Pure rules engine + tests — COMPLETE

**Goal:** the complete game is playable through a command line, zero graphics.

- [x] `game/cards.py` — Card, CardInstance, catalog loading, deck expansion
- [x] `game/rules.py` — Rules built from config.json tunables (knobs are data)
- [x] `game/state.py` — setup (seeded RNG), JSON round-trip, per-player views
      (privacy: other hands, the deck, blind identities, and Whim cards never
      leak — counts, scopes, and face-up cards always do)
- [x] `game/moves.py` — 4 actions + serve + Whim placement with Shadow Token
      scope, full legality (serve minimum counts blind food, equipment cap,
      deck-empty rules, forced pass)
- [x] `game/scoring.py` — full plan §3.6: no bonus stacking, one equipment
      bonus per course, retroactive Whims, per-course cap knob, unserved rule
- [x] `cli.py` — terminal hotseat (pass-device) with uniform-random bots
- [x] `sim.py` — random-bot harness + baseline metrics
- [x] Spec amended to v1.3 (Shadow Token, blind-equipment edge, forced-pass
      rule, worked-example fix) — docs/plan.md and the project skill updated

**Done when:** met — 34 tests green; `cli.py` hotseat playable; harness clean
over random games. First sim data (10 games, 3 players): ~91 moves/game, whim
damage ≈ −9.5/game, featured +5 hits ≈ 0.4/game — confirming the "jackpot"
prediction; the `deck_mode: scaled` knob is ready if playtests want more +5s.

## M2 — Hotseat UI, placeholder art — COMPLETE

**Goal:** full game on one screen with placeholder art.

- [x] `ui/theme.py` — every game color loaded from `data/config.json`
- [x] `ui/render.py` — color-coded cards (type frame, category chip), UNIFORM
      face-down backs (blind-cook secrecy preserved in the art)
- [x] `ui/app.py` — Scene loop: Start → Pass → Table → Verdict; pygame-ce main
- [x] Table scene renders ONLY `view(state, current)` — pass-device screens are
      the privacy boundary, so no seat ever sees another's hand/deck/blind/Whim
- [x] Full flow: cook / blind cook / refill (2-phase keep) / sweep / serve /
      Whim placement (Shadow Token scope shown) / end turn / race endgame
- [x] `tests/test_ui.py` — headless full-game playthrough (dummy video driver) +
      per-player privacy assertion; `conftest.py` forces SDL_VIDEODRIVER=dummy
- [x] `main.py` launches the UI; `cli.py` remains the terminal client

**Done when:** met — headless test plays a full game to verdict with no crash
and asserts a non-current player's view leaks no hand/Whim/deck info. A human
plays it with `uv run python main.py`.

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
