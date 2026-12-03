/** Color resolution for the PixiJS UI. All colors come from data/config.json. */
import { loadPalette, Palette } from "./engine";

const pal: Palette = loadPalette();

export const COLORS = {
  type: pal.card_types,
  category: pal.categories,
  special: pal.special,
};

// A relevant food icon per category, drawn as the card's central "suit" symbol.
// Emoji need no assets and render on every platform; swap for real art later.
export const CATEGORY_ICON: Record<string, string> = {
  meat: "🥩",
  seafood: "🐟",
  vegetable: "🥦",
  fruit: "🍎",
  dairy: "🧀",
  grain_pastry: "🌾",
  herb_spice: "🌿",
  sweet: "🍰",
};

// Equipment cards (type "equipment") have no food category, so they get their own
// utensil icon and an "EQ" badge instead of the generic question mark.
export const EQUIPMENT_ICON = "🍴";

export function categoryIcon(cat?: string): string {
  return (cat && CATEGORY_ICON[cat]) || "EQ";
}

export function contrast(hex: string): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum > 140 ? "#1a1a1a" : "#f5f5f5";
}
