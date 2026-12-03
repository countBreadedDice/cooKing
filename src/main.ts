/**
 * cooKING v2 — PixiJS hotseat UI (placeholder art).
 *
 * The renderer only ever reads `view(state, current)` for the *current* seat and
 * shows a "pass the device" gate between turns, so no player sees another hand.
 * All game colors come from data/config.json (via theme.ts).
 */
import { Application, Container, Graphics, Text } from "pixi.js";
import {
  newGame,
  view,
  applyDraft,
  applyBuild,
  endTurn,
  canBuild,
  scoreGame,
  loadCatalog,
  loadRules,
  COURSES,
  type GameState,
  type Course,
} from "./engine";
import { COLORS, contrast } from "./theme";

const W = 960;
const H = 640;

let app: Application;
let root: Container;
let state: GameState | null = null;

// UI / interaction state (per device session, not part of the game state)
type Screen = "start" | "game" | "verdict";
let screen: Screen = "start";
let passGate = false; // hide the next player's hand until tapped
let numPlayers = 2;

// build-mode selection
let buildMode = false;
let pickingSecret = false;
let selectedDish = new Set<string>();
let selectedCourse: Course | null = null;
let secretFromDeck = false;
let secretInstId: string | null = null;

function hex(s: string): number {
  return parseInt(s.replace("#", ""), 16);
}

function freshUI() {
  buildMode = false;
  pickingSecret = false;
  selectedDish = new Set();
  selectedCourse = null;
  secretFromDeck = false;
  secretInstId = null;
}

function clear() {
  root.removeChildren().forEach((c) => c.destroy({ children: true }));
}

function label(x: number, y: number, text: string, size = 16, color = "#f5f5f5") {
  const t = new Text({
    text,
    style: { fill: color, fontSize: size, fontFamily: "system-ui", fontWeight: "600" },
  });
  t.x = x;
  t.y = y;
  return t;
}

function button(
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  onClick: () => void,
  opts: { fill?: string; enabled?: boolean } = {},
) {
  const enabled = opts.enabled ?? true;
  const fill = enabled ? opts.fill ?? "#2e7d52" : "#444";
  const g = new Graphics();
  g.roundRect(0, 0, w, h, 8).fill(hex(fill)).stroke({ width: 2, color: hex("#0c1f15") });
  g.x = x;
  g.y = y;
  const t = new Text({
    text,
    style: { fill: enabled ? "#f5f5f5" : "#999", fontSize: 15, fontFamily: "system-ui", fontWeight: "700" },
  });
  t.anchor.set(0.5);
  t.x = x + w / 2;
  t.y = y + h / 2;
  if (enabled) {
    g.eventMode = "static";
    g.cursor = "pointer";
    g.on("pointertap", onClick);
  }
  const c = new Container();
  c.addChild(g, t);
  return c;
}

function drawCardFace(
  x: number,
  y: number,
  w: number,
  h: number,
  cardId: string,
  catalog: Record<string, { type: keyof typeof COLORS.type; name: string; categories: string[] }>,
  opts: { back?: boolean; outline?: string; onClick?: () => void } = {},
) {
  const g = new Graphics();
  if (opts.back) {
    g.roundRect(0, 0, w, h, 8).fill(hex(COLORS.special.card_back)).stroke({ width: 2, color: hex("#0c1f15") });
    const t = new Text({ text: "cooKING", style: { fill: "#cbb88a", fontSize: 12, fontFamily: "system-ui", fontStyle: "italic" } });
    t.anchor.set(0.5);
    t.x = x + w / 2;
    t.y = y + h / 2;
    g.x = x;
    g.y = y;
    const c = new Container();
    c.addChild(g, t);
    return c;
  }
  const card = catalog[cardId];
  const typeColor = COLORS.type[card.type] ?? "#cccccc";
  const cat = card.categories[0];
  const catColor = (cat && COLORS.category[cat]) || "#999999";
  g.roundRect(0, 0, w, h, 8).fill(hex(typeColor)).stroke({ width: opts.outline ? 3 : 2, color: hex(opts.outline ?? "#0c1f15") });
  // category chip
  const chip = new Graphics();
  chip.roundRect(6, 6, w - 12, 16, 4).fill(hex(catColor));
  const catText = new Text({ text: cat ?? "", style: { fill: contrast(catColor), fontSize: 11, fontFamily: "system-ui", fontWeight: "700" } });
  catText.anchor.set(0.5);
  catText.x = w / 2;
  catText.y = 14;
  const name = new Text({ text: card.name, style: { fill: contrast(typeColor), fontSize: 13, fontFamily: "system-ui", fontWeight: "700", wordWrap: true, wordWrapWidth: w - 12, align: "center" } });
  name.anchor.set(0.5);
  name.x = w / 2;
  name.y = h / 2 + 6;
  g.x = x;
  g.y = y;
  const c = new Container();
  c.addChild(g, chip, catText, name);
  if (opts.onClick) {
    g.eventMode = "static";
    g.cursor = "pointer";
    g.on("pointertap", opts.onClick);
  }
  return c;
}

