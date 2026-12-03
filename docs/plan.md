# cooKING — Game Plan & Complete Rules Spec v1.3

> **Canonical spec.** This file is the source of truth for cooKING's design.
> The design-time artifact at `C:\Users\Maxim\.opencode\plan\cooKING-game-plan.md`
> is a frozen v1.1 snapshot; if the two disagree, this file wins.
>
> Status: design locked · M0 content complete (docs, 400-card deck, palette) ·
> engine implementation not started. Milestone detail lives in
> [milestones.md](milestones.md); OpenCode agent guidance in [agents.md](agents.md).

## 1. Pitch

A cooking-themed card game for 2–8 players (hotseat + AI now, multiplayer server
later). Players draft ingredients and compose a three-course meal — appetizer,
main, dessert — for the Hermit King, a reclusive monarch who sends mysterious
letters to food influencers around the world, inviting them to his remote
island to cook for him.

Board-game DNA: *No Thanks!* (all-or-nothing sweep), *Sushi Go!* (drafting),
*Munchkin* (chaos as theater). Design temperament: **maximum chaos by owner's
explicit choice** — see the Decision Log (§5) before "fixing" anything.

## 2. Theme & Story (prologue scope)

- The Hermit King sends letters to food influencers. The player is one of them.
- Letters double as the tutorial: 3 letters, 3 beats —
  Letter 1: cook & serve · Letter 2: refill/sweep & featured ingredients ·
  Letter 3: the King's Whim & the verdict.
- The scoring screen is **the verdict**: the King tastes each course, card by
  card. Whim hits get theatrical reveals ("The King recoils in horror! −5").
- Future hooks (v2, not now): per-round "King's demands" as rule modifiers
  ("Tonight he despises garlic"), influencer characters with asymmetric powers.

## 3. Complete Rules v1.3

### 3.1 Setup

| Item | Value |
|---|---|
| Players | 2–8. Engine supports all; balance tuned for 2–5; 6–8 is party chaos |
| Deck | **400 cards**: 240 individual · 140 generalist · 20 equipment (5%) — see §3.7 |
| Starting hand | 7 cards each |
| Featured cards | 9 revealed: 3 per course (appetizer, main, dessert), visible all game, **individual cards only** |
| Categories (v1, 8) | meat, seafood, vegetable, fruit, dairy, grain_pastry, herb_spice, sweet. "dairy" covers dairy & eggs. Individuals may have 1–2 categories |

### 3.2 Card types

| Type | Example | Anatomy |
|---|---|---|
| Individual | Salmon, Pear, Basil | name + 1–2 categories |
| Generalist | "Fresh Meat", "Garden Harvest", "Bread & Pastry" | a whole category as a card (name is broad flavor; the category is what matters) |
| Equipment | Oven, Pan, Grill | name only, not food, no category |

### 3.3 Turn — pick exactly ONE action

1. **Cook** — play 1 hand card face-up into one of your unserved courses.
2. **Blind cook** — top deck card, face-down, into one of your unserved courses.
   Always legal (even with cards in hand). Revealed only at scoring.
3. **Refill** — draw 2 from deck, keep 1, discard 1 face-up onto the central row.
4. **Sweep** — take ALL cards of the central row into your hand. Illegal if the row is empty.

After the action, you **may serve** ONE unserved course (once per turn):

- Requires **≥ 3 food cards** in that course. Equipment never counts toward the 3.
- Max **1 equipment per course** (extra equipment cannot be cooked into it).
- **Blind cooks can reveal equipment** — a face-down draw may turn out to be an
  Oven. Deliberate cooks respect the cap; a blind equipment beyond the first is
  legal at scoring but earns no +2 (only its +1 base). Blind equipment never
  counts toward the 3-food serve minimum.
- Serving **locks** the course (no more cards, ever). Courses may be served in any order.

### 3.4 The King's Whim (the ban)

The **first player in the game to serve each course type** places 1 card from
hand face-down next to that course type — the King's Whim:

