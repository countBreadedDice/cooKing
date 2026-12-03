"""Color theme for cooKING's pygame UI.

Every game color is loaded from ``data/config.json`` (docs/plan.md §6 + the
AGENTS.md house rule: numbers AND colors live in config, never hardcoded).
UI chrome colors (button fills, text) are local — they are not game theming.
"""
from __future__ import annotations

import json
from pathlib import Path

import pygame

CONFIG_PATH = Path(__file__).resolve().parent.parent / "data" / "config.json"

# UI chrome (not game theming — safe to keep local)
PANEL = pygame.Color("#2B2B38")
PANEL_HI = pygame.Color("#3D3D4E")
PANEL_DIM = pygame.Color("#20202A")
TEXT = pygame.Color("#F5F5F5")
TEXT_DIM = pygame.Color("#A0A0B0")
GOOD = pygame.Color("#27AE60")
BAD = pygame.Color("#C0392B")


def load_palette() -> dict:
    data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    return data["palette"]


class Theme:
    """Resolved colors for drawing. Built once at app start."""

    def __init__(self) -> None:
        pal = load_palette()
        self.type_colors = {k: pygame.Color(v) for k, v in pal["card_types"].items()}
        self.category_colors = {
            k: pygame.Color(v) for k, v in pal["categories"].items()
        }
        self.special = {k: pygame.Color(v) for k, v in pal["special"].items()}

    def card_fill(self, card_type: str) -> pygame.Color:
        return self.type_colors.get(card_type, PANEL)

    def category_color(self, categories: list[str]) -> pygame.Color:
        if categories:
            return self.category_colors.get(categories[0], TEXT_DIM)
        return TEXT_DIM

    def contrast(self, bg: pygame.Color) -> pygame.Color:
        """Pick black or white text for readability on a given background."""
        lum = 0.299 * bg.r + 0.587 * bg.g + 0.114 * bg.b
        return pygame.Color("#1A1A1A") if lum > 140 else pygame.Color("#F5F5F5")
