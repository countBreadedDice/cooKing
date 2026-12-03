/**
 * cooKING v2 — PixiJS hotseat UI (placeholder art).
 *
 * The renderer only ever reads `view(state, current)` for the *current* seat and
 * shows a "pass the device" gate between turns, so no player sees another hand.
 * All game colors come from data/config.json (via theme.ts).
 */
import { Application, Container, Graphics, Text, Texture, Sprite } from "pixi.js";
import {
  newGame,
  view,
  applyDraft,
  applyBuild,
  startBuild,
  endTurn,
  canBuild,
  canDraft,
  scoreGame,
  aiChooseDraftScrap,
  aiChooseBuild,
  loadCatalog,
  loadRules,
  COURSES,
  AI_STYLES,
  type AIStyle,
  type GameState,
  type Course,
} from "./engine";
import { COLORS, contrast, categoryIcon, EQUIPMENT_ICON } from "./theme";

let W = 960;
let H = 640;

// App typeface (Black Chancery, self-hosted in public/fonts). Emoji icons need an
// emoji-capable family so they render regardless of the display font.
const FONT = `"Black Chancery", "Times New Roman", serif`;
const EMOJI_FONT = `"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", system-ui`;

// On narrow/portrait viewports we switch to horizontal tabs so each section gets
// the full screen instead of fighting for space.
type Tab = "hand" | "meal" | "table" | "build";
let activeTab: Tab = "hand";

let app: Application;
let root: Container;
// Transient animation layer, kept above `root` and never cleared by render() so
// card-move tweens can play on top of the freshly rebuilt board.
let fxLayer: Container;
// Topmost layer for the knife cursor so it floats above everything (board, dialogs).
let cursorLayer: Container;
let state: GameState | null = null;

// UI / interaction state (per device session, not part of the game state)
type Screen = "start" | "game" | "verdict";
let screen: Screen = "start";
let passGate = false; // hide the next player's hand until tapped
let showTutorial = false; // start-menu "How to play" overlay
let numPlayers = 2;
let pendingDiscard: string | null = null; // instId of a hand card awaiting discard confirmation
let lastHandRects: { instId: string; x: number; y: number; w: number; h: number }[] = [];
// which seats are driven by the heuristic AI (true = CPU chef). Default all human
// (classic hotseat); tap a seat on the start screen to make it a CPU chef.
let playerAI: boolean[] = [false, false, false, false, false, false, false, false];
// Per-seat CPU play-style (only used when the matching seat is a CPU). New CPU
// seats auto-cycle through the styles so a multi-CPU table shows variety by default.
let playerStyles: AIStyle[] = ["random", "random", "random", "random", "random", "random", "random", "random"];
// Optional per-seat custom names. null = use the default ("Player N" / "CPU N"),
// numbered within their type so seats read Player 1, Player 2, CPU 1, CPU 2, …
let playerNames: (string | null)[] = [null, null, null, null, null, null, null, null];

// Default name for seat i: humans -> "Player N", CPUs -> "CPU N", numbered per type.
function seatDefaultName(i: number): string {
  let p = 0, c = 0;
  for (let k = 0; k <= i; k++) playerAI[k] ? c++ : p++;
  return playerAI[i] ? `CPU ${c}` : `Player ${p}`;
}

// Effective name for seat i (custom if set, else the default).
function seatName(i: number): string {
  const n = playerNames[i];
  return n && n.trim() ? n.trim() : seatDefaultName(i);
}

// Advance seat i's CPU style to the next one in the roster (wraps around).
function cycleStyle(i: number) {
  const idx = AI_STYLES.indexOf(playerStyles[i]);
  playerStyles[i] = AI_STYLES[(idx + 1) % AI_STYLES.length];
}

// New CPU seats default to the "random" play-style (the user's preferred default).
function defaultStyleForNewCPU(): AIStyle {
  return "random";
}
// when it is a CPU seat's turn we auto-play it with a short "thinking" beat
let aiThinking = false;
let aiStatus = "";

// build-mode selection
let buildMode = false;
let pickingSecret = false;
let selectedDish = new Set<string>();
let selectedCourse: Course | null = null;
let secretFromDeck = false;
let secretInstId: string | null = null;
// Build happens in two clear steps: compose the dish, then — only after it is
// proposed — choose its secret. This keeps the "what is the secret?" question
// from competing with the dish assembly.
let buildStep: "compose" | "secret" = "compose";
// Surfaced when an announce fails, so a thrown engine error isn't silently lost
// inside the button's click handler.
let buildError: string | null = null;
// A transient confirmation banner shown after a dish is successfully served.
let serveToast: { text: string; until: number } | null = null;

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
  buildStep = "compose";
  buildError = null;
}

function clear() {
  root.removeChildren().forEach((c) => c.destroy({ children: true }));
}

function label(x: number, y: number, text: string, size = 16, color = "#f5f5f5", align: "left" | "center" = "left") {
  const t = new Text({
    text,
    style: { fill: color, fontSize: size, fontFamily: FONT, fontWeight: "600" },
  });
  if (align === "center") t.anchor.set(0.5, 0);
  t.x = x;
  t.y = y;
  return t;
}

// Soft radial disc — fakes a radial gradient by stacking translucent ellipses
// (centre accumulates the most layers, so it reads as a glow / shadow).
function softDisc(g: Graphics, cx: number, cy: number, rx: number, ry: number, color: number, maxAlpha: number, steps = 16) {
  for (let i = steps; i >= 1; i--) {
    const t = i / steps;
    g.ellipse(cx, cy, rx * t, ry * t).fill({ color, alpha: maxAlpha / steps });
  }
}

// "Dark culinary neon" atmosphere: a warm near-black base, a soft amber spotlight
// over the centre of the table, two faint coloured bokeh glows for depth, and a
// corner vignette so the table reads as a lit stage in a dark kitchen.
// The backdrop never changes within a screen, so render it once into a texture and
// reuse that texture every frame — a single quad instead of hundreds of gradient
// ellipses. Rebuilt only when the window size changes.
let backdropTex: Texture | null = null;
let backdropW = 0;
let backdropH = 0;

function drawBackdrop() {
  const base = hex(COLORS.special.table_felt);
  const spot = hex(COLORS.special.bg_spot);
  const a1 = hex(COLORS.special.bg_accent_a);
  const a2 = hex(COLORS.special.bg_accent_b);

  if (!backdropTex || backdropW !== W || backdropH !== H) {
    const g = new Graphics();
    g.rect(0, 0, W, H).fill(base);
    // warm spotlight over the table centre
    softDisc(g, W / 2, H * 0.42, Math.max(W, H) * 0.55, Math.max(W, H) * 0.5, spot, 0.13, 14);
    // two subtle coloured bokeh glows for a neon-kitchen depth
    softDisc(g, W * 0.18, H * 0.82, W * 0.5, H * 0.42, a1, 0.07, 13);
    softDisc(g, W * 0.86, H * 0.16, W * 0.46, H * 0.42, a2, 0.07, 13);
    // corner vignette
    const cr = Math.max(W, H) * 0.45;
    for (const [cx, cy] of [[0, 0], [W, 0], [0, H], [W, H]] as [number, number][]) {
      softDisc(g, cx, cy, cr, cr, 0x000000, 0.22, 10);
    }
    backdropTex = app.renderer.generateTexture(g);
    backdropW = W;
    backdropH = H;
    g.destroy();
  }
  const bg = new Sprite(backdropTex);
  bg.eventMode = "none"; // backdrop must never intercept pointer events
  root.addChild(bg);
}

