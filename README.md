# cooKING

A cooking-themed card game for **2–8 players**. Compose a three-course meal
(appetizer, main, dessert) for the Hermit King, who invites food influencers to his
remote island via mystery letters. Draft cards, build dishes, hide a secret
ingredient, and outscore the table before the King samples the feast.

> **Status: v2.0 — playable in the browser.** TypeScript + PixiJS hotseat with
> optional CPU chefs (heuristic AI, 5 personalities). Engine and UI are fully tested:
> `npm test` → 27 engine tests, `uv run pytest` → 36 simulator tests.
> Spec: `docs/plan.md` · Roadmap: `docs/milestones.md`.

## Features

- **Hotseat or vs-CPU** — set any seat to a human ("You") or a CPU chef.
- **5 CPU personalities** — Balanced, Aggressive (big dishes), Conservative (small
  dishes, keeps a healthy hand), Greedy (chases exact chip matches), and Random.
  New CPU seats default to Random; tap a seat's **Style** button on the menu to change it.
- **Dynamic end** — the moment the first player finishes all three courses, everyone
  gets exactly **one more round**, then the King scores the feast.
- **Tutorial** — a "How to play" walkthrough on the start menu.
- **Card animations** — scraps fly to the discard pile and draws fly into your hand;
  served dishes fly up to the plate.
- **Discard confirmation** — tap a hand card, then confirm the (irreversible) scrap.
- **Rename players** — name each seat; humans default to `Player N`, CPUs to `CPU N`.
- **Pure, seeded engine** — same seed ⇒ same game (theme chips, deck, CPU play).

## How to play

1. **Theme chips.** On setup, one theme chip is drawn for each of the 3 courses from a
   30-chip pool, hinting at what each dish should contain.
2. **Draft (every turn).** Scrap one card from your hand and draw two.
3. **Build (from round 2).** Assemble a dish of 3+ cards for a course, then slide one
   card **face-down** underneath as a secret component.
4. **Secrecy.** If your secret turns out to **match your own dish** at scoring, you lose
   5 points — so pick a secret you're sure does *not* belong.
5. **End.** The game ends one full round after the first player completes all three
   courses. Highest score wins (card points, theme-chip bonuses, feast bonus, minus a
   leftover-hand penalty).

Pass the device between turns — each player only ever sees their own hand.

## Quick start

```bash
npm install        # one-time setup (Node 18+)
npm run dev        # local dev server — opens the game
npm run build      # typechecks + bundles to dist/
npm run preview    # serve the built bundle
npm test           # 27 engine tests (vitest)
```

### Archived v1 (legacy/ — reference only)

The original Python implementation and its **36 balance-simulator tests** live under
`legacy/` (per `pytest.ini`, `testpaths = legacy/tests`). They are kept as a reference
and are excluded from GitHub's language stats — they are **not** part of the shipping
TypeScript game. If you want to run them anyway:

```bash
uv run pytest            # 36 archived v1 tests
uv run ruff check .      # Python lint (legacy + sim)
```

### Player setup (start menu)

- Choose the number of chefs (2–8).
- Tap a seat to make it a **CPU** chef (otherwise it's you). For CPU seats, tap
  **Style** to pick a personality.
- Tap a name to **rename** that seat.
- Hit **Start cooking**.

## Stack

- **TypeScript** + [PixiJS v8](https://pixijs.com/) + [Vite](https://vitejs.dev/)
- **Pure engine** in `src/engine.ts` — no Pixi, no I/O, seeded RNG, JSON-serialisable
  state, and a per-player `view()` that only exposes what that seat may see (hotseat
  privacy + future multiplayer). This is what makes the tests, the balance simulator,
  and a future server possible.
- All **numbers and colors** live in `data/config.json`. The **400-card deck**
  (`data/cards.json`) is fixed and asserted by the tests.

## Project layout

```
src/engine.ts   pure rules engine: cards, seeded RNG, state, view(), moves, scoring
src/theme.ts    loads the color palette from data/config.json
src/main.ts     PixiJS hotseat UI (start → draft → build → verdict, CPU turns, FX)
data/           cards.json (400 cards), config.json (rules + palette)
docs/           plan.md (canonical spec v2.0), milestones.md, agents.md
tests/          engine.test.ts (vitest)
legacy/         Python v1 implementation + balance simulator (archived, reference only)
public/         self-hosted fonts
```

## Architecture notes

- **Engine purity is enforced by convention:** `src/engine.ts` must not import PixiJS,
  perform I/O, or use ambient randomness. All uncertainty flows through the seeded RNG.
- **State is authoritative; the UI re-renders.** Every state change calls `render()` so
  the board never shows stale data.
- **Hidden info is preserved:** card backs are uniform across all types, and a CPU's
  hand is shown as face-down backs while its seat is on screen.

## Assets & credits

- **Typeface:** [Black Chancery](https://www.1001fonts.com/blackchancery-font.html)
  (free for commercial use), self-hosted in `public/fonts/BlackChancery.ttf` and
  applied via `@font-face` in `index.html`.
- Card category icons are emoji (no assets required); the mapping lives in
  `CATEGORY_ICON` in `src/theme.ts` for easy swapping to real art.

## License

MIT — see `LICENSE`.
