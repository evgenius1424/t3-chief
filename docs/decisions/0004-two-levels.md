# 0004: Two levels of threads

Date: 2026-12-13

## Context

ADR 0002 put every ticket in its own top-level thread. On the user's real learnbefore project, one request became seven sidebar rows: the activity thread launched five ticket threads, none carrying a work id, so the Chief's sync never saw them and nothing settled them. The user asked for the Claude Projects shape instead: the project chat, one thread per activity, and subagents below that.

T3's `delegate_task` subagents open under their parent with their own composer, can run in an isolated worktree or on another model, and always deliver their completion to the parent ([T3 docs](https://github.com/pingdotgg/t3code/blob/main/docs/user/subagents.md)).

## Decision

Supersedes point 1 of ADR 0002.

1. **The sidebar holds the Chief and one top-level thread per activity.** Only the Chief starts top-level threads.
2. **Everything below an activity runs as `delegate_task` subagents** of that activity thread: tickets, integration, review, fixes. The user can still open and steer each one.
3. **A ticket becomes a top-level thread only when the user asks**, with a minted work id so the sync tracks it.

## Consequences

- The sync tracks one thread per activity; ticket completions are durable because they go to the parent.
- The activity thread owns settling its subagents; the Chief settles the activity thread.
- T3 has no operation that turns a subagent into a top-level thread. A ticket that outgrows its subagent becomes a new top-level thread briefed from the subagent's report and link, with a work id. Its history stays in the subagent ([v0.1 review](../release/v0.1.md#two-level-architecture)).