- **Secret until scoring — scope is public (the Shadow Token, v1.3).** All
  players see that a Whim exists and flip a public token showing its scope:
  **"Specific ingredient"** or **"Entire category."** The banned card itself
  stays hidden until the verdict. This gives victims real counterplay
  (diversify or gamble) and the placer a mind-game choice (loud-but-wide vs.
  sneaky-but-narrow) without softening the chaos.
- **Retroactive:** at scoring it applies to ALL cards in that course type,
  including cards placed before the Whim existed.
- **Blind cards are vulnerable** (owner's explicit choice).
- **Individual Whim** → −5 per card in that course with the exact same name.
- **Generalist Whim** → −5 per card of that whole category. **Full power,
  uncapped** (emergency knob: per-course damage cap — see §6).
- An **equipment Whim** (banning "Oven") hits that exact equipment name (−5 per
  match — normally once, since deliberate cooks are capped at 1 per course).
- Setting a Whim removes that card from your hand (it never scores anywhere).
- If the first server's hand is **empty**, no Whim is placed for that course.

### 3.5 Endgame — the race

- When any player serves **all three** courses, every other player gets exactly
  **one final turn** (a normal turn: one action, may serve). Then scoring.
- Deck empty → **refill and blind cook are disabled**; only cook and sweep remain.
  (Much rarer with a 400-card deck; the engine must still handle it.)
- No legal action at all (empty hand, deck, and row) → the player **passes**;
  the turn advances without an action.

### 3.6 Scoring (per player, at the verdict)

Served courses — per card:

| Situation | Points |
|---|---|
| Any card, base | +1 |
| Individual card exactly matching a featured card of that course | **+5** |
| Individual card sharing a category with any featured card of that course | **+3** |
| Generalist card whose category matches any featured card of that course | **+3** |
| Equipment card (max 1 per course by rule) | **+2** |
| Whim hit (individual/equipment Whim: exact name; generalist Whim: whole category) | **−5 per hit** |

Unserved courses at race end: cards score **+1 only**. No featured bonuses, no
equipment bonus, and the Whim does **not** apply (the King never tasted it —
his whim never triggered).

Hand: **−1 per card** remaining.

Featured cards are never generalists (§3.1), so generalists can only score +3 —
that is intentional: they are the safe, mediocre line of play.

Match bonuses never stack: an individual or generalist card earns its single
best match bonus (+5 exact takes priority over one +3 category bonus), and a
dual-category card still earns at most one +3. Equipment adds its flat +2 on
top of its +1 base; the Whim's −5 applies per card regardless of other
bonuses.

Worked example — main course featured: *Salmon, Butter, Mushroom*. You serve
Salmon (+5 bonus), "Ocean Bounty" (+3, seafood overlaps Salmon), Oven (+2),
Pear (no bonus — its +1 *is* the base point): 4 base + 10 = **14**.
(v1.3 corrects the v1.2 example, which double-counted Pear's base.)

### 3.7 Deck composition & rarity (400 cards — data/cards.json is the content)

| Type | Unique entries | Copies pattern | Total cards |
|---|---|---|---|
| Individual | 120 (15 per category) | staples ×3 · standard ×2 · exotics ×1 | **240** (30 per category) |
| Generalist | 32 (4 broad variants per category) | 4–5 copies each | **140** (17–18 per category) |
| Equipment | 20 kitchen tools | ×1 each (scarce by design) | **20** (exactly 5%) |

- **Rarity flavor:** staples (Beef, Butter, Flour, Salt…) are common; exotics
  (Saffron, Lobster, Gold Leaf, Dragon Fruit, Brioche…) are 1-copy treasures.
- **Generalist naming rule:** variant names stay broad ("Fresh Meat", "Garden
  Harvest", "The Spice Rack") so that a Whim placed with any of them thematically
  justifies banning the whole category.
- **Dual-category individuals:** Tomato [vegetable, fruit] and
  Corn [vegetable, grain_pastry] — they can +3 via either category and count
  as exact +5 if featured by name.
- **Design consequence (owner's explicit choice):** with the full 400-card deck
  at low player counts, drawing a copy of a *specific* featured individual is
  rare — the featured +5 becomes a **jackpot event**, while generalist +3s
  carry steady points and the Whims shape the game. Deliberate flavor: "the
  King's cravings are rarely satisfiable." If sims show this is too dry, the
  knob is `deck_mode: "scaled"` — build a ~120-card random subset per game
  while keeping the 400-card catalog for variety.

## 4. Color coding

Machine-readable home: `data/config.json` → `palette`. Cards stay pure data
(no colors in cards.json); rendering derives the type frame + category chip.

**Card type frames** (the primary type code):

| Type | Frame color | Hex |
|---|---|---|
| Individual | parchment | `#F1E4C3` |
| Generalist | royal purple | `#7B5EA7` |
| Equipment | copper | `#B87333` |

Rationale: the most common card (individual) is calm parchment; the special
types pop. Neither purple nor copper collides with any category hue.

**Category chips** (small accent on the card face, with a text label):

| Category | Hex | | Category | Hex |
|---|---|---|---|---|
| meat | `#C0392B` | | dairy | `#F1C40F` |
| seafood | `#2980B9` | | grain_pastry | `#8D6E63` |
| vegetable | `#27AE60` | | herb_spice | `#16A085` |
| fruit | `#E67E22` | | sweet | `#D81B60` |

**Special UI colors:** featured highlight `#F7DC6F` · King's Whim (face-down)
`#6E1423` · card back `#4A3728` · table felt `#1F3D2B`.

Two hard rules: (1) **card backs are uniform for every type** — blind-cook
secrecy requires that a face-down card never leaks its type; (2) **color is
never the only signal** — every chip/badge also carries its text label
(color-blind safety, and future palette themes).

## 5. Decision Log (do not silently "fix" these)

All of the following were deliberate owner choices, several against my safer
recommendations. They define the game's identity. Change only with data from
`sim.py`, not by taste.

1. **Whims are secret until scoring** — hidden info/bluff element.
2. **Whims are retroactive** — cards placed before the ban existed still get hit.
3. **Blind cards are vulnerable to Whims** — no mercy rule.
4. **Generalist Whims allowed at full power** — whole-category nukes, uncapped.
5. **Race endgame** — first to serve all three ends it; others get one final turn.
6. **Deck = 400 cards, played in full** — variety and jackpot featured-matches
   over consistent +5s (scaling knob documented in §6).

Accepted defaults (owner did not veto; locked but ordinary):

- Unserved courses score +1 per card only; Whims ignore unserved courses.
- Blind cook is always legal, even with a full hand (tempo play).
- Deck empty disables refill/blind cook; game continues.
- Serve minimum = 3 food cards; equipment excluded; max 1 equipment per course.
- Featured cards are individuals only.
- "Connected" = same category as a featured card.

## 6. Tuning knobs (all in `data/config.json`, never hardcode)

| Risk | Knob |
|---|---|
| Full-power generalist Whim may dominate | `points.whim_cap_per_course` (e.g. −10) |
| +5 jackpot too rare / too common at some player count | `deck_mode: "scaled"` (per-game subset size) |
| +5 featured vs +1 base is lopsided | diminishing featured bonus (5/3/1 per extra copy) |
| Row stagnation (nobody sweeps, it just grows) | sweep compensation (e.g. +1 point) |
| 8-player featured scarcity | featured count scales with player count |
| First-player advantage in the serve race | rotate starting player / first-server order |

Both headline knobs already exist as real fields in `data/config.json`:
`points.whim_cap_per_course` (null = uncapped) and `points.sweep_bonus`
(0 = off). Tune with `sim.py` data, never by taste.

## 7. Architecture

### 7.1 Stack

- Python 3.12+ (host has 3.14.6), **pygame-ce** (not legacy pygame).
- Custom `ui/tween.py` (~60 lines: easings, sequences, parallel, on-complete,
  driven by dt in the main loop) — replaces gsap, which only animates web DOM.
- Content as JSON (`data/`); every tunable number in `data/config.json`.
- pytest for the engine; `sim.py` headless balance harness.

### 7.2 Module layout

```
cooKING/
  game/                 # PURE engine: no pygame, no I/O, no ambient randomness
    cards.py            # Card types, Deck, categories — loads data/cards.json
    state.py            # GameState (JSON-serializable), public/private split
    moves.py            # Move types, legal_moves(state, player), apply()
    scoring.py          # score(state) -> per-player breakdown (feeds verdict UI)
    ai.py               # heuristic bots; decisions use ONLY the acting view
  ui/
    scenes/             # title, letter, table, pass_device, verdict
    tween.py            # mini animation engine
    render/             # card sprites, opponent nameplates, palette from config
  data/
    cards.json          # 400-card deck: 172 unique entries × copies (DONE)
    letters.json        # story prologue (3 letters, tutorial beats)
    config.json         # tunables + color palette (DONE)
  assets/               # art, fonts, sounds (M5)
  docs/                 # plan.md (spec), milestones.md, agents.md
  tests/                # scoring, legality, endgame, determinism, deck totals
  sim.py                # AI-vs-AI balance harness
  main.py
```

### 7.3 Load-bearing invariants

1. `game/` never imports pygame, never touches the network, and never reads
   files implicitly — the only file access is explicit content loading
   (`cards.load_cards(path)`) at setup. This enables tests, sims, and a future
   authoritative server reusing the same code.
2. **Player views:** the renderer never receives raw state; it receives
   `view(state, player_id)` = public state + that player's private info. One
   design solves hotseat privacy AND future anti-cheat multiplayer.
3. **Seeded RNG** passed explicitly through the engine → reproducible tests and
   balance sims.
4. **State is JSON-serializable** → server persistence, replays, save files.
5. Every number and color lives in `config.json` — balancing and theming are
   data edits, not code edits.
6. A test asserts deck totals: **400 cards = 240/140/20**, 120/32/20 unique.

### 7.4 AI

- Single heuristic bot in v1 (difficulty tiers later). Scores each legal move:
  individuals as +5 jackpots, generalists as safe filler, equipment as tempo,
  hand economy, race pressure near endgame.
- **Fair play:** the bot may only use `view(state, bot_id)` — its own hand +
  public info. Its Whim heuristic counts categories already played face-up per
  course type (exactly what a sharp human knows).

### 7.5 sim.py — balance metrics to log per player count (2 / 5 / 8)

- **Featured-hit rate** (critical with the 400-card deck — see §3.7).
- Whim damage distribution per course (does full-power generalist ban dominate?).
- Correlation: first-server-of-course vs final placement.
- Average game length (turns), score spread, equipment impact.

## 8. Card & content schemas

`data/cards.json` (already populated — 172 entries, 400 physical cards):

```json
{ "id": "salmon", "type": "individual", "name": "Salmon",
  "categories": ["seafood"], "copies": 2 }

{ "id": "fresh_meat", "type": "generalist", "name": "Fresh Meat",
  "categories": ["meat"], "copies": 5 }

{ "id": "oven", "type": "equipment", "name": "Oven", "copies": 1 }
```

Featured reveal draws from individuals only. Dual-category entries carry two
values in `categories`. Colors are NOT stored per card — they are derived from
type + category via `config.json` → `palette`.

`data/letters.json` (M4): letter id, beat number, text, tutorial hint popups.

## 9. Milestones

Overview and per-milestone checklists live in [milestones.md](milestones.md).
Suggested order note: run `sim.py` balance passes after M3 and again after M4;
record findings in §6 of this file.

## 10. Out of scope (v2 hooks, do not build now)

Equipment synergies (Grill+Meat), influencer characters with asymmetric powers,
per-round King's demands as modifiers, localization (keep all text in data
files so i18n stays possible), turn timers (multiplayer), online lobby UX.
