"""Minimal animation helpers for cooKING (replaces gsap in a pygame app).

M5 will expand this; the core is a Tween driven by delta-time in the main loop.
"""
from __future__ import annotations

from collections.abc import Callable


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def ease_out_cubic(t: float) -> float:
    return 1 - (1 - t) ** 3


def ease_in_out_cubic(t: float) -> float:
    if t < 0.5:
        return 4 * t * t * t
    return 1 - (-2 * t + 2) ** 3 / 2


class Tween:
    """A single value tween from start to end over a duration (seconds)."""

    def __init__(
        self,
        start: float,
        end: float,
        duration: float,
        easing: Callable[[float], float] = ease_in_out_cubic,
        on_update: Callable[[float], None] | None = None,
    ) -> None:
        self.start = start
        self.end = end
        self.duration = max(duration, 1e-6)
        self.easing = easing
        self.on_update = on_update
        self.elapsed = 0.0
        self.done = False
        self.value = start

    def update(self, dt: float) -> float:
        if self.done:
            return self.value
        self.elapsed += dt
        t = min(self.elapsed / self.duration, 1.0)
        self.value = lerp(self.start, self.end, self.easing(t))
        if self.on_update:
            self.on_update(self.value)
        if t >= 1.0:
            self.done = True
        return self.value
