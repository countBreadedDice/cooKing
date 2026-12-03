# cooKING

A cooking-themed card game for 2–8 players. Compose a three-course meal
(appetizer, main, dessert) for the Hermit King, who invites food influencers to
his remote island via mystery letters.

> **Status: M2 + M3 built** — a TypeScript + PixiJS hotseat game with the v2
> "draft-and-build" rules. 17 engine tests green; `npm run build` is clean.
> The real AI (M4) and story prologue (M5) are next.
> Spec: `docs/plan.md` · Roadmap: `docs/milestones.md`.

## How to play (hotseat, in the browser)

```bash
npm install        # one-time setup
npm run dev        # local dev server, opens the game
# or build a static bundle:
npm run build      # typechecks + bundles to dist/
npm test           # 17 engine tests (vitest)
```

**The loop (v2 — much simpler than before):**
1. Three **Settings** cards are drawn to set the meal's theme.
2. On your turn you **draft**: scrap 1 card from your hand, draw 2.
3. From round 2 on you may **build a dish**: pick 3+ cards from your hand,
   announce them for a course (appetizer / main / dessert), then slide **one
   card face-down** underneath as a secret component.
4. If the secret turns out to **match your dish** at scoring, you lose 5 points —
   so pick a secret you're sure does *not* belong.
5. After 4 rounds the King scores everything (card points, Settings bonuses,
   feast bonus, minus leftover-hand penalty). Highest total wins.

Pass the device between turns — each player only ever sees their own hand.

## Stack

- TypeScript + [PixiJS v8](https://pixijs.com/) + [Vite](https://vitejs.dev/)
- **Pure engine** in `src/engine.ts` — no Pixi, no I/O, seeded RNG, JSON state,
  per-player `view()` for hotseat privacy and future multiplayer.
- All numbers *and* colors live in `data/config.json`.
- The 400-card deck (`data/cards.json`) and the engine-purity invariants carry
  over from the original design.

## Project layout

```
src/engine.ts   pure rules engine: cards, seeded RNG, state, view(), moves, scoring
src/theme.ts    loads the color palette from data/config.json
src/main.ts     PixiJS hotseat UI (start → draft → build → verdict)
data/           cards.json (400 cards), config.json (rules + palette)
docs/           plan.md (canonical spec v2.0), milestones.md, agents.md
tests/          engine.test.ts (vitest: deck, draft, build, scoring, privacy, sim)
legacy/         Python v1 implementation (archived, reference only)
```

## Assets & credits

- **Typeface:** [Black Chancery](https://www.1001fonts.com/blackchancery-font.html)
  (free for commercial use, based on a public-domain bitmap font), self-hosted in
  `public/fonts/BlackChancery.ttf` and applied via `@font-face` in `index.html`.
- Card category icons are emoji (no assets required); the mapping lives in
  `CATEGORY_ICON` in `src/theme.ts` for easy swapping to real art.

## License

MIT — see `LICENSE`.
