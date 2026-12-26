# Plan

## Goal

Claude Projects in T3 Code: one long-lived assistant in a pinned project chat where you think and hand off work, visible threads you can also talk to directly, and a memory that keeps what the project learned and improves itself. Local files, any provider, nothing forked. See ADRs [0001](decisions/0001-skill-first.md), [0002](decisions/0002-visible-threads-and-reconciliation.md), [0003](decisions/0003-correctness-boundaries.md), [0004](decisions/0004-two-levels.md), [0006](decisions/0006-silent-gated-sync.md), [0008](decisions/0008-live-events-in-the-gate.md) and [0009](decisions/0009-one-long-lived-assistant.md).

## Feature map

| Claude Projects | T3 Chief |
| --- | --- |
| Project | A project home in `~/.t3-chief/projects/<slug>/` plus a T3 thread group |
| Project chat | The thread named as Chief in `project.json`, running `t3-chief` |
| Threads you can open and steer | One top-level thread per activity running `t3-chief-thread`; tickets are subagents under it, each with its own composer |
| The coordinator learns what happened | A scheduled task bound to the Chief runs `chief.mjs listen` as its gate, which holds T3's live events open and starts a turn the moment something needs it; the sync diffs `t3 thread list` against a ledger of processed runs and positions |
| Shared memory | `memory/` in the project home, a git repo, dated and sourced entries |
| Memory that improves itself ("dreams") | The night shift: a separate nightly thread, merged by `chief.mjs night` only when no user entry was lost or changed |
| Overview grouped by who has to act | The board in `chief.mjs wake` |
| Reminders | `chief.mjs remind` |
| Project instructions | `PROJECT.md`, read by every thread |
| Decision cards | Questions from `needsUser` and `waitingForInput`, numbered by thread ref and answerable in one message; a provider question card when the user is present |
| Threads resolve when done, reopen on demand | The Chief settles finished threads; you reopen one by writing in it |

## Phases

1. **Core loop** (done): skills, project home, sync script, acceptance scenarios, local checks.
2. **Experiments** (done): E1 to E5 on T3 Code 0.1.16, a scenario pilot, a [correctness pass](correctness/2026-12-13-review.md) and a live check with thread groups on.
3. **Dogfood** (next) on one real project for two weeks. Every failure becomes a scenario in `evals/scenarios.md`.
4. **Eval harness**: drive the scenarios with `t3 thread send --wait --json` and assert on T3 state, the ledger and memory diffs. Then a longitudinal synthetic project.
5. **Long-lived assistant** (0.2, built): live events, `wake`, reminders, lessons on trial, night shift. Next: a week of real use with Claude and Codex, watching the friction log.
6. **Later, only with evidence**: MCP Events once they work without a monthly sign-in, a workflow for durable sends, per-role model choice.

## Requirements

T3 Code v0.1.18 (or 0.1.17) with **Settings → Labs → Thread groups** on, Node 22 for `chief.mjs`, and `git`.

## Open questions

- How Codex follows the skills in live use.
- How often launch wakes are lost in daily use, beyond server restarts.
- Whether launched threads always join the launcher's group in daily use.

Answered by experiment on T3 Code 0.1.16 (2026-12-13, [write-up](experiments/2026-12-13-p0.md)): the gate script can be set only in the app's scheduled task form; Claude and Codex threads in `full-access` read and write `~/.t3-chief`, while `auto-accept-edits` needs approval to read outside the project.
