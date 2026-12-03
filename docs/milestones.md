# cooKING — Milestones (v2.0, web / PixiJS)

v2.0 is a **full redesign** of the rules (draft-and-build) and a **stack change**
to TypeScript + PixiJS + Vite. The Python engine/ui is archived under `legacy/`
(reference only; not maintained). The 400-card deck (`data/cards.json`) and the
engine-purity invariants carry over.

| # | Milestone | Status | Depends on |
|---|---|---|---|
| M0 | Project bootstrap + content | complete (archived in legacy/) | — |
| M1 | Rules engine (v1) | complete (archived in legacy/) | M0 |
| **M2** | **v2 spec + web scaffold + TS engine** | **complete** | content |
| M3 | PixiJS hotseat UI (placeholder art) | **built, pending human playtest** | M2 |
| M4 | Heuristic AI opponents | not started | M3 |
| M5 | Story prologue (King's letters) + juice | not started | M4 |
| M6 | Browser demo polish / future multiplayer | future | M5 |

## M2 — v2 spec + web scaffold + TS engine — COMPLETE

**Goal:** a clean, tested TypeScript rules engine implementing the v2 draft-and-build
loop, plus a buildable Vite + PixiJS project skeleton.

- [x] `docs/plan.md` rewritten to v2.0 (plain-language rules)
- [x] `data/config.json` v2 (rules + reused palette)
- [x] Archive Python to `legacy/`
- [x] `package.json` + `tsconfig.json` + `vite.config.ts` + `index.html`
- [x] `src/engine.ts` — cards, seeded RNG, state, `view()`, moves (draft/build),
      scoring; pure (no Pixi)
- [x] `tests/engine.test.ts` (vitest) — deck totals, draft legality, build
      legality, scoring, per-player privacy, 100-game random-bot sim
- [x] `npm run build` succeeds (typechecks + bundles); `npm test` → 17/17 green

**Done when:** met — `npm run build` green, unit tests pass, 100-game sim runs
clean and every card stays accounted for.

## M3 — PixiJS hotseat UI — BUILT (placeholder art)

**Goal:** the v2 game on screen, pass-the-device, color-coded cards from the
palette, uniform face-down backs, verdict screen.

- [x] `src/main.ts` — start scene (2–8 players), settings display, hand +
      draft interaction, build flow (select 3+, choose course, place secret),
      pass-device privacy gate, verdict with secret reveals
- [x] `src/theme.ts` — all game colors loaded from `data/config.json`
- [x] uniform face-down backs (secret stays hidden until scoring)
- [x] UI renders ONLY `view(state, current)`; pass-device screen is the privacy
      boundary so no seat sees another hand

**Done when:** a human plays a full 4-round game to verdict and confirms no
crash and no hidden-info leak. (Build + dev-server smoke test pass; needs a real
playtest in a browser.)

## M4 — AI & story

Heuristic bots (public-info only) + the Hermit King's 3 letters as a tutorial
overlay. Then juice (tweens, art, sound).
