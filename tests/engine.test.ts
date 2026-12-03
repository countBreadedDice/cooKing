import { describe, it, expect } from "vitest";
import {
  newGame,
  expandDeck,
  view,
  applyDraft,
  applyBuild,
  endTurn,
  canBuild,
  canDraft,
  scoreGame,
  playRandomGame,
  playAIGame,
  aiChooseDraftScrap,
  aiChooseBuild,
  loadCatalog,
  loadRules,
  COURSES,
  AI_STYLES,
  type AIStyle,
  type GameState,
} from "../src/engine";

const catalog = loadCatalog();
const rules = loadRules();

describe("deck", () => {
  it("always expands to exactly 400 cards", () => {
    expect(expandDeck(catalog).length).toBe(400);
  });
  it("has 240 individual / 140 generalist / 20 equipment", () => {
    const deck = expandDeck(catalog);
    const byType: Record<string, number> = {};
    for (const inst of deck) {
      const t = catalog.find((c) => c.id === inst.cardId)!.type;
      byType[t] = (byType[t] ?? 0) + 1;
    }
    expect(byType["individual"]).toBe(240);
    expect(byType["generalist"]).toBe(140);
    expect(byType["equipment"]).toBe(20);
  });
});

describe("setup", () => {
  it("deals 7 to each of 2-8 players, builds a 30-chip pool, leaves 400-7n in deck", () => {
    for (let n = 2; n <= 8; n++) {
      const s = newGame(Array.from({ length: n }, (_, i) => `P${i}`), catalog, rules, 1);
      expect(s.players).toHaveLength(n);
      s.players.forEach((p) => expect(p.hand).toHaveLength(7));
      expect(s.chips).toHaveLength(30);
      // every category present in the catalog appears at least once in the pool
      const catSet = new Set(catalog.filter((c) => c.categories.length).map((c) => c.categories[0]));
      expect(new Set(s.chips.map((c) => c.category)).size).toBe(catSet.size);
      expect(Object.keys(s.themeChips)).toHaveLength(3);
      expect(s.deck.length).toBe(400 - 7 * n);
    }
  });
  it("rejects out-of-range player counts", () => {
    expect(() => newGame([], catalog, rules, 1)).toThrow();
    expect(() => newGame(Array.from({ length: 9 }, (_, i) => `P${i}`), catalog, rules, 1)).toThrow();
  });
});

function draft(state: GameState, pid: number) {
  const hand = state.players[pid].hand;
  applyDraft(state, hand[0].instId);
}

describe("draft", () => {
  it("scraps 1 and draws 2 (net +1)", () => {
    const s = newGame(["A", "B"], catalog, rules, 2);
    const before = s.players[0].hand.length;
    applyDraft(s, s.players[0].hand[0].instId);
    expect(s.players[0].hand.length).toBe(before - 1 + 2);
    expect(s.action).toBe("drafted");
  });
  it("cannot draft twice in a turn", () => {
    const s = newGame(["A", "B"], catalog, rules, 2);
    applyDraft(s, s.players[0].hand[0].instId);
    expect(canDraft(s)).toBe(false);
  });
  it("cannot build before drafting", () => {
    const s = newGame(["A", "B"], catalog, rules, 2);
    expect(canBuild(s, "appetizer")).toBe(false);
  });
});

