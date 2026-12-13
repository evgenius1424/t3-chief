# Plan

## Goal

Claude Projects in T3 Code: talk to one pinned project chat; it starts a thread per activity, follows each one, relays results and remembers what the project learned. Installable on any machine as agent skills. See [ADR 0001](decisions/0001-skill-first.md).

## Feature map

| Claude Projects                   | T3 Chief                                         | Phase |
| --------------------------------- | ------------------------------------------------ | ----- |
| Project                           | Thread group (`t3_thread_group`), pinnable       | 1     |
| Project chat with coordinator     | Pinned thread running `t3-chief`                 | 1     |
| One thread per activity           | `t3_thread_launch`, auto-joined to the group     | 1     |
| Thread brief with user's words    | Brief format in `t3-chief/references`            | 1     |
| Coordinator wakes on thread done  | `notifyOnCompletion` on launch                   | 1     |
| Thread reports back               | `outputSchema` + `t3_submit_output`              | 1     |
| Project memory                    | `.t3-chief/memory/` wiki with `MEMORY.md` index  | 1     |
| Resolve / remind                  | Settle, snooze, `schedule_task`                  | 1     |
| Durable multi-step activities     | A T3 workflow, if wakes prove too lossy          | 2     |
| Decision cards                    | Workflow `ask`, or plain questions               | 2     |
| Spec, tickets, retro procedures   | Matt Pocock's skills, read by path if installed  | 3     |
| Project overview UI               | Custom frontend from a fork of `apps/web`        | 4     |

## Phases

0. **Scaffold** (this PR): repo layout, skill stubs, checks, install script, plan.
1. **Core loop**: write the coordinator and thread skills properly, dogfood on one real project, record what breaks.
2. **Durable report-back**: `notifyOnCompletion` is best effort. If dogfooding shows lost wakes, add `workflows/` with a T3 workflow the installer copies to `~/.t3/workflows/`.
3. **Engineering procedures**: route large work through spec, tickets, implement and retro, drawing on Matt Pocock's `chief-of-staff` and related skills.
4. **Optional UI**: only if the sidebar is the bottleneck, a custom frontend with a project view (pinned chat, thread cards, memory panel).

## Requirements

T3 Code v0.1.16 or newer (released 2026-12-12), with **Settings → Labs → Thread groups** on for every machine the project uses.

## Open questions

- Which providers the user runs day to day.
- How reliable `notifyOnCompletion` is in practice.
- Where memory should live when a project spans several repos.

## Sources (reviewed 2026-12-13)

- T3 Code: `docs/user/thread-sidebar.md`, `docs/user/subagents.md`, `docs/user/custom-frontends.md`, `skills/t3-workflows/SKILL.md`, `packages/provider-core/src/server/orchestrationInstructions.ts`, `apps/server/src/mcp/toolkits/` and `packages/contracts/src/orchestratorMcp.ts` at `pingdotgg/t3code@0449784` and tag `v0.1.16`.
- Matt Pocock, `skills/in-progress/chief-of-staff/SKILL.md` in `mattpocock/skills`.
