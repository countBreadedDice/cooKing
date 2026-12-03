# cooKING — Game Plan & Rules Spec v2.0 (web / PixiJS)

> **v2.0 is a full redesign.** The v1.x "cook / blind-cook / refill / sweep /
> Whim" model was too opaque, so we replaced it with a simpler **draft-and-build**
> loop. The 400-card deck and the engine's purity (no renderer imports, seeded
> RNG, JSON state, per-player views) carry over. Stack is now **TypeScript +
> PixiJS + Vite** (see `docs/milestones.md`).

## 1. The one-paragraph version

You and 1–7 friends are chefs cooking for the Hermit King. At the start, **3
Settings cards** set the meal's theme. Then, over **4 rounds**, each player on
their turn **drafts** (scrap 1 card, draw 2) and — from round 2 on — **builds a
dish**: pick **3+ cards** from your hand, announce them for a course
(appetizer / main / dessert), and slide **one card face-down** underneath as a
**secret component**. At the end the King scores every dish: points for the
cards, bonuses if they match the Settings, and a **−5 bite** if your secret card
turns out to "belong" to that dish.

## 2. Setup

- 2–8 players (engine supports 2–8; 2–5 is the sweet spot).
- Shuffle the 400-card deck. Deal **7 cards** to each player.
- Draw **3 Settings cards** from the deck and reveal them face-up in the middle.
  These define the meal's theme and are the basis for scoring bonuses.
- Player order is fixed for the game. Round 1 is **draft-only** (setup); from
  round 2 each turn is draft **then build**.

## 3. A turn (draft + build)

On your turn, in order:

1. **Draft** — choose **1 card from your hand to scrap** (discard it to the
   shared Row) and **draw 2** from the deck. (You net +1 card.) You must draft
   every turn.
2. **Build** (round 2 onward) — *optional but expected*: select **3 or more
   cards** from your hand and assign them to a **course** you have not filled
   yet. **Announce** the dish (the cards are placed face-up in that course
   zone). Then choose **one secret card**:
   - from your **hand**, or
   - **drawn blind from the deck**,
   and place it **face-down** under the dish. It is hidden until scoring.
3. Pass the device to the next player.

You may build at most **one dish per turn**. Over the 4 rounds a player normally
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
| A dish card matching a Settings card **by exact name** | +3 (settingsIndividual) |
| A dish card matching a Settings card **by category** | +1 (settingsCategory) |
| Dish has **5+ cards** (a feast) | +2 (feastBonus) |
| Secret card "used for that dish" | −5 (secretPenalty) |
| Each card left in your hand at the end | −1 (handPenalty) |

A player's total is the sum of their dishes minus leftover-hand penalty. Highest
total wins; the King breaks ties by fewest leftover cards, then alphabetically.

## 6. Why this is simpler than v1

- **One verb set**: draft, then build. No cook/blind-cook/refill/sweep/Whim maze.
- **The trap is yours**, not the King's: no secret retroactive bans to track.
- **Scoring is local to each dish**; you can read a dish and know its score.
- **Settings replace featured/Whim meta** in one visible place.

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
- **4 rounds, build from round 2**: bounded game length, no stall; tunable in
  config (`rounds`, `buildFromRound`).
- **Settings are 3 visible cards** (not per-course featured): one theme anchor,
  easier to read.