function button(
  x: number,
  y: number,
  w: number,
  h: number,
  text: string,
  onClick: () => void,
  opts: { fill?: string; enabled?: boolean; ghost?: boolean } = {},
) {
  const enabled = opts.enabled ?? true;
  const radius = Math.min(h / 2, 22);
  const baseFill = opts.fill ?? (opts.ghost ? "transparent" : "#2f6f5b");
  const g = new Graphics();
  if (opts.ghost) {
    g.roundRect(0, 0, w, h, radius).stroke({ width: 1.5, color: hex(enabled ? (opts.fill ?? "#cfcfcf") : "#555") });
    if (enabled) g.fill({ color: 0xffffff, alpha: 0.05 });
  } else {
    g.roundRect(0, 0, w, h, radius).fill(hex(enabled ? baseFill : "#3a3a3a"));
  }
  g.x = x;
  g.y = y;
  const txtColor = enabled ? (opts.ghost ? (opts.fill ?? "#e8e8e8") : contrast(baseFill)) : "#9a9a9a";
  const t = new Text({
    text,
    style: { fill: txtColor, fontSize: 15, fontFamily: FONT, fontWeight: "700" },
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
  // base centre (cards scale/lift around their centre for a glassy pop)
  baseCx: number;
  baseCy: number;
  lift: number;
  scaleV: number;
}
let cards: AnimCard[] = [];

// ---------------------------------------------------------------------------
// Card-move animations (discard → discard pile, draw → hand, build → plate).
// These live in `fxLayer` so they survive the per-action clear()/render() rebuild.
// ---------------------------------------------------------------------------
interface FX {
  node: Container;
  x0: number; y0: number; x1: number; y1: number;
  s0: number; s1: number;
  a0: number; a1: number;
  t0: number; dur: number;
}
let fxItems: FX[] = [];

function easeOut(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

// Where the deck / discard / hand / plate sit on screen, so tweens can fly cards
// between them.
function posDeck() { return { x: W - 235, y: 24 }; }
function posDiscard() { return { x: W - 150, y: H - 54 }; }
function posHand() { return { x: W / 2, y: H - HAND_H / 2 - 26 }; }
function posMeal() { return { x: W / 2, y: H * 0.4 }; }

// Spawn a single card that flies from (fx,fy) to (tx,ty), scaling + fading.
function flyCard(cardId: string | null, fx: number, fy: number, tx: number, ty: number, opts: { back?: boolean; dur?: number; delay?: number; alphaEnd?: number; s1?: number } = {}) {
  const w = 72;
  const h = Math.round(HAND_H * 0.72);
  const node = opts.back
    ? drawBackFace(0, 0, w, h)
    : drawCardFace(0, 0, w, h, cardId ?? "", state!.catalog as any);
  node.pivot.set(w / 2, h / 2);
  node.x = fx;
  node.y = fy;
  node.alpha = 0.92;
  fxLayer.addChild(node);
  const now = performance.now();
  fxItems.push({
    node,
    x0: fx, y0: fy, x1: tx, y1: ty,
    s0: 0.62, s1: opts.s1 ?? 1,
    a0: 0.92, a1: opts.alphaEnd ?? 1,
    t0: now + (opts.delay ?? 0),
    dur: opts.dur ?? 440,
  });
}

function tickFx(now: number) {
  for (let i = fxItems.length - 1; i >= 0; i--) {
    const f = fxItems[i];
    const local = now - f.t0;
    if (local < 0) {
      f.node.alpha = f.a0;
      continue;
    }
    const t = Math.min(1, local / f.dur);
    const e = easeOut(t);
    f.node.x = f.x0 + (f.x1 - f.x0) * e;
    f.node.y = f.y0 + (f.y1 - f.y0) * e;
    const s = f.s0 + (f.s1 - f.s0) * e;
    f.node.scale.set(s);
    f.node.alpha = f.a0 + (f.a1 - f.a0) * e;
    if (t >= 1) {
      f.node.destroy({ children: true });
      fxItems.splice(i, 1);
    }
  }
}

function clearFx() {
  for (const f of fxItems) f.node.destroy({ children: true });
  fxItems = [];
  if (fxLayer) fxLayer.removeChildren();
}

// ---------------------------------------------------------------------------
// Knife cursor: a small chef's knife drawn in-engine, following the pointer on the
// topmost layer (above board, dialogs, everything). The system cursor is hidden in
// CSS, so this replaces it entirely. The blade tip is the pivot/hotspot.
// ---------------------------------------------------------------------------
let knife: Container;
let pointerX = -100;
let pointerY = -100;

function makeKnifeCursor(): Container {
  const c = new Container();
  // blade (tip at local 0,0, pointing up)
  const blade = new Graphics();
  blade
    .poly([0, 0, 7, 30, -7, 30])
    .fill({ color: 0xe6ebf0 })
    .poly([0, 2, 4, 28, -4, 28])
    .fill({ color: 0xffffff, alpha: 0.55 }); // shine down the middle
  // bolster (metal collar)
  const bolster = new Graphics();
  bolster.roundRect(-7, 30, 14, 5, 2).fill({ color: 0x9aa3ad });
  // handle
  const handle = new Graphics();
  handle.roundRect(-6, 35, 12, 24, 5).fill({ color: 0x4a2f1c }).stroke({ width: 1, color: 0x2a1a10 });
  // soft drop shadow
  const shadow = new Graphics();
  shadow.poly([0, 0, 7, 30, -7, 30]).fill({ color: 0x000000, alpha: 0.25 });
  shadow.x = 2;
  shadow.y = 3;
  c.addChild(shadow, handle, bolster, blade);
  return c;
}

function updateKnife() {
  if (!knife) return;
  knife.x = pointerX;
  knife.y = pointerY;
  // gentle tilt so it reads as a held knife rather than a static icon
  knife.rotation = -0.32;
}

// Dark face + soft hue glow + a pulse, with particles and flowing lines clipped
// to the card. Registered so the ticker can animate it.
function makeNeonCard(x: number, y: number, w: number, h: number, color: number, opts: { onClick?: () => void } = {}) {
  const c = new Container();
  // pivot at centre so hover scaling pops from the middle, not a corner
  c.pivot.set(w / 2, h / 2);
  c.x = x + w / 2;
  c.y = y + h / 2;

  const face = new Graphics();
  face.roundRect(0, 0, w, h, 12).fill({ color: CARD_FACE }).stroke({ width: 1, color: CARD_FACE_EDGE });
  // top glass sheen
  const sheen = new Graphics();
  sheen.roundRect(0, 0, w, h * 0.5, 12).fill({ color: 0xffffff, alpha: 0.05 });
  const glow = new Graphics();
  glow.roundRect(0, 0, w, h, 12).stroke({ width: 6, color, alpha: 0.22 });
  const border = new Graphics();
  border.roundRect(0, 0, w, h, 12).stroke({ width: 1.5, color, alpha: 0.9 });
  const linesG = new Graphics();
  const particlesG = new Graphics();
  const maskG = new Graphics();
  maskG.roundRect(0, 0, w, h, 12).fill(0xffffff);

  c.addChild(face, sheen, glow, linesG, particlesG, maskG, border);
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
    baseCx: x + w / 2,
    baseCy: y + h / 2,
    lift: 0,
    scaleV: 1,
  };
  cards.push(a);

  if (opts.onClick) {
    c.eventMode = "static";
    c.cursor = "pointer";
    c.on("pointerover", () => {
      a.hover = true;
    });
    c.on("pointerout", () => {
      a.hover = false;
    });
    c.on("pointertap", () => {
      a.flash = 0.9;
      opts.onClick!();
    });
  }
  return c;
}

function animateCard(a: AnimCard, t: number) {
  const pulse = 0.16 + 0.09 * Math.sin(t * 0.003 + a.phase);
  a.glow.alpha = Math.min(1, pulse * (a.hover ? 1.8 : 1) + a.flash);
  if (a.flash > 0.001) a.flash *= 0.9;
  else a.flash = 0;

  const targetLift = a.hover ? 16 : 0;
  const targetScale = a.hover ? 1.06 : 1;
  a.lift += (targetLift - a.lift) * 0.2;
  a.scaleV += (targetScale - a.scaleV) * 0.2;

  const c = a.glow.parent as Container;
  c.x = a.baseCx;
  c.y = a.baseCy - a.lift;
  c.scale.set(a.scaleV);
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
  const isEquip = card.type === "equipment";
  const cat = card.categories[0];
  const catColor = isEquip ? (COLORS.type.equipment || "#b0b6c0") : (cat && COLORS.category[cat]) || "#999999";
  const catColorNum = hex(catColor);
  const catInitial = isEquip ? "EQ" : (cat ? cat[0] : "?").toUpperCase();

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

  // center icon — the category's food symbol (or equipment utensil), in a neon ring
  if (h >= 46) {
    const iconSize = Math.min(w, h) * 0.5;
    const py = h * 0.4;
    const ring = new Graphics();
    ring.circle(w / 2, py, iconSize * 0.62).stroke({ width: 1.5, color: catColorNum, alpha: 0.5 });
    const icon = isEquip ? EQUIPMENT_ICON : categoryIcon(cat);
    // "EQ" is a text badge, not an emoji — render it in the display font
    const iconFont = icon === "EQ" ? FONT : EMOJI_FONT;
    const iconText = new Text({ text: icon, style: { fontSize: iconSize, fontFamily: iconFont, fontWeight: "700" } });
    iconText.anchor.set(0.5);
    iconText.x = w / 2;
    iconText.y = py;
    content.addChild(ring, iconText);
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
  clearFx();
  if (showTutorial) {
    renderTutorial();
    return;
  }
  drawBackdrop();
  root.addChild(label(W / 2, 64, "cooKING — draft & build", 30, "#f5f5f5", "center"));

  // "How to play" tutorial overlay launcher (top-right)
  root.addChild(
    button(W - 150, 22, 130, 40, "How to play", () => {
      showTutorial = true;
      renderStart();
    }, { fill: "#2f6f9b" }),
  );

  // 1) Number of chefs (2–8)
  root.addChild(label(W / 2, 116, "How many chefs at the table?", 18, "#f5f5f5", "center"));
  const bw = 64, bh = 48, step = 76;
  const startX = (W - (7 * bw + 6 * (step - bw))) / 2;
  const row = new Container();
  for (let n = 2; n <= 8; n++) {
    row.addChild(button(startX + (n - 2) * step, 146, bw, bh, String(n), () => {
      // keep custom names/styles for seats that persist; default any new seats
      playerNames = playerNames.slice(0, n).concat(Array(Math.max(0, n - playerNames.length)).fill(null));
      playerStyles = playerStyles.slice(0, n).concat(
        Array(Math.max(0, n - playerStyles.length)).fill("balanced"),
      );
      numPlayers = n;
      renderStart();
    }, { fill: n === numPlayers ? "#b87333" : "#2e7d52" }));
  }
  root.addChild(row);

  // 2) Per-seat You / CPU toggle + renameable name — one block for every seat.
  root.addChild(label(W / 2, 232, "Tap a seat to make it a CPU chef; tap the name to rename it:", 14, "#cfcfcf", "center"));
  const tw = Math.min(140, (W - 60) / numPlayers);
  const gap = 8;
  const totW = numPlayers * tw + (numPlayers - 1) * gap;
  const tx = W / 2 - totW / 2;
  for (let i = 0; i < numPlayers; i++) {
    const isAI = playerAI[i];
    root.addChild(
      button(
        tx + i * (tw + gap),
        262,
        tw,
        44,
        `Seat ${i + 1}: ${isAI ? "CPU" : "You"}`,
        () => {
          playerAI[i] = !playerAI[i];
          // when a seat becomes a CPU, give it a spread-out default style
          if (playerAI[i]) playerStyles[i] = defaultStyleForNewCPU();
          // a custom name that matches the *old* default is just regenerated;
          // any genuinely custom name is kept across the toggle.
          const d = seatDefaultName(i);
          if (playerNames[i] && playerNames[i]!.trim() === d) playerNames[i] = null;
          renderStart();
        },
        { fill: isAI ? "#2f6f9b" : "#2e7d52" },
      ),
    );
    // clickable name chip — opens a prompt to rename this seat (empty = default)
    const nameText = seatName(i);
    const maxChars = Math.max(4, Math.floor(tw / 8));
    const display = (nameText.length > maxChars ? nameText.slice(0, maxChars - 1) + "…" : nameText);
    root.addChild(
      button(
        tx + i * (tw + gap),
        312,
        tw,
        34,
        `✎ ${display}`,
        () => {
          const cur = seatName(i);
          const input = window.prompt(`Rename seat ${i + 1} (${playerAI[i] ? "CPU" : "You"}):`, cur);
          if (input === null) return; // cancelled
          const trimmed = input.trim();
          playerNames[i] = trimmed.length ? trimmed : null;
          renderStart();
        },
        { fill: "#24414f" },
      ),
    );
    // CPU seats get a style selector; human seats just show the rename hint.
    if (isAI) {
      root.addChild(
        button(
          tx + i * (tw + gap),
          350,
          tw,
          34,
          `Style: ${playerStyles[i]}`,
          () => {
            cycleStyle(i);
            renderStart();
          },
          { fill: "#3a2f4a" },
        ),
      );
    } else {
      root.addChild(label(tx + i * (tw + gap) + tw / 2, 350, "tap to rename", 10, "#9fb4c8", "center"));
    }
  }

  // 3) Start
  root.addChild(
    button(W / 2 - 95, 388, 190, 56, "Start cooking", () => startGame(numPlayers), { fill: "#b87333" }),
  );

  // 4) Rules reminder
  const rules = [
    "Rules: 3 theme chips set each course's meal. Each turn draft (scrap 1, draw 2),",
    "then (from round 2) build a dish of 3+ cards for a course and add a face-down",
    "secret. If the secret matches your dish at scoring, you lose 5 points.",
    "CPU chefs cook automatically (heuristic AI); you just watch or pass the device.",
  ];
  rules.forEach((line, i) => root.addChild(label(W / 2, 470 + i * 20, line, 13, "#cfcfcf", "center")));
}

// "How to play" overlay — a static walkthrough launched from the start menu.
function renderTutorial() {
  clear();
  drawBackdrop();
  const dim = new Graphics();
  dim.rect(0, 0, W, H).fill({ color: 0x05080c, alpha: 0.82 });
  root.addChild(dim);

  const pw = Math.min(640, W - 40);
  const ph = Math.min(560, H - 60);
  const px = W / 2 - pw / 2;
  const py = H / 2 - ph / 2;
  const panel = new Graphics();
  panel.roundRect(px, py, pw, ph, 16).fill({ color: 0x13202a, alpha: 0.98 }).stroke({ width: 2, color: 0x3aa17e });
  root.addChild(panel);

  const cx = px + pw / 2;
  const lx = px + 28;
  let y = py + 26;
  const heading = (t: string) => {
    root.addChild(label(lx, y, t, 17, "#f7dc6f"));
    y += 26;
  };
  const line = (t: string, indent = 0, color = "#dfe7ee") => {
    root.addChild(label(lx + indent, y, t, 13.5, color));
    y += 21;
  };

  root.addChild(label(cx, y, "How to play cooKING", 22, "#f5f5f5", "center"));
  y += 38;

  heading("Goal");
  line("Score the most points over the game by building dishes for each of the 3 courses (Starter, Main, Dessert).");

  heading("Setup");
  line("Each course gets 3 theme chips that set what its dish should contain.");

  heading("Your turn (every round, for every player)");
  line("1) DRAFT — tap a hand card to SCRAP it (to discard) and draw 2 new cards. You must draft once.", 8);
  line("2) BUILD (from round 2) — assemble a dish of 3+ cards for a course, then choose a face-down SECRET", 8);
  line("   from your hand or the deck. Tap a card to confirm the scrap.", 8);
  line("3) END TURN — the action button sits just above your hand cards.", 8);

  heading("Secrecy & scoring");
  line("Your secret stays hidden until scoring. If a revealed secret matches its own dish, you lose 5 points.", 8);
  line("Dishes score by how well they match the course's theme chips and card categories.", 8);

  heading("CPU chefs");
  line("Seats set to CPU cook automatically (heuristic AI); you just watch or pass the device.", 8);
  line("Pick a style per CPU on the menu: Balanced, Aggressive (big dishes),", 8);
  line("Conservative (small dishes, keeps a healthy hand), Greedy (chases exact chips), or Random.", 8);

  root.addChild(
    button(W / 2 - 95, py + ph - 56, 190, 44, "Got it — back to menu", () => {
      showTutorial = false;
      renderStart();
    }, { fill: "#b87333" }),
  );
}

function startGame(n: number) {
  const names = Array.from({ length: n }, (_, i) => seatName(i));
  // random seed so the 30-chip pool is drawn differently each game (engine stays
  // pure/seeded — we only pick the seed here at setup time).
  const seed = Math.floor(Math.random() * 0x7fffffff) || 1;
  state = newGame(names, loadCatalog(), loadRules(), seed, playerAI.slice(0, n), playerStyles.slice(0, n));
  freshUI();
  clearFx();
  activeTab = "hand";
  screen = "game";
  beginTurn();
}

// ---------------------------------------------------------------------------
// Game screen
// ---------------------------------------------------------------------------
function renderPassGate() {
  clear();
  drawBackdrop();
  const v = view(state!, state!.current);
  root.addChild(label(W / 2 - 200, H / 2 - 60, `Pass the device to ${v.players[v.current].name}`, 26));
  root.addChild(label(W / 2 - 150, H / 2 - 20, "Tap to take your turn.", 18, "#cfcfcf"));
  if (v.menuCompleted) {
    root.addChild(label(W / 2 - 120, H / 2 + 100, "Final round — after this the menu is scored!", 16, "#f7dc6f", "center"));
  }
  root.addChild(
    button(W / 2 - 90, H / 2 + 20, 180, 56, "I'm ready", () => {
      passGate = false;
      render();
    }, { fill: "#b87333" }),
  );
  drawServeToast();
}

// ---- Plates: the meal sits on plates in the centre of the table ----

// A single theme-chip badge shown under a plate, styled as a little Post-it /
// order ticket: yellow paper with a top-to-bottom lighting gradient, an adhesive
// strip sheen along the top, a curled bottom-right corner shadow, a slight casual
// tilt, the category icon, and the handwritten ingredient name. The note sizes
// itself to the text so the name always fits (wrapped + height grows as needed).
type ChipLike = { ingredientId: string; category: string };

function drawChipBadge(chip: ChipLike, w: number, h: number): Container {
  const cat = chip.category;
  const catColor = (COLORS.category[cat]) || "#999999";
  const catColorNum = hex(catColor);
  const ing = state!.catalog[chip.ingredientId];
  const ingName = ing ? ing.name : chip.ingredientId;
  const icon = categoryIcon(cat);
  const iconFont = icon === "EQ" ? FONT : EMOJI_FONT;

  const padX = 12;
  const stripH = 12;
  const noteW = Math.min(170, Math.max(92, w * 0.7));
  const nameFs = Math.max(13, Math.min(18, noteW * 0.13));

  // handwritten ingredient name, wrapped to the note width so it can't overflow
  const nt = new Text({
    text: ingName,
    style: { fill: "#2c2a24", fontSize: nameFs, fontFamily: FONT, fontWeight: "700", wordWrap: true, wordWrapWidth: noteW - padX * 2, align: "center" },
  });
  nt.anchor.set(0.5, 0);
  const it = new Text({ text: icon, style: { fontSize: Math.min(34, noteW * 0.28), fontFamily: iconFont } });
  it.anchor.set(0.5, 0);

  const iconArea = it.height + 6;
  const noteH = Math.max(48, Math.min(120, stripH + iconArea + nt.height + 12));

  const note = new Container();
  // paper
  const g = new Graphics();
  g.roundRect(0, 0, noteW, noteH, 4).fill(0xfff176).stroke({ width: 1, color: 0xe9d95e, alpha: 0.9 });
  // top-to-bottom lighting gradient: lighter at the top, a touch deeper at the bottom
  softDisc(g, noteW / 2, -noteH * 0.25, noteW * 0.8, noteH * 0.7, 0xfff587, 0.5, 6);
  softDisc(g, noteW / 2, noteH * 1.15, noteW * 0.8, noteH * 0.55, 0xf3e35e, 0.45, 6);
  // adhesive strip sheen along the top edge
  const strip = new Graphics();
  strip.rect(0, 0, noteW, stripH).fill({ color: 0xe6da52, alpha: 0.35 });
  strip.moveTo(0, stripH).lineTo(noteW, stripH).stroke({ width: 1, color: 0x000000, alpha: 0.05 });
  // curled bottom-right corner shadow
  const curl = new Graphics();
  softDisc(curl, noteW * 0.8, noteH * 0.94, noteW * 0.4, noteH * 0.16, 0x000000, 0.22, 5);

  // content: icon on top, wrapped name beneath, both centred
  it.x = noteW / 2;
  it.y = stripH + 4;
  nt.x = noteW / 2;
  nt.y = stripH + 4 + iconArea;
  // category-coloured underline, tying the note to its chip's category
  const accent = new Graphics();
  accent.moveTo(noteW / 2 - nt.width / 2, nt.y + nt.height + 2)
    .lineTo(noteW / 2 + nt.width / 2, nt.y + nt.height + 2)
    .stroke({ width: 2, color: catColorNum, alpha: 0.7 });

  note.addChild(g, strip, curl, it, nt, accent);
  // centre under the plate and give it a slight casual tilt
  note.pivot.set(noteW / 2, noteH / 2);
  note.x = w / 2;
  note.y = h + 6 + noteH / 2;
  note.rotation = -2 * Math.PI / 180;
  return note;
}

// A round ceramic dinner plate (mirrors the CSS reference): a warm cast shadow,
// a white→grey body gradient with a gold + navy rim trim, a recessed inner well
// with radial light and a lip shadow, and a rotated porcelain glaze sheen. When
// `chip` is supplied, the dish's theme chip is shown as a badge below the plate.
//
// The static base (shadow, body, rim, well, sheen, label) is expensive — dozens
// of gradient fills per plate — and never changes within a screen, so we render it
// once into a texture (keyed by size + course label) and reuse that texture for
// every frame. Only the dynamic chip badge / tap affordance stay as live Graphics.
const plateTexCache = new Map<string, Texture>();

function getPlateTexture(w: number, h: number, labelText: string): Texture {
  const key = `${Math.round(w)}x${Math.round(h)}|${labelText}`;
  const hit = plateTexCache.get(key);
  if (hit) return hit;

  const rx = w / 2 - 1;
  const ry = h / 2 - 1;
  const cxm = w / 2;
  const cym = h / 2;
  const k = Math.min(w, h); // scale reference for trim widths

  const base = new Container();

  // Cast shadow — warm, lifted off the table (ambient + tight contact).
  const shadow = new Graphics();
  softDisc(shadow, cxm, h * 0.74, rx * 0.98, ry * 0.9, 0x2d261c, 0.22, 10);
  softDisc(shadow, cxm, h * 0.66, rx * 0.9, ry * 0.8, 0x2d261c, 0.18, 9);

  // Body — white→grey ceramic gradient (bright top-left, soft grey bottom-right).
  const body = new Graphics();
  body.ellipse(cxm, cym, rx, ry).fill(0xf4f3ef);
  softDisc(body, w * 0.32, h * 0.3, rx * 0.95, ry * 0.95, 0xffffff, 0.5, 8);
  softDisc(body, w * 0.7, h * 0.72, rx * 0.95, ry * 0.95, 0xe3e0d8, 0.4, 8);

  // Body curvature highlights (inset rim glow top-left, curvature shadow bottom-right).
  const rimHi = new Graphics();
  softDisc(rimHi, w * 0.27, h * 0.25, w * 0.2, h * 0.18, 0xffffff, 0.4, 6);
  softDisc(rimHi, w * 0.73, h * 0.75, w * 0.2, h * 0.18, 0xafa89b, 0.3, 6);

  // Recessed inner well (the food sits here).
  const wr = { x: w * 0.32, y: h * 0.28 };
  const well = new Graphics();
  well.ellipse(cxm, cym, wr.x, wr.y).fill(0xf3f1ec);
  // radial light at ~35%,35% + inner lip shadow (top-left) + inner highlight (bottom-right)
  softDisc(well, cxm - wr.x * 0.32, cym - wr.y * 0.32, wr.x * 0.85, wr.y * 0.85, 0xfdfcfa, 0.6, 8);
  softDisc(well, cxm - wr.x * 0.5, cym - wr.y * 0.5, wr.x * 0.7, wr.y * 0.7, 0x9b9488, 0.3, 8);
  softDisc(well, cxm + wr.x * 0.5, cym + wr.y * 0.5, wr.x * 0.7, wr.y * 0.7, 0xffffff, 0.5, 8);

  // Porcelain glaze sheen — a rotated elliptical highlight near the top-left of the well.
  const sheen = new Graphics();
  softDisc(sheen, 0, 0, w * 0.14, h * 0.07, 0xffffff, 0.6, 6);
  sheen.x = cxm - wr.x * 0.4;
  sheen.y = cym - wr.y * 0.4;
  sheen.rotation = -32 * Math.PI / 180;

  // Gold + navy rim trim (decorative band just inside the edge).
  const trimInset = k * 0.05;
  const goldR = rx - trimInset;
  const navyR = goldR + k * 0.012;
  const rim = new Graphics();
  rim.ellipse(cxm, cym, navyR, navyR * (ry / rx)).stroke({ width: Math.max(3, k * 0.016), color: 0x2c3e50, alpha: 0.95 });
  rim.ellipse(cxm, cym, goldR, goldR * (ry / rx)).stroke({ width: Math.max(1.5, k * 0.006), color: 0xc5a059, alpha: 1 });
  rim.ellipse(cxm, cym, goldR - Math.max(2, k * 0.006), (goldR - Math.max(2, k * 0.006)) * (ry / rx)).stroke({ width: 1.5, color: 0xffffff, alpha: 0.5 });

  // course label (inside the ellipse, near the top)
  const t = new Text({ text: labelText, style: { fill: "#6b6450", fontSize: Math.max(11, Math.min(18, h * 0.1)), fontFamily: FONT, fontStyle: "italic", fontWeight: "700" } });
  t.anchor.set(0.5);
  t.x = cxm;
  t.y = h * 0.16;

  base.addChild(shadow, body, rimHi, well, sheen, rim, t);
  const tex = app.renderer.generateTexture(base);
  base.destroy({ children: true });
  plateTexCache.set(key, tex);
  return tex;
}

function drawPlate(
  x: number,
  y: number,
  w: number,
  h: number,
  labelText: string,
  onClick?: () => void,
  chip?: ChipLike | null,
) {
  const c = new Container();
  c.x = x;
  c.y = y;
  const rx = w / 2 - 1;
  const ry = h / 2 - 1;

  // static ceramic base, cached as a single texture blit
  c.addChild(new Sprite(getPlateTexture(w, h, labelText)));

  // meal-theme chip badge — the dish's theme, shown on the plate
  if (chip && h >= 64) {
    c.addChild(drawChipBadge(chip, w, h));
  }

  if (onClick) {
    // neon affordance + hint (cyan reads as "interactive" against the gold/navy trim)
    const hl = new Graphics();
    // transparent fill gives the ellipse a real hit area (stroke-only Graphics
    // don't catch pointer events); the visible ring is the stroke above.
    hl.ellipse(w / 2, h / 2, rx, ry).fill({ color: 0xffffff, alpha: 0.001 }).stroke({ width: 2, color: 0x39d0d8, alpha: 0.95 });
    const hint = new Text({ text: "tap to build", style: { fill: "#aef3f7", fontSize: Math.max(9, h * 0.07), fontFamily: FONT, fontStyle: "italic" } });
    hint.anchor.set(0.5);
    hint.x = w / 2;
    hint.y = h * 0.86;
    c.addChild(hl, hint);
    hl.eventMode = "static";
    hl.cursor = "pointer";
    hl.on("pointertap", onClick);
  }

  (c as any).well = { x: x + w / 2, y: y + h * 0.5 };
  return c;
}

function plateDishCards(plate: Container, dish: { cards: { id: string }[] } | undefined, cw: number) {
  const well = (plate as any).well as { x: number; y: number };
  const list = dish ? dish.cards : [];
  const ch = Math.round(cw * 1.4);
  const spacing = cw + 4;
  const totalW = Math.max(0, list.length * spacing - 4);
  const sx = well.x - totalW / 2;
  const sy = well.y - ch / 2;
  list.forEach((c, k) => root.addChild(drawCardFace(sx + k * spacing, sy, cw, ch, c.id, state!.catalog as any)));
  if (dish) root.addChild(drawBackFace(sx + list.length * spacing + 4, sy, cw, ch));
  else {
    const e = new Text({ text: "empty", style: { fill: "#a79f87", fontSize: Math.max(10, ch * 0.2), fontFamily: FONT, fontStyle: "italic" } });
    e.anchor.set(0.5);
    e.x = well.x;
    e.y = well.y;
    root.addChild(e);
  }
}

type GV = ReturnType<typeof view>;

function renderHeader(v: GV) {
  root.addChild(label(20, 12, `${v.players[v.current].name}'s turn`, 22));
  const roundLabel = v.menuCompleted ? `Round ${v.round} / ${v.rounds} — FINAL` : `Round ${v.round} / ${v.rounds}`;
  root.addChild(label(20, 40, roundLabel, 14, v.menuCompleted ? "#f7dc6f" : "#cfcfcf"));
  root.addChild(label(W - 260, 12, `Deck: ${v.deckCount}   Discard: ${v.discardCount}`, 14, "#cfcfcf"));
}

// Compact palette of the 30 theme chips (separate from the deck), so players can
// see the pool of possible dish themes. Each chip shows its category icon.
// The current player's three courses, plated and centred as the focal "meal".
function renderMeal(v: GV, top: number, mobile: boolean, maxRightX = W, showOpp = !mobile) {
  const me = v.players[v.current];
  const headerH = mobile ? 0 : 52;
  const settingsH = 0;
  const handH = mobile ? 0 : HAND_H + 28;
  const oppH = mobile ? 0 : Math.max(110, H * 0.2);
  const mealTop = top + headerH + settingsH + 8;
  const mealBottom = H - handH - oppH - 8;
  const mealH = Math.max(120, mealBottom - mealTop);
  const n = COURSES.length;
  const gap = 18;
  const areaW = maxRightX - 20;
  const plateW = Math.min(300, (areaW - 40 - gap * (n - 1)) / n);
  const plateH = Math.max(130, Math.min(mealH - 16, plateW * 0.82));
  const totalW = n * plateW + gap * (n - 1);
  const startX = 20 + (areaW - totalW) / 2;
  const py = mealTop + (mealH - plateH) / 2;
  COURSES.forEach((course, i) => {
    const dish = me.dishes.find((d) => d.course === course);
    const px = startX + i * (plateW + gap);
    const buildable = v.canBuildCourses.includes(course);
    const plate = drawPlate(px, py, plateW, plateH, course, buildable ? () => {
      startBuild(state!, course);
      selectedCourse = course;
      buildStep = "compose";
      buildMode = true;
      activeTab = "build";
      showToast(`Building ${course} dish`);
    } : undefined, v.themeChips[course]);
    root.addChild(plate);
    const cw = Math.max(26, Math.min(DISH_W, (plateW * 0.66) / Math.max(1, dish ? dish.cards.length : 1)));
    plateDishCards(plate, dish as any, cw);
  });
  if (showOpp) renderOpponents(v, mealBottom + 10, H - handH - 8 - (mealBottom + 10));
}

function renderOpponents(v: GV, top: number, height: number) {
  // Only show opponents who already have 2+ dishes on the table.
  const opps = v.players.filter((p) => p.pid !== v.current && p.dishes.length >= 2);
  root.addChild(label(20, top - 16, "Other players (2+ dishes ready):", 13, "#cfcfcf"));
  if (opps.length === 0) {
    root.addChild(label(20, top + 4, "— none ready yet", 12, "#8a8a8a"));
    return;
  }
  if (height < 60) return;
  const colW = (W - 40) / opps.length;
  opps.forEach((p, i) => {
    const cx = 20 + i * colW;
    const nm = label(0, 0, p.name, 13, "#aaddaa");
    nm.anchor.set(0.5, 0);
    nm.x = cx + colW / 2;
    nm.y = top;
    root.addChild(nm);
    const mh = height - 16;
    const pW = Math.min(colW * 0.9, 100);
    const pH = Math.min(mh * 0.92, 72);
    const g = 6;
    const totalW = 3 * pW + 2 * g;
    const sx = cx + (colW - totalW) / 2;
    const py = top + 16 + (mh - pH) / 2;
    COURSES.forEach((course, ci) => {
      const dish = p.dishes.find((d) => d.course === course);
      const plate = drawPlate(sx + ci * (pW + g), py, pW, pH, course.slice(0, 3).toUpperCase(), undefined, v.themeChips[course]);
      root.addChild(plate);
      const cw = Math.max(14, Math.min(30, (pW * 0.6) / Math.max(1, dish ? dish.cards.length : 1)));
      plateDishCards(plate, dish as any, cw);
    });
  });
}

function renderHand(v: GV, labelY: number, cardH: number) {
  const handHint = buildMode
    ? buildStep === "secret" && pickingSecret
      ? "Your hand — tap a card to make it the SECRET:"
      : buildStep === "secret"
        ? "Your hand — (secret picked; you may go back to edit the dish)"
        : "Your hand — tap cards to add them to the dish:"
    : "Your hand:";
  root.addChild(label(20, labelY, handHint, 14, "#cfcfcf"));
  const gap = 8;
  const avail = W - 40;
  const step = Math.min(HAND_W + gap, avail / Math.max(1, v.hand.length));
  const cw = Math.min(HAND_W, step - gap);
  const ch = cardH;
  const handY = labelY + 18;
  lastHandRects = [];
  v.hand.forEach((c, i) => {
    const x = 20 + i * step;
    const isDish = selectedDish.has(c.instId);
    const isSecret = secretInstId === c.instId;
    const outline = isSecret ? "#d81b60" : isDish ? "#4fc3f7" : undefined;
    root.addChild(
      drawCardFace(x, handY, cw, ch, c.id, state!.catalog as any, {
        outline,
        onClick: () => onHandClick(c.instId),
      }),
    );
    lastHandRects.push({ instId: c.instId, x, y: handY, w: cw, h: ch });
  });
}

// Same layout as renderHand but every card is a uniform face-down back — used when
// a CPU seat's turn is on screen so the human can watch the board without learning
// which cards the CPU is holding (hidden info stays hidden).
function renderHiddenHand(count: number, labelY: number, cardH: number) {
  root.addChild(label(20, labelY, `CPU hand — hidden (${count} card${count === 1 ? "" : "s"})`, 14, "#9fb4c8"));
  if (count === 0) return;
  const gap = 8;
  const avail = W - 40;
  const step = Math.min(HAND_W + gap, avail / Math.max(1, count));
  const cw = Math.min(HAND_W, step - gap);
  const ch = cardH;
  const handY = labelY + 18;
  for (let i = 0; i < count; i++) {
    const x = 20 + i * step;
    root.addChild(drawCardFace(x, handY, cw, ch, "", state!.catalog as any, { back: true }));
  }
}

function renderTabs(top: number) {
  const tabs: Tab[] = ["hand", "meal", "table", "build"];
  const names: Record<Tab, string> = { hand: "Hand", meal: "Meal", table: "Table", build: "Build" };
  const n = tabs.length;
  const w = (W - 16) / n;
  tabs.forEach((t, i) => {
    const active = activeTab === t;
    root.addChild(button(8 + i * w, top, w - 8, 38, names[t], () => { activeTab = t; render(); }, { fill: active ? "#b87333" : "#2e7d52" }));
  });
}

function renderPhase(v: GV) {
  // Anchor the action buttons just ABOVE the hand cards so they sit right next to
  // the cards you just drafted, instead of up in the far corner. Fall back to the
  // top-right if we somehow have no hand rects.
  let bx = Math.max(20, W - 360);
  let by = 56;
  let labelY = 56;
  if (lastHandRects.length > 0) {
    const handTop = Math.min(...lastHandRects.map((r) => r.y));
    const handLeft = Math.min(...lastHandRects.map((r) => r.x));
    const handRight = Math.max(...lastHandRects.map((r) => r.x + r.w));
    by = Math.max(56, handTop - 48);
    labelY = by - 22;
    bx = Math.max(handLeft, handRight - 330);
  }
  if (v.action === "none") {
    root.addChild(label(bx, labelY, "1) DRAFT — tap a hand card to SCRAP (then draw 2).", 14, "#f7dc6f"));
    // If this seat literally cannot draft (empty hand, deck exhausted) the engine lets
    // it pass instead of soft-locking — offer that as a button here.
    if (!canDraft(state!)) {
      root.addChild(button(bx, by, 150, 40, "End turn (pass)", () => endTurnNow()));
    }
  } else if (v.action === "drafted") {
    const canAny = v.canBuildCourses.length > 0;
    root.addChild(label(bx, labelY, canAny ? "2) BUILD a dish, or end your turn." : "Draft done — end your turn.", 14, "#f7dc6f"));
    if (canAny) root.addChild(button(bx, by, 160, 40, "Build a dish", () => { buildStep = "compose"; buildMode = true; activeTab = "build"; render(); }, { fill: "#e0a85e" }));
    root.addChild(button(bx + 170, by, 150, 40, "End turn", () => endTurnNow()));
  } else {
    root.addChild(label(bx, labelY, "Dish built! End your turn.", 14, "#f7dc6f"));
    root.addChild(button(bx, by, 150, 40, "End turn", () => endTurnNow()));
  }
}

function renderGame() {
  clear();
  drawBackdrop();
  const v = view(state!, state!.current);
  const mobile = W < 820;

  if (mobile) {
    renderTabs(8);
    root.addChild(label(12, 52, `${v.players[v.current].name} · R${v.round}/${v.rounds} · Deck ${v.deckCount} · Discard ${v.discardCount}`, 13, "#cfcfcf"));
    const top = 72;
    if (activeTab === "hand") {
      renderHand(v, top + 4, Math.min(HAND_H, Math.round(Math.min(HAND_W, (W - 40) / Math.max(1, v.hand.length)) * 1.4)));
    } else if (activeTab === "meal") {
      renderMeal(v, top, true);
    } else if (activeTab === "table") {
      renderOpponents(v, top + 16, H - top - 30);
    } else {
      // Build tab: keep the hand visible below the build controls so cards can be
      // added to the dish and a "from hand" secret can be picked.
      const handH = Math.min(HAND_H, Math.round(Math.min(HAND_W, (W - 40) / Math.max(1, v.hand.length)) * 1.4));
      const areaH = H - top - (handH + 40);
      renderBuildArea(v, 8, top, W - 16, areaH, true);
      renderHand(v, top + areaH + 6, handH);
    }
    drawServeToast();
    if (pendingDiscard) renderDiscardDialog();
    return;
  }

  renderHeader(v);
  if (buildMode) {
    // Build mode = a centered "dish in the making", not a corner panel.
    renderBuildArea(v, 20, 196, W - 40, H - 196 - (HAND_H + 30), false);
    renderHand(v, H - HAND_H - 26, HAND_H);
  } else {
    renderMeal(v, 0, false, W, true);
    renderHand(v, H - HAND_H - 26, HAND_H);
    renderPhase(v);
  }
  drawServeToast();
  if (pendingDiscard) renderDiscardDialog();
}

// Discard confirmation: tapping a hand card only selects it; this modal confirms the
// (irreversible) scrap. "Discard" performs the draft + animations; "Keep it" cancels.
function confirmDiscard() {
  const s = state!;
  const instId = pendingDiscard;
  if (!instId) return;
  const ci = s.players[s.current].hand.find((c) => c.instId === instId);
  const name = ci ? state!.catalog[ci.cardId].name : "card";
  pendingDiscard = null;
  applyDraft(s, instId);
  // animate: scrapped card → discard pile, the 2 freshly drawn cards → hand
  const dp = posDeck();
  const hp = posHand();
  if (ci) {
    const xc = posDiscard();
    flyCard(ci.cardId, hp.x, hp.y, xc.x, xc.y, { dur: 460, alphaEnd: 0.15, s1: 0.5 });
  }
  const drawn = s.players[s.current].hand.slice(-2);
  drawn.forEach((c, k) =>
    flyCard(c.cardId, dp.x + (k ? 16 : -16), dp.y, hp.x + (k ? 34 : -34), hp.y, {
      dur: 460,
      delay: 50 + k * 90,
    }),
  );
  freshUI();
  showToast(`Scrapped ${name} · drew 2`);
  render();
}

function renderDiscardDialog() {
  const s = state!;
  const rect = lastHandRects.find((r) => r.instId === pendingDiscard);
  const ci = s.players[s.current].hand.find((c) => c.instId === pendingDiscard);
  if (!rect || !ci) {
    pendingDiscard = null;
    return;
  }
  // soft dim for focus — non-blocking so tapping another card switches the selection
  const dim = new Graphics();
  dim.rect(0, 0, W, H).fill({ color: 0x000000, alpha: 0.35 });
  dim.eventMode = "none";
  root.addChild(dim);

  // highlight the chosen card
  const hl = new Graphics();
  hl.roundRect(rect.x - 4, rect.y - 4, rect.w + 8, rect.h + 8, 12).stroke({ width: 3, color: 0xf7dc6f, alpha: 0.95 });
  root.addChild(hl);

  // "Discard this card?" just above the card
  root.addChild(
    label(rect.x + rect.w / 2, Math.max(8, rect.y - 26), "Discard this card?", 18, "#f7dc6f", "center"),
  );

  // Discard / Keep buttons overlaid on the card itself
  const bw = 150;
  const bh = 46;
  const bgap = 10;
  const totalW = bw * 2 + bgap;
  let bx = rect.x + rect.w / 2 - totalW / 2;
  bx = Math.max(10, Math.min(W - totalW - 10, bx));
  const by = rect.y + rect.h / 2 - bh / 2;
  root.addChild(button(bx, by, bw, bh, "Discard", () => confirmDiscard(), { fill: "#b87333" }));
  root.addChild(
    button(bx + bw + bgap, by, bw, bh, "Keep it", () => {
      pendingDiscard = null;
      render();
    }, { fill: "#2e7d52" }),
  );
}

// Show the whole board while a CPU seat takes its turn, but keep the CPU's hand as
// face-down backs (no info leak) and skip the interactive action buttons. This lets
// the human watch dishes get plated on the meal view and the deck/opponents update.
function renderGameForAI() {
  clear();
  drawBackdrop();
  const v = view(state!, state!.current);
  const p = state!.players[state!.current];
  const mobile = W < 820;

  // centre status banner (the header's left/right slots are already taken)
  root.addChild(label(W / 2, 14, `${p.name} (${p.aiStyle}) is cooking…`, 18, "#f7dc6f", "center"));
  root.addChild(label(W / 2, 38, aiStatus, 13, "#f5f5f5", "center"));

  renderHeader(v);
  renderMeal(v, mobile ? 64 : 0, mobile, W, true);
  renderHiddenHand(p.hand.length, H - HAND_H - 26, HAND_H);
  drawServeToast();
}

function onHandClick(instId: string) {
  const s = state!;
  if (s.action === "none") {
    // Don't discard immediately — open a confirm dialog so a mis-tap doesn't scrap
    // the wrong card. The actual draft happens in confirmDiscard().
    pendingDiscard = instId;
    render();
    return;
  }
  if (s.action === "drafted" && buildMode) {
    buildError = null;
    if (buildStep === "secret") {
      // In the secret step a hand tap only ever sets the secret (if picking one).
      if (pickingSecret) {
        if (selectedDish.has(instId)) {
          buildError = "That card is already in the dish — pick a different card as the secret.";
          render();
          return;
        }
        secretInstId = instId;
        secretFromDeck = false;
        pickingSecret = false;
        render();
      }
      return;
    }
    // compose step: tapping a hand card toggles it into/out of the dish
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

function renderBuildArea(v: GV, x: number, y: number, w: number, h: number, mobile: boolean) {
  const s = state!;
  const min = s.rules.minDishCards;
  const dishCards = v.hand.filter((c) => selectedDish.has(c.instId)).map((c) => ({ id: c.id }));

  if (buildStep === "compose") {
    root.addChild(label(x + w / 2, y + 4, `Build a dish — pick a course, then add ${min}+ cards from your hand.`, 14, "#f7dc6f", "center"));

    // course pills (centered row above the plate)
    const btnW = Math.min(150, (w - 24) / 3);
    const courseRowW = btnW * 3 + 12;
    const courseX0 = x + (w - courseRowW) / 2;
    COURSES.forEach((course, i) => {
      const buildable = v.canBuildCourses.includes(course);
      const isSel = selectedCourse === course;
      root.addChild(
        button(courseX0 + i * (btnW + 6), y + 26, btnW, 40, course, () => { selectedCourse = course; render(); }, {
          fill: isSel ? "#e0a85e" : "#2f6f5b",
          enabled: buildable,
        }),
      );
    });

    // the dish in the making — a big plate in the CENTRE of the screen
    const dishTop = y + 66;
    const dishH = Math.max(90, Math.min(220, h - 184));
    const dishW = Math.min(380, w * 0.6);
    const dishX = x + (w - dishW) / 2;
    const plate = drawPlate(dishX, dishTop, dishW, dishH, selectedCourse ?? "Your dish", undefined, selectedCourse ? v.themeChips[selectedCourse] : null);
    root.addChild(plate);
    const cw = Math.max(22, Math.min(DISH_W, (dishW * 0.6) / Math.max(1, dishCards.length)));
    plateDishCards(plate, dishCards.length ? { cards: dishCards } : undefined, cw);

    // propose + cancel below the plate (no secret yet)
    const composed = Boolean(selectedCourse && selectedDish.size >= min);
    const bx = x + w / 2;
    root.addChild(
      button(bx - 170, dishTop + dishH + 76, 170, 46, "Propose dish ▸", () => {
        buildError = null;
        secretFromDeck = false;
        secretInstId = null;
        pickingSecret = false;
        buildStep = "secret";
        showToast("Dish composed — choose its secret");
      }, { fill: "#e0a85e", enabled: composed }),
    );
    root.addChild(button(bx + 10, dishTop + dishH + 80, 120, 40, "Cancel", () => { freshUI(); render(); }, { ghost: true }));
    return;
  }

  // ---- SECRET step: only asked AFTER the dish is proposed ----
  root.addChild(label(x + w / 2, y + 4, `Your ${selectedCourse} dish (${selectedDish.size} cards) — now choose its secret.`, 14, "#f7dc6f", "center"));

  // compact reminder of the composed dish, centered
  const dishTop = y + 50;
  const dishH = Math.max(80, Math.min(160, h - 260));
  const dishW = Math.min(300, w * 0.5);
  const dishX = x + (w - dishW) / 2;
  const plate = drawPlate(dishX, dishTop, dishW, dishH, selectedCourse ?? "Your dish", undefined, selectedCourse ? v.themeChips[selectedCourse] : null);
  root.addChild(plate);
  const cw = Math.max(18, Math.min(DISH_W, (dishW * 0.6) / Math.max(1, dishCards.length)));
  plateDishCards(plate, dishCards.length ? { cards: dishCards } : undefined, cw);

  // secret options below the reminder plate
  const cY = dishTop + dishH + 14;
  const halfW = Math.min(220, (w - 24) / 2);
  const secX0 = x + (w - (halfW * 2 + 8)) / 2;
  root.addChild(
    button(secX0, cY, halfW, 40, secretFromDeck ? "Secret: blind from deck ✓" : "Secret: blind from deck", () => {
      buildError = null;
      secretFromDeck = !secretFromDeck;
      if (secretFromDeck) secretInstId = null;
      render();
    }, { fill: secretFromDeck ? "#e0a85e" : "#2f6f5b" }),
  );
  root.addChild(
    button(secX0 + halfW + 8, cY, halfW, 40, pickingSecret ? "Tap a hand card…" : "Secret: from hand", () => {
      buildError = null;
      pickingSecret = !pickingSecret;
      secretFromDeck = false;
      render();
    }, { fill: pickingSecret ? "#e0a85e" : "#2f6f5b" }),
  );
  const secretLabel = secretFromDeck
    ? "Secret = blind draw from deck"
    : secretInstId
      ? `Secret = ${v.hand.find((c) => c.instId === secretInstId)?.name ?? "?"}`
      : "Secret = (not chosen)";
  root.addChild(label(x + w / 2, cY + 48, secretLabel, 13, "#cfcfcf", "center"));

  const ready = Boolean(secretFromDeck || secretInstId);
  const bx = x + w / 2;
  root.addChild(
    button(bx - 170, cY + 66, 170, 46, "✨ Serve dish", () => announceDish(), { fill: "#e0a85e", enabled: ready }),
  );
  root.addChild(button(bx + 10, cY + 70, 120, 40, "‹ Back", () => { buildStep = "compose"; render(); }, { ghost: true }));
  if (buildError) {
    root.addChild(label(x + w / 2, cY + 122, `⚠ ${buildError}`, 13, "#ff8a80", "center"));
  }
}

function showToast(text: string, ms = 1600) {
  serveToast = { text, until: performance.now() + ms };
  render();
  setTimeout(() => {
    serveToast = null;
    render();
  }, ms + 50);
}

function announceDish() {
  const s = state!;
  if (!selectedCourse) return;
  const course = selectedCourse;
  try {
    applyBuild(s, {
      course,
      cardInstIds: [...selectedDish],
      secretSource: secretFromDeck ? "deck" : "hand",
      secretInstId: secretFromDeck ? undefined : secretInstId ?? undefined,
    });
  } catch (e) {
    buildError = (e as Error).message || "Could not announce the dish.";
    render();
    return;
  }
  buildError = null;
  freshUI();
  // animate: the dish's cards (and its face-down secret) fly from the hand to the plate
  const dish = s.players[s.current].dishes[s.players[s.current].dishes.length - 1];
  const hp = posHand();
  const mp = posMeal();
  if (dish) {
    dish.cardIds.forEach((id, k) =>
      flyCard(id, hp.x, hp.y, mp.x, mp.y, { dur: 520, delay: k * 70 }),
    );
    flyCard(null, hp.x, hp.y, mp.x, mp.y, { back: true, dur: 520, delay: dish.cardIds.length * 70 });
  }
  showToast(`✦ ${course} served!`);
}

function drawServeToast() {
  if (!serveToast || performance.now() > serveToast.until) return;
  const tw = 340;
  const th = 56;
  const bx = W / 2 - tw / 2;
  const by = 18;
  const glow = new Graphics();
  glow.roundRect(bx - 2, by - 2, tw + 4, th + 4, 16).stroke({ width: 3, color: 0xe0a85e, alpha: 0.5 });
  const g = new Graphics();
  g.roundRect(bx, by, tw, th, 14).fill({ color: 0x10241a, alpha: 0.94 }).stroke({ width: 1.5, color: 0x3aa17e });
  const t = new Text({ text: serveToast.text, style: { fill: "#eafff4", fontSize: 21, fontFamily: FONT, fontWeight: "700" } });
  t.anchor.set(0.5);
  t.x = W / 2;
  t.y = by + th / 2;
  root.addChild(glow, g, t);
}

function endTurnNow() {
  const s = state!;
  endTurn(s);
  beginTurn();
}

// Advance to the current player. If it's a CPU seat, auto-play it on a short beat;
// if it's a human, show the pass-the-device gate for the next player.
function beginTurn() {
  const s = state!;
  pendingDiscard = null;
  if (s.phase === "done") {
    freshUI();
    screen = "verdict";
    render();
    return;
  }
  const p = s.players[s.current];
  if (p.isAI) {
    aiThinking = true;
    passGate = false;
    aiStatus = `${p.name} (${p.aiStyle}) is cooking…`;
    render();
    setTimeout(stepAI, 1000);
  } else {
    aiThinking = false;
    passGate = true;
    freshUI();
    showToast(`Over to ${p.name}`);
  }
}

// The CPU seat plays its whole turn: draft (if it can), then (from round 2) build, then end.
function stepAI() {
  const s = state!;
  const pid = s.current;
  if (s.action === "none" && canDraft(s)) {
    applyDraft(s, aiChooseDraftScrap(s, pid));
    aiStatus = `${s.players[pid].name} scrapped a card · drew 2`;
  }
  render();
  setTimeout(afterAIBuild, 1200);
}

function afterAIBuild() {
  const s = state!;
  const pid = s.current;
  if (s.round >= s.rules.buildFromRound) {
    const build = aiChooseBuild(s, pid);
    if (build) {
      showToast(`${s.players[pid].name} → building ${build.course}`);
      try {
        applyBuild(s, build);
        aiStatus = `${s.players[pid].name} served a ${build.course} dish`;
      } catch {
        aiStatus = `${s.players[pid].name} skipped building`;
      }
      render();
      setTimeout(finishAITurn, 1100);
      return;
    }
  }
  finishAITurn();
}

function finishAITurn() {
  const s = state!;
  endTurn(s);
  beginTurn();
}

// ---------------------------------------------------------------------------
// Verdict screen
// ---------------------------------------------------------------------------
function renderVerdict() {
  clear();
  clearFx();
  drawBackdrop();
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
  W = app.screen.width;
  H = app.screen.height;
  cards.length = 0; // ticker only animates cards from the current screen
  let r: void;
  if (screen === "start") r = renderStart();
  else if (screen === "verdict") r = renderVerdict();
  else if (passGate) r = renderPassGate();
  else if (aiThinking) r = renderGameForAI();
  else r = renderGame();
  // Present the new scene immediately. The animation ticker is usually stopped
  // when idle, so without this the freshly built scene wouldn't show until the
  // next tick (which may never come while idle).
  app.render();
  return r;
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
  await app.init({
    background: hex(COLORS.special.table_felt),
    antialias: true,
    // Force the WebGL backend. Pixi v8 auto-picks WebGPU in Chrome, which is
    // janky for this vector-heavy scene (thousands of gradient fills). WebGL batches
    // these far better — it's why the VS Code webview (WebGL) was smooth and Chrome
    // (WebGPU) crawled.
    preference: "webgl",
    // Cap DPR so we don't rasterize a 2x/3x framebuffer on HiDPI displays — the
    // single biggest fill-rate cost when the whole stage redraws each animation frame.
    resolution: Math.min(window.devicePixelRatio || 1, 1.5),
    resizeTo: window,
  });
  W = app.screen.width;
  H = app.screen.height;
  const host = document.getElementById("app")!;
  host.appendChild(app.canvas);
  root = new Container();
  app.stage.addChild(root);
  fxLayer = new Container();
  app.stage.addChild(fxLayer);
  // topmost cursor layer (knife) — above board, dialogs, and fx
  cursorLayer = new Container();
  app.stage.addChild(cursorLayer);
  knife = makeKnifeCursor();
  cursorLayer.addChild(knife);
  // track the pointer (in canvas/css pixels) so the knife can follow it
  host.addEventListener("pointermove", (e) => {
    const r = host.getBoundingClientRect();
    pointerX = e.clientX - r.left;
    pointerY = e.clientY - r.top;
  });
  host.addEventListener("pointerleave", () => {
    pointerX = -100;
    pointerY = -100;
  });
  // The ticker runs continuously so the Pixi v8 EventSystem keeps its hit-test
  // boundary in sync with the scene (stopping the ticker leaves clicks dead after
  // the first re-render). The per-frame cost is now cheap because the heavy gradient
  // fills (backdrop, plate bases) are cached to textures, so re-blitting them each
  // frame is just a texture draw — that, plus WebGL + the DPR cap, is what fixed the
  // Chrome lag. The callback just advances card hover/flash animations.
  app.ticker.add(() => {
    const t = performance.now();
    for (const a of cards) animateCard(a, t);
    tickFx(t);
    updateKnife();
  });
  window.addEventListener("resize", () => render());
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && showTutorial) {
      showTutorial = false;
      renderStart();
    }
  });
  await loadFonts();
  render();
}

boot();
