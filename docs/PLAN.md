# Plan

## Goal

Claude Projects in T3 Code: talk to one pinned project chat; it starts a thread per activity, follows each one, relays results and remembers what the project learned. Installable on any machine as agent skills. See [ADR 0001](decisions/0001-skill-first.md).

## Feature map

| Claude Projects                   | T3 Chief                                         | Phase |
| --------------------------------- | ------------------------------------------------ | ----- |
| Project chat with coordinator     | Pinned thread running `t3-chief`                 | 1     |
| One thread per activity           | `t3_thread_launch`, auto-joined to the group     | 1     |
| Thread brief with user's words    | Brief format in `t3-chief/references`            | 1     |
| Thread reports back               | `t3-chief-thread` report format                  | 1     |
| Project memory                    | `.t3-chief/memory/` wiki with `MEMORY.md` index  | 1     |
| Resolve / remind                  | Settle, snooze, `schedule_task`                  | 1     |
| Coordinator wakes on thread done  | Native wake, or a T3 workflow if unreliable      | 2     |
| Decision cards                    | Workflow `ask`, or plain questions               | 2     |
| Spec, tickets, retro procedures   | Matt Pocock's skills, read by path if installed  | 3     |
| Project overview UI               | Custom frontend from a fork of `apps/web`        | 4     |

## Phases

0. **Scaffold** (this PR): repo layout, skill stubs, checks, install script, plan.
1. **Core loop**: write the coordinator and thread skills properly, dogfood on one real project, record what breaks.
2. **Durable report-back**: verify whether launched threads wake the project chat; if not, add `workflows/` with a T3 workflow the installer copies to `~/.t3/workflows/`.
3. **Engineering procedures**: route large work through spec, tickets, implement and retro, drawing on Matt Pocock's `chief-of-staff` and related skills.
4. **Optional UI**: only if the sidebar is the bottleneck, a custom frontend with a project view (pinned chat, thread cards, memory panel).

## Open questions

- Which T3 version and providers the user runs day to day.
- Whether thread groups are on for every machine in use.
- Where memory should live when a project spans several repos.

## Sources (reviewed 2026-12-13)

- T3 Code: `docs/user/thread-sidebar.md`, `docs/user/subagents.md`, `docs/user/custom-frontends.md`, `skills/t3-workflows/SKILL.md`, `packages/provider-core/src/server/orchestrationInstructions.ts` at `pingdotgg/t3code@0449784`.
- Matt Pocock, `skills/in-progress/chief-of-staff/SKILL.md` in `mattpocock/skills`.
