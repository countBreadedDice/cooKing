# cooKING

- Spec: `docs/plan.md` is canonical (v2.0). Respect its Decision Log (docs/plan.md §8).
- Run `npm test` (vitest) after changing `src/engine.ts` — deck must stay 400 cards.
- `src/engine.ts` must not import PixiJS, perform I/O, or use ambient randomness; the engine stays pure (seeded RNG). This is what makes tests, sims, and a future multiplayer server possible.
- Numbers and colors live in `data/config.json` — balancing and theming are data edits.
- The deck must always total 400 cards (240 individual / 140 generalist / 20 equipment); `tests/engine.test.ts` asserts this from `data/cards.json`.
- Card backs are uniform across all types — a face-down secret's identity must stay hidden until scoring.
- UI entry point: `npm run dev` (PixiJS hotseat). Build: `npm run build`.
- Milestones: `docs/milestones.md`. Design changes go through Plan mode first.
