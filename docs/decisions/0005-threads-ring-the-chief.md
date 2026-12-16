# 0005: Threads ring the Chief

Date: 2026-12-16

## Context

ADR 0002 made the sync the only reliable way for the Chief to learn about follow-up runs and direct conversations, driven by a 15-minute scheduled task. The user found that too slow: in Claude Projects they chat in a thread and the coordinator knows about it at once.

T3 never wakes a sender, but `t3_thread_send` starts a turn in an idle target whose modes are within the sender's ([source](https://github.com/pingdotgg/t3code/blob/main/apps/server/src/mcp/toolkits/orchestrator/tools.ts)). Other T3 coordinators use this: `sanztheo/t3-orchestration` sends a one-line signal from a Claude Code `Stop` hook, and `mr-karan/t3-captain` escalates from its orchestrator with `t3_thread_send`.

## Decision

1. **Every project thread rings the Chief at the end of every turn**: its last tool call is `$t3-chief signal: <link> ended a turn.`, mode `queue`. It is an instruction in `t3-chief-thread`, not a hook, so it works on every provider.
2. **The signal carries no content.** The Chief waits for the sender's run, then runs the sync as on any turn. The ledger still decides what was seen, so a duplicate or lost signal costs a turn or a delay, never a result.
3. **No loops.** On a signal or scheduled turn the Chief never messages a thread unless the user's own words asked for it.
4. **The scheduled sync stays as the backstop** for refused sends, failed runs and threads without the skill.
5. **Questions get short refs.** The ledger gives each tracked thread a number, never reused, so the user can answer several questions in one message. The Chief asks with a provider question card only on turns the user started, because a waiting Chief refuses signals.
6. **The Chief marks itself unread** when a signal or scheduled turn has something for the user.

## Consequences

- Results and direct conversations reach the Chief within about a minute instead of one schedule period.
- Each thread turn costs one short Chief turn, also when nothing needs the user.
- The Chief and its threads must run in the same runtime and interaction mode, or signals are refused.
- Not yet checked live: that a send made as a thread's last call reaches an idle Chief on Claude and Codex, and how long the run takes to end after it.
