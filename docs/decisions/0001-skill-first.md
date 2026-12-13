# 0001: Skill first, on stock T3 Code

Date: 2026-12-13

## Context

The goal is Claude Projects behaviour in T3 Code: a pinned project chat that starts one thread per activity, follows them and keeps shared memory. The user wants to install it on any machine.

As of `pingdotgg/t3code@0449784`, T3 Code already has most of the primitives:

- Agents can launch, message, read and settle top-level threads (`t3_thread_launch`, `t3_thread_send`, `t3_thread_read`, `t3_thread_organize`).
- A thread an agent starts joins the starter's thread group (Labs, beta). Agents can also set a thread's group with `t3_thread_group` and see groups in `t3_thread_list`. Groups can be pinned.
- `t3_thread_launch` takes `notifyOnCompletion`, which wakes the launcher when the thread's first run ends, and `outputSchema`, which makes the thread return a structured result through `t3_submit_output`.
- Pinned threads, snooze, `schedule_task`, `delegate_task`, worktrees and linked machines.
- Agents load skills from `~/.claude/skills` and `~/.agents/skills`.
- Durable workflows in `~/.t3/workflows/*.ts` (Labs).
- A custom frontend can replace the bundled web UI (View → Use Custom Frontend).

## Options

1. **Agent skills on stock T3 Code.** Portable, nothing to build or keep in sync with upstream. Limited to what the tools and sidebar already show.
2. **Fork T3 Code.** Full control over UI and server, but a 35k-file monorepo to rebase on every release, under T3's trademark rules.
3. **Standalone app talking to T3's server.** Own UI, but couples to an internal protocol with no stability promise.

## Decision

Option 1. The coordinator and thread behaviour live in `skills/` and install with a copy or symlink. Later phases may add a T3 workflow for durable report-backs and, only if the sidebar proves too limiting, a custom frontend built from a fork of `apps/web`. Neither changes the skills.

## Consequences

- Works on any machine with T3 Code and a skill-capable provider (Claude Code, Codex, OpenCode).
- Behaviour is probabilistic instructions, not enforced code.
- Needs T3 Code v0.1.16 or newer for groups, completion wakes and structured results.