// ---------------------------------------------------------------------------
// Start screen
// ---------------------------------------------------------------------------
function renderStart() {
  clear();
  root.addChild(label(W / 2 - 120, 90, "cooKING — draft & build", 30));
  root.addChild(label(W / 2 - 200, 150, "How many chefs at the table?", 18));
  const row = new Container();
  for (let n = 2; n <= 8; n++) {
    const b = button(140 + (n - 2) * 100, 200, 80, 50, String(n), () => {
      numPlayers = n;
      renderStart();
    }, { fill: n === numPlayers ? "#b87333" : "#2e7d52" });
    row.addChild(b);
  }
  root.addChild(row);
  root.addChild(
    button(W / 2 - 90, 300, 180, 56, "Start cooking", () => startGame(numPlayers), { fill: "#b87333" }),
  );
  root.addChild(label(W / 2 - 230, 400, "Rules: 3 Settings cards set the meal. Each turn draft (scrap 1, draw 2),", 13, "#cfcfcf"));
  root.addChild(label(W / 2 - 230, 420, "then (from round 2) build a dish of 3+ cards for a course and add a face-down", 13, "#cfcfcf"));
  root.addChild(label(W / 2 - 230, 440, "secret. If the secret matches your dish at scoring, you lose 5 points.", 13, "#cfcfcf"));
}

function startGame(n: number) {
  state = newGame(
    Array.from({ length: n }, (_, i) => `Player ${i + 1}`),
    loadCatalog(),
    loadRules(),
    1,
  );
  freshUI();
  passGate = false;
  screen = "game";
  render();
}

// ---------------------------------------------------------------------------
// Game screen
// ---------------------------------------------------------------------------
function renderPassGate() {
  clear();
  const v = view(state!, state!.current);
  root.addChild(label(W / 2 - 200, H / 2 - 60, `Pass the device to ${v.players[v.current].name}`, 26));
  root.addChild(label(W / 2 - 150, H / 2 - 20, "Tap to take your turn.", 18, "#cfcfcf"));
  root.addChild(
    button(W / 2 - 90, H / 2 + 20, 180, 56, "I'm ready", () => {
      passGate = false;
      render();
    }, { fill: "#b87333" }),
  );
}