describe("build", () => {
  it("round 1 cannot build (buildFromRound=2)", () => {
    const s = newGame(["A", "B"], catalog, rules, 2);
    draft(s, 0);
    expect(canBuild(s, "appetizer")).toBe(false);
  });
  it("round 2 can build a 3-card dish with a hand secret", () => {
    const s = newGame(["A", "B"], catalog, rules, 2);
    draft(s, 0);
    endTurn(s); // -> B round1
    draft(s, 1);
    endTurn(s); // -> A round2
    draft(s, 0);
    expect(canBuild(s, "appetizer")).toBe(true);
    const hand = s.players[0].hand;
    const dishCards = hand.slice(0, 3).map((c) => c.instId);
    const secret = hand[3];
    applyBuild(s, { course: "appetizer", cardInstIds: dishCards, secretSource: "hand", secretInstId: secret.instId });
    expect(s.players[0].dishes).toHaveLength(1);
    expect(s.players[0].dishes[0].course).toBe("appetizer");
    expect(s.players[0].dishes[0].secretCardId).toBe(secret.cardId);
    expect(s.action).toBe("built");
  });
  it("cannot build the same course twice", () => {
    const s = newGame(["A", "B"], catalog, rules, 2);
    draft(s, 0); endTurn(s); draft(s, 1); endTurn(s); draft(s, 0);
    const hand = s.players[0].hand;
    applyBuild(s, { course: "appetizer", cardInstIds: hand.slice(0, 3).map((c) => c.instId), secretSource: "hand", secretInstId: hand[3].instId });
    endTurn(s); // B round2
    draft(s, 1); endTurn(s); // A round3
    draft(s, 0);
    expect(canBuild(s, "appetizer")).toBe(false);
    expect(canBuild(s, "main")).toBe(true);
  });
  it("rejects a dish with fewer than minDishCards", () => {
    const s = newGame(["A", "B"], catalog, rules, 2);
    draft(s, 0); endTurn(s); draft(s, 1); endTurn(s); draft(s, 0);
    const hand = s.players[0].hand;
    expect(() => applyBuild(s, { course: "appetizer", cardInstIds: hand.slice(0, 2).map((c) => c.instId), secretSource: "hand", secretInstId: hand[2].instId })).toThrow();
  });
  it("blind secret draws from the deck", () => {
    const s = newGame(["A", "B"], catalog, rules, 2);
    draft(s, 0); endTurn(s); draft(s, 1); endTurn(s); draft(s, 0);
    const deckBefore = s.deck.length;
    const hand = s.players[0].hand;
    applyBuild(s, { course: "appetizer", cardInstIds: hand.slice(0, 3).map((c) => c.instId), secretSource: "deck" });
    expect(s.deck.length).toBe(deckBefore - 1);
    expect(s.players[0].dishes[0].secretCardId).toBeTruthy();
  });
});

describe("scoring", () => {
  it("secret matching the dish category applies -5", () => {
    const s = newGame(["A", "B"], catalog, rules, 2);
    // force a controlled dish: 3 meat cards + meat secret
    const meatHand = catalog.filter((c) => c.categories.includes("meat")).slice(0, 4);
    const inst = (cid: string) => ({ instId: cid + "#x", cardId: cid });
    s.players[0].hand = meatHand.map((c) => inst(c.id));
    s.players[0].dishes.push({ id: "d1", byPid: 0, course: "appetizer", cardIds: meatHand.slice(0, 3).map((c) => c.id), secretCardId: meatHand[3].id, chip: null });
    const [a] = scoreGame(s);
    const dish = a.dishes[0];
    expect(dish.secretPenalty).toBe(-5);
  });
  it("non-matching secret is safe", () => {
    const s = newGame(["A", "B"], catalog, rules, 2);
    const meat = catalog.filter((c) => c.categories.includes("meat")).slice(0, 3);
    const fruit = catalog.find((c) => c.categories.includes("fruit"))!;
    const inst = (cid: string) => ({ instId: cid + "#x", cardId: cid });
    s.players[0].hand = [...meat, fruit].map((c) => inst(c.id));
    s.players[0].dishes.push({ id: "d1", byPid: 0, course: "appetizer", cardIds: meat.map((c) => c.id), secretCardId: fruit.id, chip: null });
    const [a] = scoreGame(s);
    expect(a.dishes[0].secretPenalty).toBe(0);
  });
  it("theme chip: +5 for exact ingredient, +3 for category only (no stack)", () => {
    const meat = catalog.filter((c) => c.categories.includes("meat"));
    const exact = meat[0];
    const otherMeat = meat[1];
    const fruit = catalog.find((c) => c.categories.includes("fruit"))!;

    // exact match: two meat cards, chip exact = exact.id
    const s = newGame(["A", "B"], catalog, rules, 2);
    s.players[0].dishes.push({
      id: "d1", byPid: 0, course: "appetizer",
      cardIds: [exact.id, otherMeat.id], secretCardId: fruit.id,
      chip: { ingredientId: exact.id, category: "meat" },
    });
    const [a] = scoreGame(s);
    expect(a.dishes[0].subtotal).toBe(2 * 1 + 5); // 2 base + 5 exact, no +3 stack

    // category only: chip exact not present, but a meat card is
    const s2 = newGame(["A", "B"], catalog, rules, 2);
    s2.players[0].dishes.push({
      id: "d2", byPid: 0, course: "appetizer",
      cardIds: [otherMeat.id], secretCardId: fruit.id,
      chip: { ingredientId: exact.id, category: "meat" },
    });
    const [b] = scoreGame(s2);
    expect(b.dishes[0].subtotal).toBe(1 + 3);
  });
});

