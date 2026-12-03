/**
 * cooKING v2 engine — pure TypeScript, no PixiJS, no I/O, seeded RNG.
 *
 * Implements the draft-and-build loop from docs/plan.md v2.0. The renderer
 * (src/ui or src/main) calls newGame/applyDraft/applyBuild/endTurn and renders
 * view(state, pid) so each player only sees their own information.
 */

import cardsData from "../data/cards.json";
import configData from "../data/config.json";

// --------------------------------------------------------------------------
// Types
// --------------------------------------------------------------------------

export type CardType = "individual" | "generalist" | "equipment";
export type Course = "appetizer" | "main" | "dessert";
export const COURSES: Course[] = ["appetizer", "main", "dessert"];

export interface Card {
  id: string;
  type: CardType;
  name: string;
  categories: string[];
  copies: number;
}

export interface CardInstance {
  instId: string;
  cardId: string;
}

/** A theme chip: a specific ingredient plus the category used for scoring.
 *  Chips live in a pool separate from the 400-card deck. */
export interface Chip {
  ingredientId: string;
  category: string;
}

export interface Dish {
  id: string;
  byPid: number;
  course: Course;
  /** card IDs (catalog keys), NOT instance IDs — dishes are public once placed */
  cardIds: string[];
  /** card ID of the face-down secret component (revealed only at scoring) */
  secretCardId: string;
  /** the theme chip dealt to this dish when its build began (null = legacy) */
  chip: Chip | null;
}

export interface PlayerState {
  pid: number;
  name: string;
  hand: CardInstance[];
  dishes: Dish[];
  /** true when this seat is driven by the heuristic AI rather than a human */
  isAI: boolean;
  /** which AI play-style drives this seat (only meaningful when isAI) */
  aiStyle: AIStyle;
}

// Distinct CPU play-styles. The engine stays pure/seeded — these only change how
// the heuristic weighs cards and sizes dishes, not the RNG itself.
export type AIStyle =
  | "balanced" // default: conserve cards, feast on the final course
  | "aggressive" // builds the biggest dish every course, hoards chip cards
  | "conservative" // builds the smallest legal dish, keeps a healthy hand
  | "greedy" // builds big and chases exact-chip matches
  | "random"; // chaotic: random scrap / course / size / secret
export const AI_STYLES: AIStyle[] = ["balanced", "aggressive", "conservative", "greedy", "random"];

export interface Points {
  cardBase: number;
  chipExact: number;
  chipCategory: number;
  secretPenalty: number;
  feastThreshold: number;
  feastBonus: number;
  handPenalty: number;
}

export interface Rules {
  rounds: number;
  buildFromRound: number;
  handSize: number;
  draftScrap: number;
  draftDraw: number;
  minDishCards: number;
  chipPoolSize: number;
  points: Points;
}

export type ActionPhase = "none" | "drafted" | "built";

export interface GameState {
  players: PlayerState[];
  catalog: Record<string, Card>;
  /** theme-chip pool, generated at setup, separate from the 400-card deck */
  chips: Chip[];
  /** the 3 main-theme chips, one per course, drawn from `chips` at setup */
  themeChips: Record<Course, Chip>;
  deck: CardInstance[];
  discard: CardInstance[];
  rules: Rules;
  rngState: number;
  current: number;
  round: number;
  /**
   * The round at which the game ends. Defaults to rules.rounds, but the moment the
   * first player completes all 3 courses, this is lowered to `round + 1` so that
   * everyone gets exactly one more full round before the menu is scored.
   */
  finalRound: number;
  /** set true once the first player has finished their 3-course menu */
  menuCompleted: boolean;
  phase: "playing" | "done";
  action: ActionPhase;
  dishCounter: number;
}

// --------------------------------------------------------------------------
// Config
// --------------------------------------------------------------------------

export interface Palette {
  card_types: Record<string, string>;
  categories: Record<string, string>;
  special: Record<string, string>;
}

export function loadRules(): Rules {
  const r = (configData as any).rules;
  return {
    rounds: r.rounds,
    buildFromRound: r.buildFromRound,
    handSize: r.handSize,
    draftScrap: r.draftScrap,
    draftDraw: r.draftDraw,
    minDishCards: r.minDishCards,
    chipPoolSize: r.chipPoolSize,
    points: r.points,
  };
}

export function loadPalette(): Palette {
  return (configData as any).palette;
}

