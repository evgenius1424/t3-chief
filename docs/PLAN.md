# Plan

## Goal

Claude Projects in T3 Code: one pinned project chat where you think and hand off work, visible threads you can also talk to directly, and a memory that keeps what the project learned. Local files, any provider, nothing forked. See [ADR 0001](decisions/0001-skill-first.md) and [ADR 0002](decisions/0002-visible-threads-and-reconciliation.md).

## Feature map

| Claude Projects | T3 Chief |
| --- | --- |
| Project | A project home in `~/.t3-chief/projects/<slug>/` plus a T3 thread group |
| Project chat | The thread named as Chief in `project.json`, running `t3-chief` |
| Threads you can open and steer | Top-level grouped threads running `t3-chief-thread`, ticket threads included |
| The coordinator learns what happened | `chief.mjs sync` diffs `t3 thread list` against a ledger; launch wakes only speed it up |
| Shared memory | `memory/` in the project home, a git repo, dated and sourced entries |
| Project instructions | `PROJECT.md`, read by every thread |
| Decision cards | Questions surfaced from `needsUser` and `waitingForInput` |

## Phases

1. **Core loop** (this change): skills, project home, sync script, acceptance scenarios, local checks.
2. **Experiments** E1 to E5 from the investigation on a real T3 install. Adjust the skills to what they show.
3. **Dogfood** on one real project for two weeks. Every failure becomes a scenario in `evals/scenarios.md`.
4. **Eval harness**: drive the scenarios with `t3 thread send --wait --json` and assert on T3 state, the ledger and memory diffs. Then a longitudinal synthetic project.
5. **Later, only with evidence**: memory consolidation runs, a workflow for durable sends, per-role model choice.

## Requirements

T3 Code v0.1.16 or newer with **Settings → Labs → Thread groups** on, Node 22 for `chief.mjs`, and `git`.

## Open questions

- Which providers you use day to day.
- Whether a scheduled task's gate script can be set from the UI (it exists in T3's data model).
- Whether worktree threads can read `~/.t3-chief` under each provider's sandbox.
- How often launch wakes are lost in practice.
