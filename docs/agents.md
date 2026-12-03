# OpenCode Agents on this project

How OpenCode's agent system applies to cooKING — which agent to use for which
task, and the house rules any AI agent must follow while working in this repo.

## Built-in agents (OpenCode V2)

| Agent | Mode | Purpose | Use on cooKING for |
|---|---|---|---|
| **Build** (`build`) | primary | Default coding agent — full tool access | Implementation: engine code, UI, tests, git bootstrap |
| **Plan** (`plan`) | primary | Explores and plans without editing project files (may write plan files when asked) | Design debates, rule changes, architecture questions, review before big refactors |
| **General** (`general`) | subagent | Research/multi-step helper, broad tools, cannot spawn subagents | Background research tasks delegated by the main agent |
| **Explore** (`explore`) | subagent | Search-and-read only | Quick "where is X / how does Y work" lookups in the codebase |

This project's history as a worked example: the entire game design (rules v1.0 →
v1.2) was produced in **Plan mode** — read-only discussion, ten structured
design decisions, one plan document. Implementation then moved to **Build**.
That separation worked well; keep using it.

## Recommended workflow

1. **Design changes** (new mechanics, rule edits): switch to the **Plan**
   agent. Design debate first, update `docs/plan.md` (canonical spec), then
   implement. Never invent rule changes while writing engine code.
2. **Implementation**: the **Build** agent, working milestone by milestone
   from `docs/milestones.md`.
3. **Verification**: after engine work, run `npm test` (vitest); balance
   questions are explored via the engine's `playAIGame`/`playRandomGame` helpers in
   the test suite, not a separate tool.

## House rules for any agent working in this repo

1. **`docs/plan.md` is the canonical spec.** If code and spec disagree, the spec
   wins until the owner changes the spec.
2. **The Decision Log (plan.md §5) is sacred.** The chaotic rules (secret,
   retroactive, category-wide Whims; vulnerable blind draws) are deliberate
   owner choices — do not "fix" them without evidence from the engine's
   simulation helpers (`playAIGame` / `playRandomGame`).
3. **`src/engine.ts` stays pure:** no PixiJS imports, no I/O, no ambient
   randomness (seeded RNG). This is what makes the tests and a future multiplayer
   server possible.
4. **Numbers and colors live in `data/config.json`**, never hardcoded —
   balancing and theming are data edits.
5. **The deck must always sum to 400 cards** (240 individual / 140 generalist /
   20 equipment). The vitest suite asserts this from `data/cards.json`.
6. **Card backs are uniform** across all types — blind-cook secrecy is a game
   rule, so any rendering must keep face-down cards indistinguishable.

## Persistent project instructions (AGENTS.md)

OpenCode automatically loads an `AGENTS.md` file at the project root as
persistent guidance for every session (global → project → nested scopes; see
https://opencode.ai/docs/instructions/). This `docs/agents.md` is the
human-readable documentation; it is not auto-loaded.

Once the engine exists and there are real build commands, create a root
`AGENTS.md` with the short operational version of the house rules, e.g.:

```md
# cooKING
- Spec: docs/plan.md is canonical; respect its Decision Log.
- Run `npm test` (vitest) after changing src/engine.ts.
- src/engine.ts must not import PixiJS or perform I/O.
- Deck totals must remain 400 (tests/engine.test.ts asserts it).
```

Tip: the `instructions` array in `opencode.jsonc` can also pull in extra files
or globs (e.g. `"docs/*.md"`), and `CLAUDE.md` is read as a fallback if no
`AGENTS.md` exists in a directory.