export function loadCatalog(): Card[] {
  return (cardsData as any).cards.map((c: any) => ({
    id: c.id,
    type: c.type,
    name: c.name,
    categories: c.categories ?? [],
    copies: c.copies,
  }));
}

// --------------------------------------------------------------------------
// Seeded RNG (mulberry32) — state threaded through GameState.rngState
// --------------------------------------------------------------------------

function rand(state: GameState): number {
  let a = state.rngState | 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  state.rngState = a;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// --------------------------------------------------------------------------
// Deck
// --------------------------------------------------------------------------

export function expandDeck(catalog: Card[]): CardInstance[] {
  const deck: CardInstance[] = [];
  for (const card of catalog) {
    for (let i = 0; i < card.copies; i++) {
      deck.push({ instId: `${card.id}#${i}`, cardId: card.id });
    }
  }
  return deck;
}

function drawOne(state: GameState): CardInstance {
  const i = Math.floor(rand(state) * state.deck.length);
  const [inst] = state.deck.splice(i, 1);
  return inst;
}

// Build the theme-chip pool: pick `n` distinct catalog cards that have a category
// (equipment has none, so it is excluded), each becoming one chip pairing that
// card's id with its primary category. The pool is separate from the deck.
// Guarantees at least one chip for every category, then fills up to `n`.
function makeChipPool(state: GameState, n: number): Chip[] {
  const candidates = Object.values(state.catalog).filter(
    (c) => c.categories.length > 0,
  );
  // group candidates by their primary category so we can guarantee coverage
  const byCategory = new Map<string, typeof candidates>();
  for (const c of candidates) {
    const cat = c.categories[0];
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat)!.push(c);
  }
  const pool: Chip[] = [];
  const used = new Set<string>();
  const pushCard = (c: { id: string; categories: string[] }) => {
    if (used.has(c.id)) return false;
    used.add(c.id);
    pool.push({ ingredientId: c.id, category: c.categories[0] });
    return true;
  };
  // guarantee at least one chip per category (every category shows up each game)
  for (const list of byCategory.values()) {
    if (pool.length >= n) break;
    const card = list[Math.floor(rand(state) * list.length)];
    pushCard(card);
  }
  // fill the rest up to n with distinct ingredients from any category
  let guard = 0;
  while (pool.length < n && guard++ < 10000) {
    const card = candidates[Math.floor(rand(state) * candidates.length)];
    pushCard(card);
  }
  return pool;
}

// --------------------------------------------------------------------------
// Setup
// --------------------------------------------------------------------------

export function newGame(
  playerNames: string[],
  catalog: Card[] = loadCatalog(),
  rules: Rules = loadRules(),
  seed = 1,
  ai: boolean[] = [],
  styles: AIStyle[] = [],
): GameState {
  if (playerNames.length < 2 || playerNames.length > 8) {
    throw new Error("cooKING supports 2-8 players");
  }
  const state: GameState = {
    players: playerNames.map((name, pid) => ({
      pid,
      name,
      hand: [],
      dishes: [],
      isAI: ai[pid] ?? false,
      aiStyle: ai[pid] ? (styles[pid] ?? "balanced") : "balanced",
    })),
    catalog: Object.fromEntries(catalog.map((c) => [c.id, c])),
    chips: [],
    themeChips: {} as Record<Course, Chip>,
    deck: expandDeck(catalog),
    discard: [],
    rules,
    rngState: seed | 0,
    current: 0,
    round: 1,
    finalRound: rules.rounds,
    menuCompleted: false,
    phase: "playing",
    action: "none",
    dishCounter: 0,
  };

  state.chips = makeChipPool(state, rules.chipPoolSize);
  // Draw the 3 main themes — one chip per course — from the pool.
  {
    const used = new Set<number>();
    for (const course of COURSES) {
      let idx = Math.floor(rand(state) * state.chips.length);
      let guard = 0;
      while (used.has(idx) && guard++ < 1000) idx = Math.floor(rand(state) * state.chips.length);
      used.add(idx);
      state.themeChips[course] = state.chips[idx];
    }
  }
  for (const player of state.players) {
    for (let i = 0; i < rules.handSize; i++) {
      player.hand.push(drawOne(state));
    }
  }
  return state;
}

// --------------------------------------------------------------------------
// Moves
// --------------------------------------------------------------------------

export function canDraft(state: GameState): boolean {
  // Draft is mandatory each turn; if the deck is empty we still scrap (no draw)
  // so the game can never soft-lock on an empty deck.
  return (
    state.phase === "playing" &&
    state.action === "none" &&
    state.players[state.current].hand.length >= state.rules.draftScrap
  );
}

