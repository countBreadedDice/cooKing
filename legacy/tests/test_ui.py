"""Headless UI integration test — drives a full game through the pygame scenes.

No window is opened: scenes draw to an offscreen Surface, and we dispatch
synthetic click/key events at the clickable regions the TableScene builds.
This is the M2 'two humans play a full game, no crash' gate, automated.

Requires conftest.py to set SDL_VIDEODRIVER=dummy before pygame import.
"""
from __future__ import annotations

import pygame

from game.cards import load_cards
from game.state import new_game
from ui.app import H, PassScene, StartScene, TableScene, VerdictScene, W, load_rules
from ui.theme import Theme


def _click(scene, rect):
    ev = pygame.event.Event(pygame.MOUSEBUTTONDOWN, {"pos": rect.center, "button": 1})
    return scene.handle(ev)


def _key(scene, key):
    ev = pygame.event.Event(pygame.KEYDOWN, {"key": key})
    return scene.handle(ev)


def _choose(clickables):
    """Pick a clickable that makes progress toward a verdict."""
    for tag in ("serve", "cook", "blind", "refill", "sweep", "end"):
        for c in clickables:
            if c["tag"] == tag:
                return c
    # sub-selection clickables (hand_card / course / whim_card / refill_card / ...)
    return clickables[0] if clickables else None


def test_full_game_headless_reaches_verdict():
    pygame.init()
    surface = pygame.Surface((W, H))
    theme = Theme()
    state = new_game(["A", "B"], load_cards(), load_rules(), seed=7)
    scene = PassScene(theme, state)

    steps = 0
    while steps < 8000:
        steps += 1
        scene.draw(surface)
        if isinstance(scene, VerdictScene):
            break
        if isinstance(scene, StartScene):
            scene = _key(scene, pygame.K_RETURN) or scene
        elif isinstance(scene, PassScene):
            scene = _click(scene, pygame.Rect(0, 0, 1, 1)) or scene
        elif isinstance(scene, TableScene):
            choice = _choose(scene.clickables)
            if choice is None:
                break
            scene = _click(scene, choice["rect"]) or scene
        else:
            break

    assert isinstance(scene, VerdictScene), (
        f"did not reach verdict in {steps} steps (final scene: {type(scene).__name__})"
    )
    # verdict must render without error and report a winner
    scene.draw(surface)
    assert scene.winners


def test_privacy_no_leak_between_seats():
    """A non-current player's view must not expose hidden info via the UI path."""
    pygame.init()
    theme = Theme()
    state = new_game(["Alice", "Bob"], load_cards(), load_rules(), seed=3)
    scene = TableScene(theme, state)
    scene.state.current = 1  # Bob's turn
    from game.state import view

    v = view(scene.state, 0)  # Alice is looking
    bob = next(p for p in v["players"] if p["pid"] != v["you"])
    assert "hand" not in bob  # Bob's hand contents are hidden from Alice
    assert "hand_count" in bob  # but his card count is public
    assert "pending_refill" not in v  # only the current player sees their draw
    assert "pending_whim" not in v
