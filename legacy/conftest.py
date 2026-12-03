"""Force pygame's dummy video driver so UI tests run headless in CI.

Setting this before pygame is imported lets `ui.app` (and any Surface drawing)
run without a real display. No window is ever opened by the test suite.
"""
import os

os.environ.setdefault("SDL_VIDEODRIVER", "dummy")