export function canBuild(state: GameState, course: Course): boolean {
  const p = state.players[state.current];
  return (
    state.phase === "playing" &&
    state.action === "drafted" &&
    state.round >= state.rules.buildFromRound &&
    !p.dishes.some((d) => d.course === course) &&
    p.hand.length >= state.rules.minDishCards + 1
  );
}

export function applyDraft(state: GameState, scrapInstId: string): GameState {
  if (!canDraft(state)) throw new Error("illegal draft");
  const p = state.players[state.current];
  const idx = p.hand.findIndex((c) => c.instId === scrapInstId);
  if (idx < 0) throw new Error("scrap card not in hand");
  const [scrapped] = p.hand.splice(idx, 1);
  state.discard.push(scrapped);
  for (let i = 0; i < state.rules.draftDraw; i++) {
    if (state.deck.length === 0) break;
    p.hand.push(drawOne(state));
  }
  state.action = "drafted";
  return state;
}

export interface BuildInput {
  course: Course;
  cardInstIds: string[];
  secretSource: "hand" | "deck";
  secretInstId?: string;
}

// Begin building a course. The course's theme chip (drawn at setup) is shown on
// the plate so the player can cook toward it; the guard is the only effect here.
export function startBuild(state: GameState, course: Course): GameState {
  if (!canBuild(state, course)) throw new Error("illegal build");
  return state;
}

export function applyBuild(state: GameState, input: BuildInput): GameState {
  if (!canBuild(state, input.course)) throw new Error("illegal build");
  if (input.cardInstIds.length < state.rules.minDishCards) {
    throw new Error("dish needs at least minDishCards");
  }
  const p = state.players[state.current];
  const handIds = new Set(p.hand.map((c) => c.instId));
  for (const id of input.cardInstIds) {
    if (!handIds.has(id)) throw new Error("dish card not in hand");
  }
  if (new Set(input.cardInstIds).size !== input.cardInstIds.length) {
    throw new Error("duplicate dish card");
  }

  let secretInstId = input.secretInstId;
  let secretCardId = "";
  if (input.secretSource === "deck") {
    if (state.deck.length === 0) throw new Error("deck empty for blind secret");
    const drawn = drawOne(state); // instance removed from deck here
    secretInstId = drawn.instId;
    secretCardId = drawn.cardId;
  } else {
    if (!secretInstId || !handIds.has(secretInstId)) {
      throw new Error("secret card not in hand");
    }
    if (input.cardInstIds.includes(secretInstId)) {
      throw new Error("secret cannot also be a dish card");
    }
  }

  // Resolve card IDs from the CURRENT hand BEFORE we mutate it.
  const handCardId = (instId: string) => p.hand.find((c) => c.instId === instId)?.cardId ?? instId;
  const dishCardIds = input.cardInstIds.map((i) => handCardId(i));
  secretCardId = input.secretSource === "deck" ? secretCardId : handCardId(secretInstId!);

  // remove dish cards and (if hand secret) the secret from hand
  const remove = new Set([...input.cardInstIds, ...(input.secretSource === "hand" ? [secretInstId!] : [])]);
  p.hand = p.hand.filter((c) => !remove.has(c.instId));

  // attach this course's main-theme chip
  const chip = state.themeChips[input.course];

  const dish: Dish = {
    id: `dish${state.dishCounter++}`,
    byPid: p.pid,
    course: input.course,
    cardIds: dishCardIds,
    secretCardId,
    chip,
  };
  p.dishes.push(dish);
  state.action = "built";

  // First player to finish their 3-course menu triggers the endgame: everyone gets
  // exactly one more full round, then the game is scored.
  if (!state.menuCompleted && COURSES.every((c) => p.dishes.some((d) => d.course === c))) {
    state.menuCompleted = true;
    state.finalRound = state.round + 1;
  }
  return state;
}

export function endTurn(state: GameState): GameState {
  const p = state.players[state.current];
  // A turn that did nothing is illegal *unless* the player couldn't have drafted
  // at all (empty hand, deck exhausted). In that rare case they are forced to pass
  // rather than soft-locking the game.
  if (state.action === "none" && p.hand.length >= state.rules.draftScrap) {
    throw new Error("must draft before ending turn");
  }
  const n = state.players.length;
  if (state.current < n - 1) {
    state.current += 1;
  } else {
    state.round += 1;
    state.current = 0;
    if (state.round > state.finalRound) {
      state.phase = "done";
    }
  }
  state.action = "none";
  return state;
}

