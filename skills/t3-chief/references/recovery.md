# Results and recovery

Results reach you through one path: a scheduled task runs `chief.mjs sync --quiet` as its gate every minute and starts a turn here only when the sync has something new. T3 runs the gate before it posts anything, so a run that finds nothing leaves no trace in this thread. The ledger decides what you have seen, so a turn that dies before its acks only means the next gate run passes again.

## The sync digest

`chief.mjs sync <home>` prints JSON and exits 0, or 2 on error. With `--quiet`, the scheduler gate, it prints nothing and exits 0 when something new needs you, 1 when nothing does. T3 treats any exit but 0, including an error, as nothing new, so a broken sync goes quiet: you see the error at the start of the user's next turn here. It never writes: running it as a scheduler gate or twice in a row changes nothing.

| Field | Meaning | What to do |
| --- | --- | --- |
| `ended` | Ended runs the ledger has not processed, oldest first in `runs` | For each entry in `runs`, in order: `t3_thread_wait` with its `runId` for `output`, process it, then `ack --run <runId>`. Read items after `afterPosition` for the user's own words. If `runs` is `null`, list them with `t3_thread_read` `runLimit: 50` |
| `needsYou` | A thread waits on a question or approval | Tell the user, with the link, then `ack <thread id> --question <question>`, passing the item's `question` field. `told: true` means you already did; mention it in one line at most |
| `changed` | New items after the processed position, no new run | Read from `afterPosition`; look for the user's own words |
| `joined` | A member the ledger does not know, often one the user started | Read it, add it to a topic page, then `ack` it |
| `left` | A known thread left the group or disappeared | Note it on its topic page, then `ack` it: that drops it |
| `launched` | A pending launch now matches a thread: by title in this project's group, or by the work id in its title | `ack` the thread; that records the work id and clears the pending entry |
| `stalePending` | A pending launch older than 10 minutes with no thread | See [routing](routing.md#before-you-send-or-launch). Once you have told the user, `pending <home> told <work id>`. Never relaunch without the user |
| `groupsVisible: false` | No listed thread has a group, so only this project's acked threads and own work ids are tracked | Mention it once. `ack` a thread the user started by hand to track it |
| `plainTitles` | `true` when this Chief is in the project's group, so launched threads are too | Launch with plain titles when `true`, with the `[w-xxxxxx]` prefix when `false` |
| `blockers` | On each item: `run not ended`, `waiting for input`, `background tasks`, `open pull requests` | Never settle while any is listed |

A question you relayed and a stale launch you warned about stay in the digest with `told: true` but no longer wake the scheduled task, so they cost no tokens until something else changes. A run ack never marks a question as told: only `--question` with the mark you relayed does, so a question that arrives after your read still wakes you.

## Acknowledging

`chief.mjs ack <home> <thread id> --run <run id> --position <p> --items <k>`

- `--run` is one entry from `runs`. Ack runs one at a time, in order, from run 1 for a thread the ledger has not seen: `ack` refuses to skip a run, a run that is still running, a run of another thread, a run the thread does not have yet, and an `--ordinal` without `--run` or that disagrees with the run id. A refused ack changes nothing.
- `--position` and `--items` come from one `t3_thread_read` that you processed: its `nextPosition` and `thread.itemCount`. If that read says `hasMore: true`, read again from `nextPosition` until it does not, and only then ack. Never take them from a later read.
- Leave out what you did not process. `ack` with only a thread id registers it without marking anything processed. A thread in another project's group is never registered; acking it drops it.
- Acks never move backwards, so a stale Chief or a repeated ack changes nothing.
- `ack <home> --baseline` marks everything listed as processed without reading it, except runs still running. Only at setup, or when the user agrees after a lost ledger.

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

First put its link on the activity's topic page. Then tell the user in one line: "Settled <thread link> (done, merged); write in it to reopen."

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
