# Operations and T3 integration

Target: T3 Code 0.1.16 or later; validate live capabilities at startup. This file describes behavior, not an MCP schema.

## Setup

1. Enable Settings → Labs → Thread groups on the relevant T3 machine(s). Create/pin a Chief thread; set its auto-settle behavior to Never if desired. Launch from a normal top-level conversation, not a delegated child. Confirm group identity, not just its display name. Groups with all threads settled can be hidden, and the same name can identify another group.
2. Find an existing wiki. Otherwise propose a local directory such as `~/.t3-chief/<project-slug>/` (expand to absolute path on the execution host). Use a separate root per logical project. Ask before first write if location is not authorized. Keep it outside worker worktrees; verify read access from each worker. Cross-machine groups do not imply shared filesystem access. Start same-machine only unless an explicit synchronization or read-access mechanism is available.
3. In `PROJECT.md` store the project purpose, absolute memory root, Chief link and environment, T3 group identity if returned, allowed repository/project IDs and locations, stable instructions, allowed actions, model preferences, concurrency budget (default proposal: 2 implementation workers), tracker and optional skill locations. Unknown values stay unknown. Do not hardcode a model that is not available. Never record tokens.
4. Discover live T3 tool schemas. Useful names include `t3_thread_list`, `t3_thread_read`, `t3_thread_launch`, `t3_thread_send`, `t3_thread_organize`, `delegate_task`, `orchestrator_capabilities`, `schedule_task`; availability and exact arguments vary. Use returned links verbatim. Read a specific thread before making claims about it. T3's instructions require explicit user authorization for new top-level threads; use native workspace strategy for isolated worktrees, not shell-created worktrees in lieu of T3 binding. For native delegation follow its own capability and completion instructions.
5. Offer to organize identified existing threads into the group; do not move unrelated threads. Verify membership from tools or UI. Where group metadata is missing, keep an explicit allowlist of known thread links in `routes.md`; this is not a runtime registry. No custom daemon is needed for the initial experiment.

## Route by task continuity

| Incoming request | Default |
| --- | --- |
| Product discussion, simple question | Answer here using relevant memory and evidence |
| Follow-up on a PR, investigation, or earlier task | Read and resume that thread |
| Distinct feature, research effort, or bug | New persistent grouped thread |
| Clean independent review or one-off bounded research | Fresh subagent or dedicated review thread |
| Large change with dependencies | Spec coordinator thread; see engineering reference |
| Status, correction, cancellation | Reconcile existing work; no new implementation by default |

Prefer continuity of the task, not immortal department threads. Reuse a thread when the old context is still useful; when it is stale, create a successor with relevant pointers and link its predecessor. Do not archive the original automatically. Before launch, check relevant active and settled threads, and consult routes. Archived threads cannot receive messages until unarchived; do not reopen without authorization. A top-level launch from a grouped normal thread ordinarily inherits its group when enabled. Delegated subagents do not automatically join groups.

## Worker brief template

```
Project: <name>; Chief: <exact returned link>; work ID: <stable local correlation>
User request (verbatim):
<original text>
Intent interpretation: <brief; label uncertainty>
Goal / non-goals: <...>
Target: <project/repo, branch/base, workspace, task/spec reference>
Read first: <absolute PROJECT.md and selected wiki pages; repo steering; prior thread/PR links>
Constraints / authorized actions: <...>
Acceptance evidence: <observable result; relevant checks; no invented claims>
Report: outcome, artifact/commit/PR links, checks run and results, remaining risks or blockers,
         suggested durable notes with evidence. Stop at scope boundary; no recursive delegation
         unless explicitly authorized. Do not edit the canonical wiki.
Completion: rely on verified native wake for this run; if unavailable and permitted, send
         one terminal-result message to Chief referencing this work ID. Do not send routine acks.
```

A worker may be directly steered by the user; newer direct instructions supersede the old brief for its scope. Report material changes. Do not assume it can send cross-environment messages or read arbitrary paths. If delivery fails, leave a clear result in its own thread.

## Notifications and recovery

Use native completion notification when the actual launch/send schema and response confirm it. Do not assume persistent thread launches and existing-thread sends have identical wake semantics. Test both separately in the smoke tests. If the only available supported fallback is worker self-report, request one result message; this cannot cover process crashes. Never enable both notification paths blindly. Do not keep a waiting/polling chief loop. If a wait is needed for a genuinely blocking foreground dependency, use the bounded native mechanism and follow host instructions; otherwise end the turn.

If a dispatch response is lost, inspect current threads/target conversation using the correlation ID, and any supported idempotency key before retrying. Do not treat a timeout as a failed launch. Store only nonterminal handoff breadcrumbs and notification deduplication references in `handoffs.md`, if needed. Use live T3 state to decide what happened. If the work may already be running and cannot be verified, ask before repeating it.

A run can end without satisfying the user's task. Read its final output, checks, and unresolved questions. Record handled run/event references so duplicate wakes do not retrigger a task. On next user turn or an explicitly authorized schedule, reconcile known relevant threads and newly changed conversations. Paginate bounded reads where supported; never assume a truncated transcript is complete. If direct messages, crashed workers, or stale permissions make state uncertain, mark it unknown. Do not promise exactly-once processing: the skill is model-driven.

## Optional shared context and schedule

For manually created worker threads, bootstrap with the shared `PROJECT.md` path. With approval, add a small pointer to each participating repository's existing `AGENTS.md` / `CLAUDE.md` (whichever the provider honors); do not duplicate the wiki or replace existing steering. A provider with restricted filesystem access may require a project-visible read-only copy or explicit attachment. This is not a security boundary or automatic group-wide memory injection.

After the manual workflow passes, offer a native scheduled memory reconciliation (e.g. once nightly, only if new material exists where preconditions are supported). Use a dedicated fresh-session memory thread if desired, but give it only candidate-note duties; Chief remains canonical writer. Alternatively schedule the Chief itself if it will not overlap with user work. Never create schedules automatically; a sleeping Mac/offline server or exhausted provider quota may prevent execution. Do not create a scheduled task that launches unrelated implementation.
