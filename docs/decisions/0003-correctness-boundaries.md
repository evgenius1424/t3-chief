# 0003: Correctness boundaries for reconciliation, membership and provenance

Date: 2026-12-13

## Context

A correctness review ([report](../correctness/2026-12-13-review.md)) found that ADR 0002's promise, "no result is lost as long as T3 keeps its database", was stronger than the implementation: the ledger kept only the latest run, `ack` copied a fresh snapshot, a `[w-...]` title made any thread a member, and `sync --quiet` consumed pending launches. Reading T3 Code's source at `pingdotgg/t3code@2f40e7e` showed what T3 can actually support:

- Runs have dense ordinals from 1. `t3_thread_read` with `runLimit` (max 50) lists `recentRuns` with id, ordinal and status. `t3 thread show --json` gives `runCount`. `t3_thread_wait` returns any run's `output`.
- Timeline items carry `createdBy`, `creationSource`, `messageId` and `senderThreadId`. Scheduled prompts keep the schedule creator's `createdBy` and are told apart only by their `scheduled-task-message:` message id.
- `group` appears on list items only while Thread groups is on and the thread is grouped. Any agent can group any thread by id.
- `clientRequestId` is scoped to the random id of the calling thread's MCP session.

## Decision

1. **The ledger is a high-water mark of processed work, set only by explicit acks.** It stores the last processed run ordinal and timeline position per thread. `ack` takes them from the read the Chief processed, never from a new snapshot, and never moves backwards. `sync` reports `afterOrdinal` and `latestOrdinal`, so every run in between is visible.
2. **Observation never mutates.** `sync` is read-only. Pending launches are resolved when the launched thread is acked.
3. **Membership is a group id or this project's own registration.** Without visible groups, only acked threads and titles carrying a work id this project minted count. Work ids are random.
4. **Authority comes from T3's recorded provenance.** Only `createdBy: user` with `creationSource` `web` or `mobile`, outside a scheduled prompt, is the user's own instruction. `chief.mjs classify` applies the rule; memory cites the message position.
5. **State writes are atomic renames under a lock** with crash takeover, plus one backup of the ledger. `index.json` is a cache rebuilt from project homes.
6. **Processing is at least once, relaying at most once per ack.** The only lossy window is between the ack and the end of the turn, and the result is in memory by then.
7. **Work ids stay in titles.** `clientRequestId` cannot replace them across Chiefs or restarts.

No database, daemon or revision numbers: one writer at a time under a lock, monotonic acks and read-only sync give the same protection with less to break.

## Consequences

- An ack needs the run ordinal, position and item count from the same `t3_thread_read`. Skills say so; the interleaving tests check the protocol.
- Recovery after more than 50 runs between syncs needs paging timeline items by position to find run ids.
- Provenance is as strong as T3's records. A `full-access` agent that drives the user's app session directly could forge a user message; T3 Chief cannot detect that.
- A crash between ack and reply can leave a result unrelayed but recorded.
