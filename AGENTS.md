# cooKING

- Spec: `docs/plan.md` is canonical; respect its Decision Log (docs/plan.md §5).
- Run `uv run pytest` after changing `game/` — deck must stay 400 cards.
- `game/` must not import pygame or perform I/O; the engine stays pure.
- Numbers and colors live in `data/config.json` (loaded by `game/rules.py` and `ui/theme.py`), never hardcoded.
- Card backs are uniform across all types — blind-cook secrecy is a rule.
- UI entry point: `uv run python main.py` (hotseat). Terminal client: `uv run python cli.py`.
- Milestones: `docs/milestones.md`. Design changes go through Plan mode first.