// --------------------------------------------------------------------------
// AI opponents (heuristic, pure, seeded)
// --------------------------------------------------------------------------
// The AI only reads its own player's hand and public state (exactly what a human
// seat sees), so it never "cheats" by peeking at other hands. All randomness goes
// through the seeded RNG, so an AI game is fully deterministic for a given seed.

// How useful a hand card is to this player, judged by the theme chips of courses
// they have not yet cooked. The chip's exact ingredient is worth most. The weight
// shifts a little per play-style so different CPUs value cards differently.
function cardUsefulness(state: GameState, pid: number, card: Card, style: AIStyle): number {
  const p = state.players[pid];
  const unbuilt = COURSES.filter((c) => !p.dishes.some((d) => d.course === c));
  let score = 0;
  for (const course of unbuilt) {
    const chip = state.themeChips[course];
    if (!chip) continue;
    if (card.id === chip.ingredientId) {
      score += style === "aggressive" || style === "greedy" ? 9 : 5;
    } else if (card.categories.includes(chip.category)) {
      score += style === "aggressive" || style === "greedy" ? 2 : 3;
    }
  }
  // equipment has no category but is flexible filler — conservative CPUs hoard it
  if (card.categories.length === 0) score += style === "conservative" ? 3 : 1;
  return score;
}

export function aiChooseDraftScrap(state: GameState, pid: number): string {
  const p = state.players[pid];
  const style = p.aiStyle;
  // random style: scrap any hand card, uniformly (seeded)
  if (style === "random") {
    return p.hand[Math.floor(rand(state) * p.hand.length)].instId;
  }
  let worst = p.hand[0];
  let worstScore = Infinity;
  const tied: typeof p.hand = [];
  for (const inst of p.hand) {
    const u = cardUsefulness(state, pid, state.catalog[inst.cardId], style);
    if (u < worstScore) {
      worstScore = u;
      worst = inst;
      tied.length = 0;
      tied.push(inst);
    } else if (u === worstScore) {
      tied.push(inst);
    }
  }
  // tie-break randomly (seeded) so AIs don't all play identically
  return tied[Math.floor(rand(state) * tied.length)].instId;
}

export function aiChooseBuild(state: GameState, pid: number): BuildInput | null {
  const p = state.players[pid];
  const style = p.aiStyle;
  const min = state.rules.minDishCards;
  const candidates = COURSES.filter((c) => canBuild(state, c));
  if (candidates.length === 0) return null;

  // ---- choose which course to cook ----
  let best: Course | null = null;
  if (style === "random") {
    best = candidates[Math.floor(rand(state) * candidates.length)];
  } else {
    // pick the course whose chip the hand best supports. Greedy weights exact
    // ingredient matches even more heavily so it commits to a strong course.
    let bestScore = -1;
    for (const course of candidates) {
      const chip = state.themeChips[course];
      let score = 0;
      for (const i of p.hand) {
        if (!chip) continue;
        if (i.cardId === chip.ingredientId) score += style === "greedy" ? 3 : 1;
        else if (state.catalog[i.cardId].categories.includes(chip.category)) score += 1;
      }
      if (score > bestScore) {
        bestScore = score;
        best = course;
      }
    }
  }
  if (!best) return null;
  const chip = state.themeChips[best]!;

  // ---- how big a dish to build ----
  const remainingCourses = COURSES.filter((c) => !p.dishes.some((d) => d.course === c)).length;
  let maxDish: number;
  if (style === "random") {
    const cap = Math.min(5, p.hand.length);
    maxDish = min + Math.floor(rand(state) * (cap - min + 1));
  } else if (style === "aggressive" || style === "greedy") {
    maxDish = 5; // always go large
  } else if (style === "conservative") {
    maxDish = min; // always the smallest legal dish, hoard cards
  } else {
    // balanced: conserve until the last course, then feast
    maxDish = remainingCourses > 1 ? min : 5;
  }

  // dish cards: chip-matchers first (for the bonus), then fill with others
  const handEntries = p.hand.map((i) => ({ instId: i.instId, card: state.catalog[i.cardId] }));
  const matchers = handEntries.filter(
    (e) => e.card.id === chip.ingredientId || e.card.categories.includes(chip.category),
  );
  const others = handEntries.filter((e) => !matchers.includes(e));
  let chosen = [...matchers];
  for (const o of others) {
    if (chosen.length >= maxDish) break;
    chosen.push(o);
  }
  if (chosen.length < min) return null;
  chosen = chosen.slice(0, Math.max(min, Math.min(maxDish, chosen.length)));

  const chosenInstIds = new Set(chosen.map((c) => c.instId));
  const chosenCats = new Set(chosen.flatMap((c) => c.card.categories));

  // ---- choose the secret ----
  let secretSource: "hand" | "deck";
  let secretInstId: string | undefined;
  if (style === "random") {
    // usually blind deck, sometimes a hand card (any non-dish one)
    if (state.deck.length > 0 && rand(state) < 0.6) {
      secretSource = "deck";
    } else {
      const pool = p.hand.filter((i) => !chosenInstIds.has(i.instId));
      if (pool.length === 0) return null;
      secretSource = "hand";
      secretInstId = pool[Math.floor(rand(state) * pool.length)].instId;
    }
  } else if (state.deck.length > 0) {
    // balanced / aggressive / conservative / greedy: prefer a blind deck draw so we
    // don't spend a hand card (keeps the hand healthy for the other courses)
    secretSource = "deck";
    secretInstId = undefined;
  } else {
    const safe = p.hand.filter(
      (i) =>
        !chosenInstIds.has(i.instId) &&
        state.catalog[i.cardId].id !== chip.ingredientId &&
        state.catalog[i.cardId].categories.every((cat) => !chosenCats.has(cat)),
    );
    if (safe.length > 0) {
      secretSource = "hand";
      secretInstId = safe[Math.floor(rand(state) * safe.length)].instId;
    } else {
      const fallback = p.hand.find((i) => !chosenInstIds.has(i.instId));
      if (!fallback) return null;
      secretSource = "hand";
      secretInstId = fallback.instId;
    }
  }

  return { course: best, cardInstIds: chosen.map((c) => c.instId), secretSource, secretInstId };
}

