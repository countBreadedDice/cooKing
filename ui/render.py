"""Low-level drawing helpers for cooKING's UI (placeholder art, M2).

Rectangles and text only — no images. Cards are color-coded by type and
category; face-down cards use a UNIFORM back (docs/plan.md: blind-cook secrecy
must never leak through the artwork).
"""
from __future__ import annotations

import pygame

from .theme import (
    BAD,
    GOOD,
    PANEL,
    PANEL_DIM,
    PANEL_HI,
    TEXT,
    TEXT_DIM,
    Theme,
)

_FONT_CACHE: dict[int, pygame.font.Font] = {}


def font(size: int) -> pygame.font.Font:
    cached = _FONT_CACHE.get(size)
    if cached is None:
        _FONT_CACHE[size] = pygame.font.SysFont("dejavusans", size)
    return _FONT_CACHE[size]


def draw_text(
    surface: pygame.Surface,
    text: str,
    pos: tuple[int, int],
    size: int,
    color: pygame.Color = TEXT,
    anchor: str = "topleft",
) -> None:
    img = font(size).render(text, True, color)
    rect = img.get_rect()
    setattr(rect, anchor, pos)
    surface.blit(img, rect)


def draw_button(
    surface: pygame.Surface,
    rect: pygame.Rect,
    label: str,
    highlight: bool = False,
    active: bool = True,
) -> None:
    bg = PANEL_HI if highlight else (PANEL if active else PANEL_DIM)
    pygame.draw.rect(surface, bg, rect, border_radius=8)
    pygame.draw.rect(surface, TEXT_DIM if active else PANEL, rect, 2, border_radius=8)
    color = TEXT if active else TEXT_DIM
    draw_text(surface, label, rect.center, 18, color, anchor="center")


def draw_card(
    surface: pygame.Surface,
    rect: pygame.Rect,
    card: dict | None,
    theme: Theme,
    *,
    face_down: bool = False,
    highlight: bool = False,
) -> None:
    """Draw one card. ``card`` is a view dict (name/type/categories). Face-down
    cards are uniform backs with no identifying marks."""
    if face_down:
        pygame.draw.rect(surface, theme.special["card_back"], rect, border_radius=6)
        pygame.draw.rect(surface, TEXT_DIM, rect, 2, border_radius=6)
        return
    if card is None:
        pygame.draw.rect(surface, PANEL_DIM, rect, border_radius=6)
        pygame.draw.rect(surface, TEXT_DIM, rect, 1, border_radius=6)
        return

    fill = theme.card_fill(card["type"])
    frame = theme.contrast(fill)
    pygame.draw.rect(surface, fill, rect, border_radius=6)
    if highlight:
        pygame.draw.rect(surface, GOOD, rect, 3, border_radius=6)
    else:
        pygame.draw.rect(surface, frame, rect, 2, border_radius=6)

    # category bar (top) — equipment has no category
    bar = theme.category_color(card.get("categories", []))
    bar_rect = pygame.Rect(rect.x + 4, rect.y + 4, rect.width - 8, 6)
    pygame.draw.rect(surface, bar, bar_rect, border_radius=3)

    type_label = card["type"][:4]
    draw_text(surface, type_label, (rect.x + 6, rect.y + 12), 11, frame)
    draw_text(surface, card["name"], rect.center, 15, frame, anchor="center")


def tag(surface: pygame.Surface, rect: pygame.Rect, text: str, color=BAD) -> None:
    """Small label under a group of cards (e.g. 'WHIM: CATEGORY')."""
    draw_text(surface, text, (rect.x, rect.y + rect.height + 2), 13, color)
