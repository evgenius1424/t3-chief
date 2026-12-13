# Agent guide

## Layout

- `skills/<name>/SKILL.md`: one folder per installable skill; `name` must match the folder.
- `skills/<name>/references/`: pages a skill loads on demand.
- `docs/PLAN.md`: roadmap. `docs/decisions/`: numbered decision records.
- `skills/t3-chief/scripts/chief.mjs`: the sync, ledger and memory lint, shipped with the skill. No dependencies.
- `scripts/`: repo tooling. `tests/`: `node --test` suites.
- `evals/scenarios.md`: behavioral acceptance scenarios; add one for every real failure.

## Style

- Minimal comments, no function docs.
- Public functions and constants at the top of a file, helpers at the bottom.
- Skills are short, plain instructions. Link reference pages instead of growing `SKILL.md`.

## Checks

Run `npm run check` before committing. There is no CI by choice; checks run locally.
