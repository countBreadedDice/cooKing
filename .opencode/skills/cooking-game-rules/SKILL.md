---
name: cooKING Rules
description: Authoritative rules reference for cooKING. Use whenever a task touches scoring, moves, the King's Whim, deck composition, or balance — to avoid inventing or contradicting rules.
---

# cooKING Rules (v1.2)

The full, current rules are in `docs/plan.md` — treat it as the single source of
truth. This skill is the short pointer so the agent never guesses mechanics.

## Non-negotiables (Decision Log, docs/plan.md §5)
Do NOT "fix" these without `sim.py` evidence — they are deliberate owner choices:
- Whims are **secret until scoring**, **retroactive**, and **blind cards are
  vulnerable** to them.
- **Generalist Whims** are allowed at full power (a whole category, −5 per card).
- Endgame is a **race**: first to serve all three courses ends it; others get one
  final turn.

## Quick scoring (served courses, per card)
- base +1 · individual featured exact +5 · category match (individual or
  generalist) +3 · equipment +2 (max 1 per course) · Whim hit −5 per card.
- Unserved courses score +1 only; Whims ignore them.
- Hand: −1 per remaining card.

## Deck
- 400 cards: 120 individual (15 per category) · 32 generalist (4 variants per
  category) · 20 equipment (5%). Categories: meat, seafood, vegetable, fruit,
  dairy (covers eggs), grain_pastry, herb_spice, sweet.
- Featured cards (3 per course, revealed at start) are **individuals only**.

Always cross-check rule changes against `docs/plan.md` before implementing.
