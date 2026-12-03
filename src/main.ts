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
import { COLORS, contrast, categoryIcon } from "./theme";

const W = 960;
const H = 640;

// App typeface (Black Chancery, self-hosted in public/fonts). Emoji icons need an
// emoji-capable family so they render regardless of the display font.
const FONT = `"Black Chancery", "Times New Roman", serif`;
const EMOJI_FONT = `"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", system-ui`;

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
    style: { fill: color, fontSize: size, fontFamily: FONT, fontWeight: "600" },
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
    style: { fill: enabled ? "#f5f5f5" : "#999", fontSize: 15, fontFamily: FONT, fontWeight: "700" },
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

// Neon playing-card style (dark face + hue-tinted glow). Hue comes from the
// card's category color so "keep hue for color codes" is preserved.
const CARD_FACE = 0x0f1216; // dark card face
const CARD_FACE_EDGE = 0x2a2f3a;

// Card sizes. Real playing cards are ~2.5"×3.5" (ratio ≈ 1.4, taller than wide).
const HAND_W = 100;
const HAND_H = 140; // ratio 1.4
const SET_W = 84;
const SET_H = 118; // ratio 1.40
const DISH_W = 50;
const DISH_H = 70; // ratio 1.40

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}
interface AnimCard {
  glow: Graphics;
  linesG: Graphics;
  particlesG: Graphics;
  color: number;
  phase: number;
  particles: Particle[];
  w: number;
  h: number;
  hover: boolean;
  flash: number;
}
let cards: AnimCard[] = [];

// Dark face + soft hue glow + a pulse, with particles and flowing lines clipped
// to the card. Registered so the ticker can animate it.
function makeNeonCard(x: number, y: number, w: number, h: number, color: number, opts: { onClick?: () => void } = {}) {
  const c = new Container();
  c.x = x;
  c.y = y;

  const face = new Graphics();
  face.roundRect(0, 0, w, h, 10).fill({ color: CARD_FACE }).stroke({ width: 1, color: CARD_FACE_EDGE });
  const glow = new Graphics();
  glow.roundRect(0, 0, w, h, 10).stroke({ width: 8, color, alpha: 0.3 });
  const border = new Graphics();
  border.roundRect(0, 0, w, h, 10).stroke({ width: 2, color, alpha: 1 });
  const linesG = new Graphics();
  const particlesG = new Graphics();
  const maskG = new Graphics();
  maskG.roundRect(0, 0, w, h, 10).fill(0xffffff);

  c.addChild(face, glow, linesG, particlesG, maskG, border);
  linesG.mask = maskG;
  particlesG.mask = maskG;

  const a: AnimCard = {
    glow,
    linesG,
    particlesG,
    color,
    phase: Math.random() * Math.PI * 2,
    particles: [],
    w,
    h,
    hover: false,
    flash: 0,
  };
  for (let i = 0; i < 10; i++) {
    a.particles.push({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 0.5,
      vy: (Math.random() - 0.5) * 0.5,
      size: Math.random() * 1.8 + 0.6,
      alpha: Math.random() * 0.4 + 0.1,
    });
  }
  cards.push(a);

  if (opts.onClick) {
    c.eventMode = "static";
    c.cursor = "pointer";
    c.on("pointerover", () => (a.hover = true));
    c.on("pointerout", () => (a.hover = false));
    c.on("pointertap", () => {
      a.flash = 0.9;
      opts.onClick!();
    });
  }
  return c;
}

function animateCard(a: AnimCard, t: number) {
  const pulse = 0.22 + 0.12 * Math.sin(t * 0.003 + a.phase);
  a.glow.alpha = Math.min(1, pulse * (a.hover ? 1.9 : 1) + a.flash);
  if (a.flash > 0.001) a.flash *= 0.9;
  else a.flash = 0;

  a.particlesG.clear();
  for (const p of a.particles) {
    p.x += p.vx;
    p.y += p.vy;
    if (p.x < 0) p.x += a.w;
    if (p.x > a.w) p.x -= a.w;
    if (p.y < 0) p.y += a.h;
    if (p.y > a.h) p.y -= a.h;
    a.particlesG.circle(p.x, p.y, p.size).fill({ color: 0xffffff, alpha: p.alpha });
  }

  a.linesG.clear();
  for (let l = 0; l < 2; l++) {
    const baseY = a.h * (0.32 + l * 0.26);
    a.linesG.moveTo(0, baseY);
    const steps = 6;
    for (let i = 1; i <= steps; i++) {
      const px = (i / steps) * a.w;
      const py = baseY + Math.sin(t * 0.002 + a.phase + i * 0.7 + l) * 7;
      a.linesG.lineTo(px, py);
    }
  }
  a.linesG.stroke({ width: 1.2, color: a.color, alpha: 0.18 });
}