// Convenience for sims/tests: play one full game where every seat uses the
// heuristic AI. Deterministic for a given seed. `styles` optionally varies the
// per-seat play-style (defaults to all "balanced").
export function playAIGame(
  playerNames: string[],
  rules: Rules = loadRules(),
  seed = 1,
  styles: AIStyle[] = [],
): GameState {
  const state = newGame(
    playerNames,
    loadCatalog(),
    rules,
    seed,
    playerNames.map(() => true),
    styles,
  );
  let guard = 0;
  while (state.phase === "playing") {
    const pid = state.current;
    if (canDraft(state)) applyDraft(state, aiChooseDraftScrap(state, pid));
    if (state.round >= state.rules.buildFromRound) {
      const build = aiChooseBuild(state, pid);
      if (build) {
        try {
          applyBuild(state, build);
        } catch {
          /* skip an unbuildable turn */
        }
      }
    }
    endTurn(state);
    if (++guard > 10000) throw new Error("AI game did not terminate");
  }
  return state;
}

export interface PublicCard {
  id: string;
  name: string;
  type: CardType;
  categories: string[];
}

export interface PublicDish {
  course: Course;
  byPid: number;
  cards: PublicCard[];
  hasSecret: true;
  chip: Chip | null;
}

export interface PlayerView {
  pid: number;
  name: string;
  handCount: number;
  dishes: PublicDish[];
}

export interface GameView {
  you: number;
  phase: "playing" | "done";
  round: number;
  rounds: number;
  /** true once the first player has finished their 3-course menu (final round playing) */
  menuCompleted: boolean;
  current: number;
  deckCount: number;
  discardCount: number;
  chips: Chip[];
  themeChips: Record<Course, Chip>;
  players: PlayerView[];
  hand: (PublicCard & { instId: string })[];
  action: ActionPhase;
  canBuildCourses: Course[];
  draftScrapOptions: string[];
}

function pub(card: Card): PublicCard {
  return { id: card.id, name: card.name, type: card.type, categories: card.categories };
}