function renderGame() {
  clear();
  const s = state!;
  const v = view(s, s.current);
  // header
  root.addChild(label(20, 12, `${v.players[v.current].name}'s turn`, 22));
  root.addChild(label(20, 40, `Round ${v.round} / ${v.rounds}`, 14, "#cfcfcf"));
  root.addChild(label(W - 220, 12, `Deck: ${v.deckCount}   Discard: ${v.discardCount}`, 14, "#cfcfcf"));

  // settings row
  root.addChild(label(20, 64, "Settings (meal theme):", 14, "#f7dc6f"));
  v.settings.forEach((c, i) => root.addChild(drawCardFace(20 + i * 92, 84, 84, 70, c.id, s.catalog as any)));

  // course zones (public dishes)
  const zoneY = 168;
  root.addChild(label(20, zoneY - 4, "Table", 16));
  COURSES.forEach((course, ci) => {
    const zx = 20 + ci * 310;
    root.addChild(label(zx, zoneY + 16, course, 14, "#cfcfcf"));
    let dy = zoneY + 36;
    v.players.forEach((p) => {
      const dish = p.dishes.find((d) => d.course === course);
      if (!dish) return;
      root.addChild(label(zx, dy, p.name + ":", 12, "#aaddaa"));
      dish.cards.forEach((c, k) => {
        root.addChild(drawCardFace(zx + 4 + k * 46, dy + 14, 42, 34, c.id, s.catalog as any));
      });
      // face-down secret marker
      const sec = new Graphics();
      sec.roundRect(zx + 4 + dish.cards.length * 46 + 4, dy + 14, 42, 34, 6).fill(hex(COLORS.special.secret_face_down)).stroke({ width: 2, color: hex("#0c1f15") });
      root.addChild(sec);
      dy += 56;
    });
  });

  // instruction / phase
  const instY = 430;
  if (v.action === "none") {
    root.addChild(label(20, instY, "1) DRAFT — tap one card in your hand to SCRAP (then draw 2).", 16, "#f7dc6f"));
  } else if (v.action === "drafted") {
    if (!buildMode) {
      const canAny = v.canBuildCourses.length > 0;
      root.addChild(label(20, instY, canAny ? "2) BUILD — make a dish, or just end your turn." : "Draft done. End your turn.", 16, "#f7dc6f"));
      if (canAny) root.addChild(button(20, instY + 24, 150, 44, "Build a dish", () => { buildMode = true; render(); }, { fill: "#b87333" }));
      root.addChild(button(220, instY + 24, 150, 44, "End turn", () => endTurnNow()));
    } else {
      renderBuildControls(instY);
    }
  } else {
    root.addChild(label(20, instY, "Dish built! End your turn.", 16, "#f7dc6f"));
    root.addChild(button(20, instY + 24, 150, 44, "End turn", () => endTurnNow()));
  }

  // hand (only current player's — privacy)
  if (!buildMode) {
    root.addChild(label(20, instY + 80, "Your hand:", 14, "#cfcfcf"));
  } else {
    root.addChild(label(20, instY + 80, "Your hand (tap to add to dish / set secret):", 14, "#cfcfcf"));
  }
  const handY = instY + 100;
  const cardW = 92;
  const gap = 8;
  v.hand.forEach((c, i) => {
    const x = 20 + i * (cardW + gap);
    const isDish = selectedDish.has(c.instId);
    const isSecret = secretInstId === c.instId;
    const outline = isSecret ? "#d81b60" : isDish ? "#4fc3f7" : undefined;
    root.addChild(
      drawCardFace(x, handY, cardW, 78, c.id, s.catalog as any, {
        outline,
        onClick: () => onHandClick(c.instId),
      }),
    );
  });

  if (buildMode) {
    // exit build mode
    root.addChild(button(W - 170, instY, 150, 40, "Cancel build", () => { freshUI(); render(); }, { fill: "#7a3b3b" }));
  }
}

function onHandClick(instId: string) {
  const s = state!;
  if (s.action === "none") {
    applyDraft(s, instId);
    freshUI();
    render();
    return;
  }
  if (s.action === "drafted" && buildMode) {
    if (pickingSecret) {
      secretInstId = instId;
      secretFromDeck = false;
      pickingSecret = false;
      selectedDish.delete(instId);
      render();
      return;
    }
    if (secretInstId === instId) return; // can't also be a dish card
    if (selectedDish.has(instId)) selectedDish.delete(instId);
    else selectedDish.add(instId);
    render();
  }
}

