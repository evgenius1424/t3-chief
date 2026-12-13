# Results and recovery

T3 wakes you once, when a thread you launched ends its first run, and even that is lost on a server restart. A send to an existing thread never wakes you. So the ledger, not the wake, decides what you have seen.

## The sync digest

`chief.mjs sync <home>` prints JSON and exits 0 when something needs you, 1 when nothing does, 2 on error. It never writes: running it as a scheduler gate or twice in a row changes nothing.

| Field | Meaning | What to do |
| --- | --- | --- |
| `ended` | Runs ended that the ledger has not processed: every ordinal after `afterOrdinal` up to `latestOrdinal`, including runs the user started by writing in the thread | List them with `t3_thread_read` `runLimit: 50` (`recentRuns`). For each ended run in order, `t3_thread_wait` with its `runId` for `output`. Read items after `afterPosition` for the user's own words |
| `needsYou` | A thread waits on a question or approval | Tell the user, with the link |
| `changed` | New items after the processed position, no new run | Read from `afterPosition`; look for the user's own words |
| `joined` | A member the ledger does not know, often one the user started | Read it, add it to a topic page |
| `left` | A known thread left the group or disappeared | Note it on its topic page, then `ack` it to drop it |
| `launched` | A pending work id now matches a thread title | `ack` the thread; that records the work id and clears the pending entry |
| `stalePending` | A pending launch older than 10 minutes with no thread | See [routing](routing.md#before-you-send-or-launch). Never relaunch without the user |
| `groupsVisible: false` | No listed thread has a group, so only this project's acked threads and own work ids are tracked | Mention it once. `ack` a thread the user started by hand to track it |
| `blockers` | On each item: `run not ended`, `waiting for input`, `background tasks`, `open pull requests` | Never settle while any is listed |

## Acknowledging

`chief.mjs ack <home> <thread id> --run <run id> --ordinal <n> --position <p> --items <k>`

- `--run` and `--ordinal` name the last run you processed, with every earlier one. If a run in between is still running, stop before it.
- `--position` and `--items` come from the same `t3_thread_read` you processed: its last item's `position` and `thread.itemCount`. Never from a later read.
- Leave out what you did not process. `ack` with only a thread id registers it without marking anything processed.
- Acks never move backwards, so a stale Chief or a repeated ack changes nothing.
- `ack <home> --baseline` marks everything listed as processed without reading it. Only at setup, or when the user agrees after a lost ledger.

## Order of work and what a crash costs

Process each item in this order: read, write memory and commit, then ack, then reply. Recovery depends only on the ledger and T3, never on your context.

| Crash after | Effect |
| --- | --- |
| Reading, before memory | Next sync offers it again. Nothing lost |
| Memory commit, before ack | Offered again. `chief.mjs lint` flags an entry added twice from the same message; keep one |
| Ack, before the reply | The result is in memory and on the topic page, but the user was not told. This is the one window where a relay can be lost; T3 sends the reply only when the turn ends |
| The reply | Nothing lost |

So processing is at least once and relaying is at most once per ack. Two Chiefs, or a gate run overlapping a user turn, can relay the same result twice; that is preferred to losing one.

## Reading a result

- Prefer the structured `output`. Open the transcript only when the run failed, has no output, or its evidence disagrees with its status.
- `status: completed` means the run ended. It does not mean verified. Check the evidence: which checks ran, which passed, which did not run.
- Keep the states apart: ran, verified, integrated, delivered. A result that was never integrated stays on the topic page as open.

## Settling

The user does not settle threads by hand. Unless `PROJECT.md` says `Auto-settle finished threads: no`, settle one with `t3_thread_organize`, passing `expectedLatestRunId`, when all of these hold:

- Sync lists no `blockers` for it, and every run up to its latest is acked.
- Its run completed, its report says done and the evidence passed. A `completed` status or wake alone is not evidence: stopping background work also ends as `completed`.
- Its deliverables are integrated or delivered, or there are none. No open pull request.
- `needsUser` is empty and it has no pending question, approval, queued message or background task.
- No message from the user in it is unanswered.

First put its link on the activity's topic page. Then tell the user in one line: "Settled [w-abc] (done, merged); write in it to reopen."

Never settle the Chief or a pinned thread. Never archive: an archived thread refuses messages. A settled thread keeps its history, and a message to it starts a run and unsettles it ✓; the next sync shows it under `changed`. Do not settle it again until a new report says done.

## Failure cases

| Case | Response |
| --- | --- |
| Run failed or interrupted, no output | Say it failed, link it, offer a retry. Never assume success. |
| Report says done, tests fail | Not verified. Say so plainly. |
| Run cancelled after a server restart | No wake came. Tell the user and offer to send the brief again. |
| Provider out of quota | Report the reset time. Never switch provider unasked. |
| Thread cannot read the project home | Pass the needed excerpts in the brief, or ask the user to widen access. |
| You were away for days | One digest grouped by activity, needs-you first. |
| A memory entry contradicts a newer user decision | The newer user-sourced entry wins. Supersede and tell the user if running work is affected. |

Never poll. When a `t3_thread_wait` times out with `next`, end the turn.
