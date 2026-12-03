"""cooKING — entry point.

Launches the pygame-ce hotseat UI (M2+). For the terminal client, run
``uv run python cli.py`` instead.

For the engine design doc, see ``docs/plan.md``; the roadmap is in
``docs/milestones.md``.
"""
from __future__ import annotations

from ui.app import main as run_ui

if __name__ == "__main__":
    run_ui()