export function view(state: GameState, pid: number): GameView {
  const you = state.players[pid];
  const players: PlayerView[] = state.players.map((p) => ({
    pid: p.pid,
    name: p.name,
    handCount: p.hand.length,
    dishes: p.dishes.map((d) => ({
      course: d.course,
      byPid: d.byPid,
      cards: d.cardIds.map((id) => pub(state.catalog[id])),
      hasSecret: true as const,
      chip: d.chip,
    })),
  }));

  const canBuildByCourse = COURSES.filter(
    (c) => state.current === pid && canBuild(state, c),
  );

  return {
    you: pid,
    phase: state.phase,
    round: state.round,
    rounds: state.finalRound,
    menuCompleted: state.menuCompleted,
    current: state.current,
    deckCount: state.deck.length,
    discardCount: state.discard.length,
    chips: state.chips,
    themeChips: state.themeChips,
    players,
    hand: you.hand.map((i) => ({ ...pub(state.catalog[i.cardId]), instId: i.instId })),
    action: state.action,
    canBuildCourses: canBuildByCourse,
    draftScrapOptions: you.hand.map((i) => i.instId),
  };
}

// --------------------------------------------------------------------------
// Scoring
// --------------------------------------------------------------------------

export interface DishLine {
  name: string;
  points: number;
}
export interface DishScore {
  course: Course;
  lines: DishLine[];
  secretPenalty: number;
  subtotal: number;
}
export interface PlayerScore {
  pid: number;
  name: string;
  dishes: DishScore[];
  handPenalty: number;
  total: number;
}

export function scoreGame(state: GameState): PlayerScore[] {
  const rules = state.rules;
  const p = rules.points;

  return state.players.map((player) => {
    const dishes: DishScore[] = player.dishes.map((dish) => {
      const cards = dish.cardIds.map((id) => state.catalog[id]);
      const lines: DishLine[] = [];
      let subtotal = 0;

      const dishCategories = new Set<string>();
      for (const c of cards) c.categories.forEach((cat) => dishCategories.add(cat));

      for (const c of cards) {
        const pts = p.cardBase;
        lines.push({ name: c.name, points: pts });
        subtotal += pts;
      }

      if (cards.length >= p.feastThreshold) {
        lines.push({ name: "Feast!", points: p.feastBonus });
        subtotal += p.feastBonus;
      }

      // theme-chip bonus — evaluated once per dish (exact beats category, no stack)
      const chip = dish.chip;
      if (chip) {
        const chipCard = state.catalog[chip.ingredientId];
        if (dish.cardIds.includes(chip.ingredientId)) {
          lines.push({ name: `Theme exact: ${chipCard?.name ?? chip.ingredientId}`, points: p.chipExact });
          subtotal += p.chipExact;
        } else if (cards.some((c) => c.categories.includes(chip.category))) {
          lines.push({ name: `Theme: ${chip.category} +${p.chipCategory}`, points: p.chipCategory });
          subtotal += p.chipCategory;
        }
      }

      // secret penalty: if secret "is used for the dish"
      const secret = state.catalog[dish.secretCardId];
      let secretPenalty = 0;
      const secretMatches =
        secret.id === cards[0]?.id ||
        secret.categories.some((cat) => dishCategories.has(cat));
      if (secretMatches) {
        secretPenalty = p.secretPenalty;
        subtotal += secretPenalty;
      }

      return { course: dish.course, lines, secretPenalty, subtotal };
    });

    const handPenalty = p.handPenalty * player.hand.length;
    const total = dishes.reduce((a, d) => a + d.subtotal, 0) + handPenalty;
    return { pid: player.pid, name: player.name, dishes, handPenalty, total };
  });
}

// --------------------------------------------------------------------------
// Simulation helper (for tests / balance)
// --------------------------------------------------------------------------

export function playRandomGame(
  playerNames: string[],
  rules: Rules = loadRules(),
  seed = 1,
): GameState {
  const state = newGame(playerNames, loadCatalog(), rules, seed);
  let guard = 0;
  while (state.phase === "playing") {
    if (state.action === "none") {
      const hand = state.players[state.current].hand;
      if (hand.length > 0) applyDraft(state, hand[0].instId);
    }
    // try to build a course if able
    const course = COURSES.find((c) => canBuild(state, c));
    if (course) {
      const hand = state.players[state.current].hand;
      const pick = hand.slice(0, Math.max(state.rules.minDishCards, 3)).map((c) => c.instId);
      const secretSource = state.deck.length > 0 ? "deck" : "hand";
      const secretInstId = secretSource === "hand" ? hand[hand.length - 1].instId : undefined;
      try {
        applyBuild(state, { course, cardInstIds: pick, secretSource, secretInstId: secretInstId! });
      } catch {
        /* skip */
      }
    }
    endTurn(state);
    if (++guard > 10000) throw new Error("random game did not terminate");
  }
  return state;
}
