# 0002: Visible threads, a project home outside repos, and reconciliation

Date: 2026-12-13

## Context

Reading T3 Code at `pingdotgg/t3code@9c07e7f`, confirmed by experiment on T3 Code 0.1.16 the same day:

- `notifyOnCompletion` wakes the launcher once, for the launched thread's first run. A server restart marks the run cancelled and no notice is sent.
- `t3_thread_send` never wakes the sender (issue 28180, closed without a fix).
- `clientRequestId` dedupes within the calling thread only, so a new Chief cannot rely on it. (Corrected in [0003](0003-correctness-boundaries.md): the scope is the thread's MCP session.)
- Thread worktrees do not contain untracked files, and committed files fork per branch.
- After `/clear` a thread forgets a loaded skill, and a skill with `disable-model-invocation` cannot be reloaded by the model itself.

The user wants to see and steer every piece of work at the thread level, in the sidebar, and to talk to the Chief and to threads interchangeably.

## Decision

1. *Superseded by [0004](0004-two-levels.md).* **All steerable work runs in visible top-level threads in the project's group.** That includes one thread per implementation ticket, launched by the activity thread. `delegate_task` is only for lookups and reviews nobody will steer.
2. **Project home outside every repository**: `~/.t3-chief/projects/<slug>/`, its own git repo, holding `PROJECT.md`, `project.json`, `memory/` and an uncommitted ledger. `~/.t3-chief/index.json` maps group ids to projects.
3. **Reconciliation over notification.** `skills/t3-chief/scripts/chief.mjs sync` diffs `t3 thread list --json` against the ledger and reports ended runs, threads waiting on the user, new messages, threads that joined or left, and lost launches. The Chief runs it every turn, and optionally from a scheduled task. Wakes are a speed-up.
4. **The Chief is a role named in `project.json`**, not a conversation. Any thread can take it over. The skill is model-invocable so it can be reloaded after compaction.
5. **Only the user's own words create decisions and preferences in memory.** Thread reports propose.

## Consequences

- ~~No result is lost as long as T3 keeps its database.~~ Overstated: the first implementation could skip runs and ack unread messages. [ADR 0003](0003-correctness-boundaries.md) states what holds now. The cost is still a sync command per Chief turn.
- The Chief learns about direct conversations within one sync.
- Node 22 and git are runtime requirements.
- If T3 adds wakes for sends, the sync stays as the safety net but runs less often.