function renderBuildControls(instY: number) {
  const s = state!;
  const v = view(s, s.current);
  const min = s.rules.minDishCards;
  // course buttons
  root.addChild(label(20, instY, `Pick a course (${min}+ cards) and a secret, then announce.`, 15, "#f7dc6f"));
  COURSES.forEach((course, i) => {
    const buildable = v.canBuildCourses.includes(course);
    root.addChild(
      button(20 + i * 150, instY + 24, 140, 40, course, () => { selectedCourse = course; render(); }, {
        fill: selectedCourse === course ? "#b87333" : "#2e7d52",
        enabled: buildable,
      }),
    );
  });
  // secret controls
  const sy = instY + 72;
  root.addChild(
    button(20, sy, 200, 40, secretFromDeck ? "Secret: BLIND from deck ✓" : "Secret: blind from deck", () => {
      secretFromDeck = !secretFromDeck;
      if (secretFromDeck) secretInstId = null;
      render();
    }, { fill: "#5a4a2a" }),
  );
  root.addChild(
    button(240, sy, 200, 40, pickingSecret ? "Tap a hand card…" : "Secret: from hand", () => {
      pickingSecret = !pickingSecret;
      secretFromDeck = false;
      render();
    }, { fill: "#5a2a4a" }),
  );
  const secretLabel = secretFromDeck
    ? "Secret = blind draw from deck"
    : secretInstId
      ? `Secret = ${v.hand.find((c) => c.instId === secretInstId)?.name ?? "?"}`
      : "Secret = (not chosen)";
  root.addChild(label(460, sy + 10, secretLabel, 13, "#cfcfcf"));

  // announce
  const ready = Boolean(selectedDish.size >= min && selectedCourse && (secretFromDeck || secretInstId));
  root.addChild(
    button(20, sy + 50, 200, 46, "Announce dish!", () => announceDish(), { fill: "#b87333", enabled: ready }),
  );
  root.addChild(label(240, sy + 64, `Selected: ${selectedDish.size} cards`, 13, "#cfcfcf"));
}

function announceDish() {
  const s = state!;
  if (!selectedCourse) return;
  applyBuild(s, {
    course: selectedCourse,
    cardInstIds: [...selectedDish],
    secretSource: secretFromDeck ? "deck" : "hand",
    secretInstId: secretFromDeck ? undefined : secretInstId ?? undefined,
  });
  freshUI();
  render();
}

function endTurnNow() {
  const s = state!;
  endTurn(s);
  if (s.phase === "done") {
    screen = "verdict";
  } else {
    passGate = true;
  }
  freshUI();
  render();
}

// ---------------------------------------------------------------------------
// Verdict screen
// ---------------------------------------------------------------------------
function renderVerdict() {
  clear();
  const s = state!;
  const scores = scoreGame(s);
  const winner = scores.reduce((a, b) => (b.total > a.total ? b : a));
  root.addChild(label(W / 2 - 120, 20, "The King's Verdict", 28));
  root.addChild(label(W / 2 - 120, 56, `${winner.name} wins with ${winner.total} points!`, 18, "#f7dc6f"));
  let y = 100;
  scores
    .slice()
    .sort((a, b) => b.total - a.total)
    .forEach((sc) => {
      root.addChild(label(20, y, `${sc.name}: ${sc.total} (hand penalty ${sc.handPenalty})`, 16, "#f5f5f5"));
      y += 22;
      sc.dishes.forEach((d) => {
        const dish = s.players[sc.pid].dishes.find((x) => x.course === d.course)!;
        const revealed = s.catalog[dish.secretCardId];
        const secretTxt = d.secretPenalty ? `  [SECRET ${revealed.name} → −5]` : `  [secret ${revealed.name}: safe]`;
        root.addChild(label(40, y, `• ${d.course}: ${d.subtotal} ${secretTxt}`, 13, d.secretPenalty ? "#ff8888" : "#aaddaa"));
        y += 18;
      });
      y += 6;
    });
  root.addChild(button(W / 2 - 90, H - 60, 180, 48, "Play again", () => { screen = "start"; render(); }, { fill: "#b87333" }));
}

// ---------------------------------------------------------------------------
// Render dispatcher
// ---------------------------------------------------------------------------
function render() {
  if (screen === "start") return renderStart();
  if (screen === "verdict") return renderVerdict();
  if (passGate) return renderPassGate();
  return renderGame();
}

async function boot() {
  app = new Application();
  await app.init({ width: W, height: H, background: hex(COLORS.special.table_felt), antialias: true });
  const host = document.getElementById("app")!;
  host.appendChild(app.canvas);
  root = new Container();
  app.stage.addChild(root);
  render();
}

boot();
