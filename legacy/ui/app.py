"""cooKING pygame-ce UI — M2 hotseat, placeholder art.

Scenes: Start -> Pass (privacy) -> Table -> Verdict. The Table scene renders
ONLY ``view(state, current)`` so a player never sees another seat's hand, the
deck, blind-card identities, or any Whim's banned card (docs/plan.md §7.3).
All game colors come from ``config.json`` via ``ui.theme.Theme``.

Run with: ``uv run python main.py``
"""
from __future__ import annotations

import json
from pathlib import Path

import pygame

from game.cards import load_cards
from game.moves import Move, apply
from game.rules import Rules
from game.scoring import score_game
from game.state import COURSES, new_game, view

from .render import draw_button, draw_card, draw_text, tag
from .theme import Theme

W, H = 1280, 800
PAD = 16
TITLE_H = 34

CONFIG_PATH = Path(__file__).resolve().parent.parent / "data" / "config.json"


def load_rules() -> Rules:
    data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    return Rules.from_config(data["tunables"])


# --------------------------------------------------------------------------- #
# Scene protocol: handle(event) -> Optional[Scene]; draw(surface) -> None
# --------------------------------------------------------------------------- #
class Scene:
    def __init__(self, theme: Theme) -> None:
        self.theme = theme

    def handle(self, event) -> Scene | None:
        return None

    def draw(self, surface: pygame.Surface) -> None:
        raise NotImplementedError


