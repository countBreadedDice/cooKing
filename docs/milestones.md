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
| M3 | PixiJS hotseat UI (placeholder art) | **built + browser playtested** | M2 |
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
- [x] `npm run build` succeeds (typechecks + bundles); `npm test` → 18/18 green

**Done when:** met — `npm run build` green, unit tests pass, 100-game sim runs
clean and every card stays accounted for.

## M3 — PixiJS hotseat UI — BUILT + PLAYTESTED

**Goal:** the v2 game on screen, pass-the-device, color-coded cards from the
palette, uniform face-down backs, verdict screen, and the v2.1 visual refresh
(ceramic plates, Post-it theme chips, dark culinary-neon theme).

- [x] `src/main.ts` — start scene (2–8 players), theme-chip pool display, hand +
      draft interaction, build flow (select 3+, choose course, place secret),
      pass-device privacy gate, verdict with secret reveals
- [x] `src/theme.ts` — all game colors loaded from `data/config.json`
- [x] uniform face-down backs (secret stays hidden until scoring)
- [x] UI renders ONLY `view(state, current)`; pass-device screen is the privacy
      boundary so no seat sees another hand
- [x] v2.1 visuals: ceramic dinner plates (cached textures), theme chips shown as
      Post-it / order-ticket sticky notes under each plate, warm near-black
      culinary-neon backdrop with amber spotlight + bokeh glows
- [x] performance: WebGL backend pinned + DPR capped at 1.5 + backdrop/plate
      bases cached to textures so animation frames stay cheap in Chrome

**Done when:** a human plays a full 10-round game to verdict and confirms no
crash, no hidden-info leak, and smooth performance. **Met** — owner playtested in
Chrome; build + dev-server smoke pass, `npm test` 18/18, `uv run pytest` 36/36.

## M4 — AI & story

Heuristic bots (public-info only) + the Hermit King's 3 letters as a tutorial
overlay. Then juice (tweens, art, sound).
