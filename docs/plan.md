# cooKING — Game Plan & Rules Spec v2.0 (web / PixiJS)

> **v2.0 is a full redesign.** The v1.x "cook / blind-cook / refill / sweep /
> Whim" model was too opaque, so we replaced it with a simpler **draft-and-build**
> loop. The 400-card deck and the engine's purity (no renderer imports, seeded
> RNG, JSON state, per-player views) carry over. Stack is now **TypeScript +
> PixiJS + Vite** (see `docs/milestones.md`).
>
> **v2.1 (chip theme):** the 3 Settings cards were replaced by a separate pool of
> **theme chips** (see §2, §5, §8). Mechanics below reflect that.

## 1. The one-paragraph version

You and 1–7 friends are chefs cooking for the Hermit King. Set apart from the
deck is a pool of **30 theme chips** — each names one exact ingredient and that
ingredient's category. At the start, **3 chips are drawn from the pool as the
meal's main themes — one per course** (appetizer / main / dessert); each is
shown **under its plate**. When you start building a course, the plate already
shows that course's theme chip so you can cook toward it. Then, over **10 rounds**,
each player on their turn **drafts** (scrap 1 card, draw 2) and — from round 2 on
— **builds a dish**: pick **3+ cards** from your hand, announce them for a
course, and slide **one card face-down** underneath as a **secret component**.
At the end the King scores every dish: points for the cards, a theme bonus if the
dish matches its course's chip (**+5** for the exact ingredient, **+3** for any
card of that category), and a **−5 bite** if your secret card turns out to
"belong" to that dish.

## 2. Setup

- 2–8 players (engine supports 2–8; 2–5 is the sweet spot).
- Shuffle the 400-card deck. Deal **7 cards** to each player.
- Build a pool of **30 theme chips**, separate from the deck. Each chip pairs one
  specific ingredient (a real catalog card that has a category) with that
  ingredient's category: the **exact** match and the **category** match used for
  scoring. The pool is generated once at game start from the catalog (seeded RNG)
  and is **not** part of the 400-card deck. It **guarantees at least one chip for
  every category** each game, then fills the rest up to 30 with distinct
  ingredients (equipment has no category, so it is excluded).
- From that pool, **draw 3 chips as the meal's main themes — one per course**
  (appetizer / main / dessert). Each course's plate shows its theme chip, so the
  theme is visible before and while you cook.
- Player order is fixed for the game. Round 1 is **draft-only** (setup); from
  round 2 each turn is draft **then build**.

## 3. A turn (draft + build)

On your turn, in order:

1. **Draft** — choose **1 card from your hand to scrap** (discard it to the
   shared Row) and **draw 2** from the deck. (You net +1 card.) You must draft
   every turn.
2. **Build** (round 2 onward) — *optional but expected*: when you begin a course, the plate is dealt a **theme chip** (shown on the plate) — cook toward its exact ingredient (**+5**) or its category (**+3**). Then select **3 or more
   cards** from your hand and assign them to a **course** you have not filled
   yet. **Announce** the dish (the cards are placed face-up in that course
   zone). Then choose **one secret card**:
   - from your **hand**, or
   - **drawn blind from the deck**,
   and place it **face-down** under the dish. It is hidden until scoring.
3. Pass the device to the next player.

You may build at most **one dish per turn**. Over the 10 rounds a player normally
builds three dishes — one appetizer, one main, one dessert.

## 4. The secret card (the only "trap")

The face-down secret is revealed at scoring. **If it is "used for that dish" —
its category overlaps any card in the announced dish (or it is the same
ingredient) — the dish loses 5 points.** So the gamble is: pick a secret card
you're *reasonably sure does NOT match* your dish. A non-matching secret does
nothing (no bonus, no penalty). This replaces the old Whim: the risk is
self-inflicted and easy to understand.

> Optional tuning (in `data/config.json` → `rules.points.secretPenalty`): set to
> `0` to make the secret purely flavor, or keep `-5` for bite.

## 5. Endgame & scoring

The game ends after **round 4**. Each dish is scored independently:

| Source | Points |
|---|---|
| Each announced card in the dish | +1 (cardBase) |
| Dish contains its chip's **exact ingredient** | +5 (chipExact) — once per dish |
| Dish contains any card of its chip's **category** (no exact match) | +3 (chipCategory) — once per dish |
| Dish has **5+ cards** (a feast) | +2 (feastBonus) |
| Secret card "used for that dish" | −5 (secretPenalty) |
| Each card left in your hand at the end | −1 (handPenalty) |

The chip bonus is evaluated **once per dish**: exact ingredient beats category
(no stacking). Each course's chip is one of the 3 main themes drawn from the
30-chip pool at setup, and is shown **under that course's plate** so the theme is
visible while you cook. Chips come from a 30-chip pool kept **separate from the
400-card deck**.

A player's total is the sum of their dishes minus leftover-hand penalty. Highest
total wins; the King breaks ties by fewest leftover cards, then alphabetically.

## 6. Why this is simpler than v1

- **One verb set**: draft, then build. No cook/blind-cook/refill/sweep/Whim maze.
- **The trap is yours**, not the King's: no secret retroactive bans to track.
- **Scoring is local to each dish**; you can read a dish and know its score.
- **Theme chips replace Settings/featured/Whim meta**: a 30-chip pool dealt per
  dish, shown on the plate, with a clear +5 / +3 target to cook toward.

## 7. Engine invariants (unchanged from v1)

1. `src/engine/**` imports **no PixiJS, performs no I/O, uses no ambient
   randomness** — the RNG is passed/stored explicitly. This keeps tests, sims,
   and a future authoritative server possible.
2. **Per-player views**: `view(state, pid)` hides other hands, the deck, the
   face-down secret identities, and (until scoring) the Settings-only public
   info. The pass-device screen is the privacy boundary.
3. **Card backs are uniform** — a face-down card shows nothing identifying.
4. **The deck stays 400 cards** (240 individual / 140 generalist / 20
   equipment); `tests/` assert this from `data/cards.json`.
5. **Numbers and colors live in `data/config.json`**, never hardcoded.

## 8. Decision Log (v2)

- **Draft every round, then build** (not one opening draft): chosen by owner —
  keeps all three courses feedable and adds a light "improve your hand" beat.
- **Secret = self-risk (−5 if used)**, not a King ban: chosen by owner — simpler
  and more intuitive than the v1 Whim.
- **10 rounds, build from round 2**: bounded game length, no stall; tunable in
  config (`rounds`, `buildFromRound`).
- **Theme chips (30, separate from the deck)**: a 30-chip pool is generated at
  setup; **3 are drawn as the meal's main themes — one per course** (appetizer /
  main / dessert) — and each is shown **under its plate**. A dish scores +5 for the
  course chip's exact ingredient or +3 for its category, once per dish. Replaces
  the old 3 visible Settings cards as the single theme anchor.