class StartScene(Scene):
    def __init__(self, theme: Theme) -> None:
        super().__init__(theme)
        self.players = 2

    def handle(self, event) -> Scene | None:
        if event.type != pygame.KEYDOWN:
            return None
        if event.key in (pygame.K_LEFT, pygame.K_DOWN):
            self.players = max(2, self.players - 1)
        elif event.key in (pygame.K_RIGHT, pygame.K_UP):
            self.players = min(8, self.players + 1)
        elif pygame.K_2 <= event.key <= pygame.K_8:
            self.players = event.key - pygame.K_0
        elif event.key == pygame.K_RETURN:
            names = [f"Player {i + 1}" for i in range(self.players)]
            state = new_game(names, load_cards(), load_rules(), seed=42)
            return PassScene(self.theme, state)
        return None

    def draw(self, surface: pygame.Surface) -> None:
        surface.fill(self.theme.special["table_felt"])
        draw_text(surface, "cooKING", (W // 2, 180), 72, anchor="center")
        draw_text(surface, "Compose a three-course meal for the Hermit King",
                  (W // 2, 250), 22, self.theme.contrast(self.theme.special["table_felt"]),
                  anchor="center")
        draw_text(surface, f"Players:  {self.players}   (<- / -> to change, ENTER to start)",
                  (W // 2, 420), 28, anchor="center")
        draw_text(surface, "Hotseat: pass the device between turns",
                  (W // 2, 470), 18, self.theme.contrast(self.theme.special["table_felt"]),
                  anchor="center")


class PassScene(Scene):
    def __init__(self, theme: Theme, state) -> None:
        super().__init__(theme)
        self.state = state

    def handle(self, event) -> Scene | None:
        if event.type in (pygame.KEYDOWN, pygame.MOUSEBUTTONDOWN):
            return TableScene(self.theme, self.state)
        return None

    def draw(self, surface: pygame.Surface) -> None:
        surface.fill(self.theme.special["table_felt"])
        name = self.state.players[self.state.current].name
        draw_text(surface, "Pass the device to", (W // 2, 300), 28, anchor="center")
        draw_text(surface, name, (W // 2, 360), 56, anchor="center")
        draw_text(surface, "Press any key or click to continue",
                  (W // 2, 460), 20, self.theme.contrast(self.theme.special["table_felt"]),
                  anchor="center")


class TableScene(Scene):
    def __init__(self, theme: Theme, state) -> None:
        super().__init__(theme)
        self.state = state
        self.mode = "action"
        self.selected_card: str | None = None
        self.clickables: list[dict] = []

    # -- move application --------------------------------------------------- #
    def _apply(self, move: Move) -> Scene | None:
        try:
            if move.kind == "end_turn":
                self.state = apply(self.state, move)
                if self.state.phase == "done":
                    return VerdictScene(self.theme, self.state)
                return PassScene(self.theme, self.state)
            self.state = apply(self.state, move)
        except ValueError:
            return None  # illegal (shouldn't happen) — stay put, no crash
        self.mode = "action"
        self.selected_card = None
        if self.state.phase == "done":
            return VerdictScene(self.theme, self.state)
        return None

    def handle(self, event) -> Scene | None:
        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            for c in self.clickables:
                if c["rect"].collidepoint(event.pos):
                    return self._activate(c)
        return None

    def _activate(self, c: dict) -> Scene | None:
        tag, data = c["tag"], c["data"]
        if tag == "cook":
            self.mode, self.selected_card = "cook_pick_card", None
        elif tag == "blind":
            self.mode = "blind_pick_course"
        elif tag == "refill":
            return self._apply(Move("refill"))
        elif tag == "sweep":
            return self._apply(Move("sweep"))
        elif tag == "serve":
            return self._apply(Move("serve", course=data))
        elif tag == "end":
            return self._apply(Move("end_turn"))
        elif tag == "cancel":
            self.mode = "action"
        elif tag == "hand_card":
            self.selected_card = data
            self.mode = "cook_pick_course"
        elif tag == "course":
            return self._apply(Move("cook", course=data, inst_id=self.selected_card))
        elif tag == "blind_course":
            return self._apply(Move("blind_cook", course=data))
        elif tag == "whim_card":
            return self._apply(Move("place_whim", course=self.state.pending_whim, inst_id=data))
        elif tag == "refill_card":
            return self._apply(Move("refill_keep", inst_id=data))
        return None

    # -- layout helpers ----------------------------------------------------- #
    @staticmethod
    def _grid(x: int, y: int, count: int, cw: int, ch: int, gap: int, cols: int):
        rects = []
        for i in range(count):
            col = i % cols
            row = i // cols
            rects.append(pygame.Rect(x + col * (cw + gap), y + row * (ch + gap), cw, ch))
        return rects

    def draw(self, surface: pygame.Surface) -> None:
        self.clickables = []
        theme = self.theme
        surface.fill(theme.special["table_felt"])
        v = view(self.state, self.state.current)
        you = v["players"][v["you"]]

        mode = "refill_pick" if self.state.pending_refill else (
            "whim_pick_card" if self.state.pending_whim is not None else self.mode
        )

        # title bar
        draw_text(surface, f"cooKING  —  {you['name']}'s turn", (PAD, 6), 22)
        draw_text(surface, f"{v['phase']}  |  turn {v['turn']}  |  deck {v['deck_count']}",
                  (W - PAD, 6), 18, anchor="topright")

        # featured rows (3 columns)
        lane_w = (W - 2 * PAD - 2 * PAD) // 3
        for i, course in enumerate(COURSES):
            x = PAD + i * (lane_w + PAD)
            draw_text(surface, f"Featured {course}", (x, TITLE_H + 4), 18)
            feats = v["featured"][course]
            rects = self._grid(x, TITLE_H + 30, len(feats), 92, 56, 8, 3)
            for rect, card in zip(rects, feats):
                draw_card(surface, rect, card, theme)
            whim = v["whims"][course]
            if whim:
                label = "SPECIFIC" if whim["scope"] == "specific" else "CATEGORY-WIDE"
                tag(surface, rects[0] if rects else pygame.Rect(x, TITLE_H + 30, 0, 0),
                    f"WHIM: {label}")

        # current player's course zones
        cy = 200
        for i, course in enumerate(COURSES):
            x = PAD + i * (lane_w + PAD)
            info = you["courses"][course]
            label = f"{course}{'  (SERVED)' if info['served'] else ''}"
            draw_text(surface, label, (x, cy), 18)
            cards = info["face_up"]
            blind = info["face_down_count"]
            rects = self._grid(x, cy + 26, len(cards) + blind, 84, 60, 8, 4)
            for rect, card in zip(rects, cards):
                draw_card(surface, rect, card, theme)
            for rect in rects[len(cards):]:
                draw_card(surface, rect, None, theme, face_down=True)

        # opponents summary
        oy = cy
        for p in v["players"]:
            if p["pid"] == v["you"]:
                continue
            served = "+".join(p["served"]) or "-"
            draw_text(surface, f"{p['name']}: {p['hand_count']} cards | served: {served}",
                      (W - PAD, oy), 16, anchor="topright")
            oy += 22

        # central row
        ry = 410
        draw_text(surface, f"The Row ({len(v['row'])} cards)", (PAD, ry), 18)
        rects = self._grid(PAD, ry + 26, len(v["row"]), 84, 56, 8, 12)
        for rect, card in zip(rects, v["row"]):
            draw_card(surface, rect, card, theme)

        # hand
        hy = 520
        draw_text(surface, f"Your hand ({len(you['hand'])})", (PAD, hy), 18)
        hand_rects = self._grid(PAD, hy + 26, len(you["hand"]), 104, 70, 10, 10)

        # action panel
        ay = 660
        if mode == "action":
            self._draw_action_panel(surface, ay, v)
        elif mode == "cook_pick_card":
            draw_text(surface, "Cook: choose a card from your hand", (PAD, ay), 18,
                      theme.contrast(theme.special["table_felt"]))
            for rect, card in zip(hand_rects, you["hand"]):
                draw_card(surface, rect, card, theme, highlight=True)
                self.clickables.append({"rect": rect, "tag": "hand_card",
                                       "data": card["inst_id"]})
            self._cancel_button(surface, ay)
        elif mode == "cook_pick_course":
            draw_text(surface, "Cook: choose a course", (PAD, ay), 18,
                      theme.contrast(theme.special["table_felt"]))
            self._course_buttons(surface, ay, you, "course")
            self._cancel_button(surface, ay)
        elif mode == "blind_pick_course":
            draw_text(surface, "Blind cook: choose a course (face-down, even to you)",
                      (PAD, ay), 18, theme.contrast(theme.special["table_felt"]))
            self._course_buttons(surface, ay, you, "blind_course")
            self._cancel_button(surface, ay)
        elif mode == "whim_pick_card":
            draw_text(surface, "Place the King's Whim: ban one of YOUR cards",
                      (PAD, ay), 18, theme.contrast(theme.special["table_felt"]))
            for rect, card in zip(hand_rects, you["hand"]):
                draw_card(surface, rect, card, theme, highlight=True)
                self.clickables.append({"rect": rect, "tag": "whim_card",
                                       "data": card["inst_id"]})
        elif mode == "refill_pick":
            draw_text(surface, "Refill: keep ONE, discard the other to the Row",
                      (PAD, ay), 18, theme.contrast(theme.special["table_felt"]))
            for rect, card in zip(hand_rects[:2], v["pending_refill"]):
                draw_card(surface, rect, card, theme, highlight=True)
                self.clickables.append({"rect": rect, "tag": "refill_card",
                                       "data": card["inst_id"]})

    # -- action buttons ----------------------------------------------------- #
    def _course_buttons(self, surface, ay, you, tag_name):
        x = PAD
        for course in COURSES:
            if you["courses"][course]["served"]:
                continue
            rect = pygame.Rect(x, ay, 150, 44)
            draw_button(surface, rect, course)
            self.clickables.append({"rect": rect, "tag": tag_name, "data": course})
            x += 162

    def _cancel_button(self, surface, ay):
        rect = pygame.Rect(W - PAD - 150, ay, 150, 44)
        draw_button(surface, rect, "Cancel")
        self.clickables.append({"rect": rect, "tag": "cancel", "data": None})

    def _draw_action_panel(self, surface, ay, v):
        moves = self._legal_kinds()
        x = PAD
        def btn(label, tag_name, data=None, enabled=True):
            nonlocal x
            rect = pygame.Rect(x, ay, 200, 44)
            draw_button(surface, rect, label, active=enabled)
            if enabled:
                self.clickables.append({"rect": rect, "tag": tag_name, "data": data})
            x += 212

        btn("Cook a card", "cook", enabled="cook" in moves)
        btn("Blind cook", "blind", enabled="blind_cook" in moves)
        btn("Refill", "refill", enabled="refill" in moves)
        btn("Sweep row", "sweep", enabled="sweep" in moves)
        for course in [m["course"] for m in moves.get("serve", [])]:
            btn(f"Serve {course}", "serve", data=course)
        btn("End turn", "end")

    def _legal_kinds(self) -> dict:
        from game.moves import legal_moves
        out: dict = {}
        for m in legal_moves(self.state):
            if m.kind == "serve":
                out.setdefault("serve", []).append({"course": m.course})
            else:
                out[m.kind] = True
        return out


class VerdictScene(Scene):
    def __init__(self, theme: Theme, state) -> None:
        super().__init__(theme)
        self.state = state
        self.scores = score_game(state)
        best = max(s.total for s in self.scores)
        self.winners = [s.name for s in self.scores if s.total == best]

    def handle(self, event) -> Scene | None:
        if event.type == pygame.KEYDOWN and event.key == pygame.K_RETURN:
            return StartScene(self.theme)
        return None

    def draw(self, surface: pygame.Surface) -> None:
        surface.fill(self.theme.special["table_felt"])
        draw_text(surface, "THE KING'S VERDICT", (W // 2, 24), 40, anchor="center")
        y = 90
        for s in self.scores:
            draw_text(surface, f"{s.name}: {s.total} pts", (PAD, y), 26)
            y += 30
            for course in COURSES:
                cs = s.courses[course]
                detail = " | ".join(
                    f"{line.name}:{line.points}" for line in cs.lines
                ) or "-"
                if cs.whim_total:
                    detail += f"  whim:{cs.whim_total}"
                status = "served" if cs.served else "UNSERVED"
                draw_text(surface, f"   {course} ({status}): {cs.subtotal}  [{detail}]",
                          (PAD, y), 15, self.theme.contrast(self.theme.special["table_felt"]))
                y += 20
            if s.hand_penalty:
                draw_text(surface, f"   hand penalty: {s.hand_penalty}", (PAD, y), 15)
                y += 20
            y += 10
        draw_text(surface, f"The King favors: {', '.join(self.winners)}",
                  (W // 2, y + 20), 30, anchor="center")
        draw_text(surface, "Press ENTER for a new game", (W // 2, y + 60), 18,
                  self.theme.contrast(self.theme.special["table_felt"]), anchor="center")


def main() -> None:
    pygame.init()
    screen = pygame.display.set_mode((W, H))
    pygame.display.set_caption("cooKING")
    theme = Theme()
    clock = pygame.time.Clock()
    scene: Scene = StartScene(theme)
    running = True
    while running:
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
                break
            nxt = scene.handle(event)
            if nxt is not None:
                scene = nxt
        scene.draw(screen)
        pygame.display.flip()
        clock.tick(30)
    pygame.quit()


if __name__ == "__main__":
    main()