// Uniform face-down back (identity hidden until scoring). Neon cyan so it reads
// as "a secret card" but never reveals which.
function drawBackFace(x: number, y: number, w: number, h: number, onClick?: () => void) {
  const c = makeNeonCard(x, y, w, h, 0x00ccff, { onClick });
  const content = new Container();
  const d = new Graphics();
  d.moveTo(w / 2, h * 0.26)
    .lineTo(w * 0.64, h / 2)
    .lineTo(w / 2, h * 0.74)
    .lineTo(w * 0.36, h / 2)
    .closePath()
    .stroke({ width: 1.5, color: 0x00ccff, alpha: 0.6 });
  const t = new Text({
    text: "cooKING",
    style: { fill: "#7fe9ff", fontSize: Math.max(10, h * 0.18), fontFamily: FONT, fontStyle: "italic", fontWeight: "700" },
  });
  t.anchor.set(0.5);
  t.x = w / 2;
  t.y = h / 2;
  content.addChild(d, t);
  c.addChild(content);
  return c;
}

type CardLike = { type: keyof typeof COLORS.type; name: string; categories: string[] };

function drawCardFace(
  x: number,
  y: number,
  w: number,
  h: number,
  cardId: string,
  catalog: Record<string, CardLike>,
  opts: { back?: boolean; outline?: string; onClick?: () => void } = {},
) {
  if (opts.back) return drawBackFace(x, y, w, h, opts.onClick);

  const card = catalog[cardId];
  const cat = card.categories[0];
  const catColor = (cat && COLORS.category[cat]) || "#999999";
  const catColorNum = hex(catColor);
  const catInitial = (cat ? cat[0] : "?").toUpperCase();

  const c = makeNeonCard(x, y, w, h, catColorNum, { onClick: opts.onClick });
  const content = new Container();

  // corner index (top-left): suit initial + short name — like a real card rank
  const shortName = card.name.split(" ")[0];
  const suit = new Text({ text: catInitial, style: { fill: catColor, fontSize: Math.max(12, Math.min(20, h * 0.34)), fontFamily: FONT, fontWeight: "800" } });
  suit.x = 7;
  suit.y = 5;
  const nm = new Text({ text: shortName, style: { fill: "#cfd2da", fontSize: Math.max(8, Math.min(11, h * 0.16)), fontFamily: FONT, fontWeight: "700" } });
  nm.x = 7;
  nm.y = 5 + suit.height + 1;
  content.addChild(suit, nm);

  // center icon — the category's food symbol, in a neon ring (skip on tiny cards)
  if (h >= 46) {
    const iconSize = Math.min(w, h) * 0.5;
    const py = h * 0.4;
    const ring = new Graphics();
    ring.circle(w / 2, py, iconSize * 0.62).stroke({ width: 1.5, color: catColorNum, alpha: 0.5 });
    const icon = new Text({ text: categoryIcon(cat), style: { fontSize: iconSize, fontFamily: EMOJI_FONT } });
    icon.anchor.set(0.5);
    icon.x = w / 2;
    icon.y = py;
    content.addChild(ring, icon);
  }

  // full name anchored to the BOTTOM so it can never overlap the top index
  const nameFs = Math.max(9, Math.min(14, w * 0.13, h * 0.22));
  const name = new Text({
    text: card.name,
    style: { fill: "#eef0f4", fontSize: nameFs, fontFamily: FONT, fontWeight: "700", wordWrap: true, wordWrapWidth: w - 10, align: "center" },
  });
  name.anchor.set(0.5, 1);
  name.x = w / 2;
  name.y = h - 6;
  content.addChild(name);

  if (opts.outline) {
    const o = new Graphics();
    o.roundRect(0, 0, w, h, 10).stroke({ width: 3, color: hex(opts.outline) });
    content.addChild(o);
  }

  c.addChild(content);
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

  // settings row (meal theme) — normal playing-card size
  root.addChild(label(20, 58, "Settings (meal theme):", 14, "#f7dc6f"));
  v.settings.forEach((c, i) => root.addChild(drawCardFace(20 + i * (SET_W + 8), 76, SET_W, SET_H, c.id, s.catalog as any)));

  // table of public dishes (hidden during build to make room for controls)
  const tableY = 200;
  if (!buildMode) {
    root.addChild(label(20, tableY - 4, "Table", 16));
    COURSES.forEach((course, ci) => {
      const zx = 20 + ci * 310;
      root.addChild(label(zx, tableY + 16, course, 14, "#cfcfcf"));
      let dy = tableY + 36;
      v.players.forEach((p) => {
        const dish = p.dishes.find((d) => d.course === course);
        if (!dish) return;
        root.addChild(label(zx, dy, p.name + ":", 12, "#aaddaa"));
        dish.cards.forEach((c, k) => {
          root.addChild(drawCardFace(zx + 4 + k * (DISH_W + 4), dy + 14, DISH_W, DISH_H, c.id, s.catalog as any));
        });
        // face-down secret marker (uniform back — identity hidden until scoring)
        root.addChild(drawBackFace(zx + 4 + dish.cards.length * (DISH_W + 4) + 4, dy + 14, DISH_W, DISH_H));
        dy += 78;
      });
    });
  }

  // instruction / phase area
  const instY = buildMode ? 200 : 402;
  if (buildMode) {
    renderBuildControls(instY);
  } else if (v.action === "none") {
    root.addChild(label(20, instY, "1) DRAFT — tap one card in your hand to SCRAP (then draw 2).", 16, "#f7dc6f"));
  } else if (v.action === "drafted") {
    const canAny = v.canBuildCourses.length > 0;
    root.addChild(label(20, instY, canAny ? "2) BUILD — make a dish, or just end your turn." : "Draft done. End your turn.", 16, "#f7dc6f"));
    if (canAny) root.addChild(button(20, instY + 24, 150, 44, "Build a dish", () => { buildMode = true; render(); }, { fill: "#b87333" }));
    root.addChild(button(220, instY + 24, 150, 44, "End turn", () => endTurnNow()));
  } else {
    root.addChild(label(20, instY, "Dish built! End your turn.", 16, "#f7dc6f"));
    root.addChild(button(20, instY + 24, 150, 44, "End turn", () => endTurnNow()));
  }

  // hand (only current player's — privacy) — anchored to the bottom, normal card size
  root.addChild(label(20, H - HAND_H - 26, buildMode ? "Your hand (tap to add to dish / set secret):" : "Your hand:", 14, "#cfcfcf"));
  const handY = H - HAND_H - 14;
  const gap = 8;
  const step = Math.min(HAND_W + gap, (W - 40) / Math.max(1, v.hand.length));
  const cw = Math.min(HAND_W, step - gap);
  const ch = Math.round(cw * 1.4);
  v.hand.forEach((c, i) => {
    const x = 20 + i * step;
    const isDish = selectedDish.has(c.instId);
    const isSecret = secretInstId === c.instId;
    const outline = isSecret ? "#d81b60" : isDish ? "#4fc3f7" : undefined;
    root.addChild(
      drawCardFace(x, handY, cw, ch, c.id, s.catalog as any, {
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
  cards.length = 0; // ticker only animates cards from the current screen
  if (screen === "start") return renderStart();
  if (screen === "verdict") return renderVerdict();
  if (passGate) return renderPassGate();
  return renderGame();
}

// Ensure the self-hosted font is ready before the first text is drawn, so PixiJS
// measures/rasterizes with Black Chancery rather than the fallback.
async function loadFonts() {
  try {
    if (typeof document !== "undefined" && (document as any).fonts?.load) {
      await (document as any).fonts.load('20px "Black Chancery"');
      await (document as any).fonts.ready;
    }
  } catch {
    /* fall back to serif */
  }
}

async function boot() {
  app = new Application();
  await app.init({ width: W, height: H, background: hex(COLORS.special.table_felt), antialias: true });
  const host = document.getElementById("app")!;
  host.appendChild(app.canvas);
  root = new Container();
  app.stage.addChild(root);
  app.ticker.add(() => {
    const t = performance.now();
    for (const a of cards) animateCard(a, t);
  });
  await loadFonts();
  render();
}

boot();