describe("privacy (view)", () => {
  it("a player's view exposes only that player's own hand, never another's", () => {
    const s = newGame(["A", "B"], catalog, rules, 3);
    draft(s, 0); // A's turn
    const va = view(s, 0);
    // A sees their own hand...
    expect(va.hand.map((h) => h.instId).sort()).toEqual(
      s.players[0].hand.map((c) => c.instId).sort(),
    );
    // ...and no per-player object carries a `hand` array (only a count).
    expect(va.players.every((p) => !("hand" in (p as any)))).toBe(true);
    // A's own `hand` must contain exactly A's cards — never B's.
    const aInstIds = new Set(s.players[0].hand.map((c) => c.instId));
    for (const h of va.hand) expect(aInstIds.has(h.instId)).toBe(true);
  });
  it("deck contents and secret identities are never in any view", () => {
    const s = newGame(["A", "B"], catalog, rules, 3);
    draft(s, 0); endTurn(s); draft(s, 1); endTurn(s); draft(s, 0);
    const hand = s.players[0].hand;
    applyBuild(s, { course: "appetizer", cardInstIds: hand.slice(0, 3).map((c) => c.instId), secretSource: "hand", secretInstId: hand[3].instId });
    const v = view(s, 0);
    // dishes expose a `hasSecret` flag but never the secret's identity
    expect(v.players.flatMap((p) => p.dishes).every((d) => !("secretCardId" in (d as any)))).toBe(true);
    // deck is only a count, never the cards
    const vStr = JSON.stringify(v);
    expect(vStr.includes("\"deck\"")).toBe(false);
    expect(vStr.includes("secretCardId")).toBe(false);
  });
});

describe("full game", () => {
  it("a 100-game random-bot sim completes and stays within card bounds", () => {
    let totalTurns = 0;
    for (let i = 0; i < 100; i++) {
      const s = playRandomGame(["A", "B", "C"], rules, 1000 + i);
      expect(s.phase).toBe("done");
      // every card accounted for: hands + dishes (cards + secret) + deck + discard = 400
      // (theme chips live outside the deck, so they are not counted here)
      let accounted = 0;
      for (const p of s.players) {
        accounted += p.hand.length;
        for (const d of p.dishes) accounted += d.cardIds.length + 1; // +1 secret
      }
      accounted += s.deck.length + s.discard.length;
      expect(accounted).toBe(400);
      totalTurns++;
    }
    expect(totalTurns).toBe(100);
  });
});

