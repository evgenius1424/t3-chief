# Agent guide

## Layout

- `skills/<name>/SKILL.md`: one folder per installable skill; `name` must match the folder.
- `skills/<name>/references/`: pages a skill loads on demand.
- `docs/PLAN.md`: roadmap. `docs/decisions/`: numbered decision records.
- `scripts/`: repo tooling.

## Style

- Minimal comments, no function docs.
- Public functions and constants at the top of a file, helpers at the bottom.
- Skills are short, plain instructions. Link reference pages instead of growing `SKILL.md`.

## Checks

Run `npm run check` before committing.
