# Agent guide

## Layout

- `skills/<name>/SKILL.md`: one folder per installable skill; `name` must match the folder.
- `skills/<name>/references/`: pages a skill loads on demand.
- `docs/PLAN.md`: roadmap. `docs/decisions/`: numbered decision records.
- `skills/t3-chief/scripts/`: shipped with the skill, no dependencies. `chief.mjs` is the only entry point; `events.mjs` listens to T3, `brief.mjs` prints the wake brief, `night.mjs` runs the night shift, `memory.mjs` lints, `files.mjs` holds locks and git.
- `scripts/`: repo tooling. `tests/`: `node --test` suites.
- `evals/scenarios.md`: behavioral acceptance scenarios; add one for every real failure.

## Style

- Minimal comments, no function docs.
- Public functions and constants at the top of a file, helpers at the bottom.
- Skills are short, plain instructions. Link reference pages instead of growing `SKILL.md`.

## Checks

Run `npm run check` before committing. There is no CI by choice; checks run locally.