describe("AI opponents", () => {
  it("playAIGame completes to 'done' for 2–8 players and stays within card bounds", () => {
    for (let n = 2; n <= 8; n++) {
      const s = playAIGame(Array.from({ length: n }, (_, i) => `AI${i}`), rules, 7);
      expect(s.phase).toBe("done");
      let accounted = 0;
      for (const p of s.players) {
        accounted += p.hand.length;
        for (const d of p.dishes) accounted += d.cardIds.length + 1;
      }
      accounted += s.deck.length + s.discard.length;
      expect(accounted).toBe(400);
    }
  });

  it("AI games are deterministic for a given seed", () => {
    const a = playAIGame(["A", "B", "C"], rules, 99);
    const b = playAIGame(["A", "B", "C"], rules, 99);
    const sa = scoreGame(a).map((p) => p.total);
    const sb = scoreGame(b).map((p) => p.total);
    expect(sa).toEqual(sb);
  });

  it("AI builds dishes and exercises every course over a 10-round game", () => {
    const s = playAIGame(["A", "B"], rules, 11);
    // every course is cooked by someone (the meal themes are actually pursued)
    const builtCourses = new Set(s.players.flatMap((p) => p.dishes.map((d) => d.course)));
    expect(builtCourses).toEqual(new Set(COURSES));
    // the AI actually builds — each player completes at least one dish on average
    expect(s.players.reduce((n, p) => n + p.dishes.length, 0)).toBeGreaterThanOrEqual(s.players.length);
  });

  it("AI draft/build decisions are always legal", () => {
    const s = newGame(["A", "B"], catalog, rules, 5, [true, true]);
    let guard = 0;
    while (s.phase === "playing") {
      const pid = s.current;
      if (canDraft(s)) {
        const scrap = aiChooseDraftScrap(s, pid);
        const handIds = s.players[pid].hand.map((c) => c.instId);
        expect(handIds).toContain(scrap);
        applyDraft(s, scrap);
      }
      if (s.round >= s.rules.buildFromRound) {
        const build = aiChooseBuild(s, pid);
        if (build) {
          const handIds = new Set(s.players[pid].hand.map((c) => c.instId));
          expect(build.cardInstIds.length).toBeGreaterThanOrEqual(s.rules.minDishCards);
          expect(new Set(build.cardInstIds).size).toBe(build.cardInstIds.length);
          for (const id of build.cardInstIds) expect(handIds.has(id)).toBe(true);
          expect(s.players[pid].dishes.some((d) => d.course === build.course)).toBe(false);
        }
      }
      endTurn(s);
      if (++guard > 10000) throw new Error("did not terminate");
    }
  });

  it("AI games are deterministic for a given seed (re-run sanity)", () => {
    const a = playAIGame(["A", "B", "C", "D"], rules, 2024);
    const b = playAIGame(["A", "B", "C", "D"], rules, 2024);
    expect(scoreGame(a).map((p) => p.total)).toEqual(scoreGame(b).map((p) => p.total));
  });

  it("newGame assigns an AI style per seat (default balanced)", () => {
    const s = newGame(["A", "B", "C"], catalog, rules, 3, [true, false, true], ["aggressive", "balanced", "random"]);
    expect(s.players[0].aiStyle).toBe("aggressive");
    expect(s.players[1].aiStyle).toBe("balanced"); // human seat ignores the style arg
    expect(s.players[2].aiStyle).toBe("random");
  });

  it("every AI style can drive a full game to completion without crashing", () => {
    for (const style of AI_STYLES) {
      const styles: AIStyle[] = [style, style, "balanced"];
      const s = playAIGame(["A", "B", "C"], rules, 1234, styles);
      expect(s.phase).toBe("done");
      expect(s.players.every((p) => p.dishes.length > 0)).toBe(true);
    }
  });

  it("random-style CPU scrap returns a valid hand card", () => {
    const mk = (style: AIStyle) =>
      newGame(["A", "B"], catalog, rules, 5, [true, true], [style, style]);
    const b = mk("random");
    b.players[0].hand = [
      { instId: "x1", cardId: catalog[0].id },
      { instId: "x2", cardId: catalog[1].id },
      { instId: "x3", cardId: catalog[2].id },
    ];
    const randomScrap = aiChooseDraftScrap(b, 0);
    expect(b.players[0].hand.map((i) => i.instId)).toContain(randomScrap);
  });

  it("first player to finish the 3-course menu triggers exactly one more round", () => {
    const s = newGame(["A", "B"], catalog, rules, 5, [false, true]);
    s.round = rules.buildFromRound; // allow building
    const p0 = s.players[0];
    const buildCourse = (course: "appetizer" | "main" | "dessert") => {
      s.action = "drafted"; // simulate having drafted this turn
      p0.hand = ["a", "b", "c", "d"].map((t) => ({ instId: `${course}-${t}`, cardId: catalog[0].id }));
      applyBuild(s, { course, cardInstIds: p0.hand.slice(0, 3).map((i) => i.instId), secretSource: "deck" });
    };
    buildCourse("appetizer");
    buildCourse("main");
    expect(s.menuCompleted).toBe(false); // not yet — only 2 of 3 courses
    buildCourse("dessert");
    expect(s.menuCompleted).toBe(true);
    expect(s.finalRound).toBe(s.round + 1); // exactly one more round
    // play the rest of the game out — each turn drafts (minimum) then ends
    let guard = 0;
    while (s.phase === "playing" && guard++ < 200) {
      if (canDraft(s)) applyDraft(s, s.players[s.current].hand[0].instId);
      endTurn(s);
    }
    expect(s.phase).toBe("done");
    // the final round that was actually played equals finalRound, then it rolled over
    expect(s.round).toBe(s.finalRound + 1);
  });
});
