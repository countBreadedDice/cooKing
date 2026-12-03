"""Scoring — the King's verdict (docs/plan.md §3.6).

Pure: derives everything from the final state. Match bonuses never stack (a
card earns its single best bonus); equipment +2 applies to one equipment per
course; Whim hits apply per matching card, retroactively, with an optional
per-course cap. Unserved courses score the flat unserved_card value only.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from .cards import Card
from .state import COURSES, CardInstance, GameState, Whim


@dataclass
class CardLine:
    inst_id: str
    card_id: str
    name: str
    points: int
    tags: list[str] = field(default_factory=list)


@dataclass
class CourseScore:
    served: bool
    lines: list[CardLine] = field(default_factory=list)
    whim_total: int = 0
    whim_capped: bool = False
    subtotal: int = 0


@dataclass
class PlayerScore:
    pid: int
    name: str
    total: int = 0
    courses: dict[str, CourseScore] = field(default_factory=dict)
    hand_penalty: int = 0
    sweep_points: int = 0


def _whim_hits(whim_def: Card, whim_inst: CardInstance, card: Card, card_id: str) -> bool:
    """Individual/equipment Whims hit exact names; generalist Whims hit the
    whole category (equipment has no categories, so it is safe by design)."""
    if whim_def.type == "generalist":
        return bool(set(whim_def.categories) & set(card.categories))
    return whim_inst.card_id == card_id


def score_game(state: GameState) -> list[PlayerScore]:
    points = state.rules.points
    results: list[PlayerScore] = []
    for player in state.players:
        score = PlayerScore(pid=player.pid, name=player.name)
        score.hand_penalty = points["hand_card_end"] * len(player.hand)
        score.sweep_points = points["sweep_bonus"] * player.sweeps
        total = score.hand_penalty + score.sweep_points
        for course_name in COURSES:
            course = player.courses[course_name]
            course_score = CourseScore(served=course.served)
            featured_ids = {i.card_id for i in state.featured[course_name]}
            featured_cats: set[str] = set()
            for i in state.featured[course_name]:
                featured_cats.update(state.card(i).categories)
            whim: Whim | None = state.whims[course_name]
            whim_def = state.card(whim.inst) if whim else None
            equipment_bonus_given = False
            for course_card in course.cards:
                card = state.card(course_card.inst)
                if not course.served:
                    course_score.lines.append(CardLine(
                        inst_id=course_card.inst.inst_id,
                        card_id=card.id,
                        name=card.name,
                        points=points["unserved_card"],
                        tags=["unserved"],
                    ))
                    continue
                line_points = points["card_base"]
                tags = ["base"]
                if card.type == "individual":
                    if course_card.inst.card_id in featured_ids:
                        line_points += points["featured_exact"]
                        tags.append("featured_exact")
                    elif featured_cats and set(card.categories) & featured_cats:
                        line_points += points["category_match"]
                        tags.append("category")
                elif card.type == "generalist":
                    if featured_cats and set(card.categories) & featured_cats:
                        line_points += points["category_match"]
                        tags.append("category")
                elif card.type == "equipment" and not equipment_bonus_given:
                    line_points += points["equipment"]
                    tags.append("equipment")
                    equipment_bonus_given = True
                if whim and whim_def is not None and _whim_hits(
                    whim_def, whim.inst, card, course_card.inst.card_id
                ):
                    course_score.whim_total += points["whim_hit"]
                    tags.append("whim")
                course_score.lines.append(CardLine(
                    inst_id=course_card.inst.inst_id,
                    card_id=card.id,
                    name=card.name,
                    points=line_points,
                    tags=tags,
                ))
            cap = points["whim_cap_per_course"]
            if cap is not None and course_score.whim_total < -abs(cap):
                course_score.whim_total = -abs(cap)
                course_score.whim_capped = True
            course_score.subtotal = (
                sum(line.points for line in course_score.lines)
                + course_score.whim_total
            )
            score.courses[course_name] = course_score
            total += course_score.subtotal
        score.total = total
        results.append(score)
    return results
