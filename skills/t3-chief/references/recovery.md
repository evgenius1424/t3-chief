# Results and recovery

Results reach you through one path: a scheduled task whose gate, `chief.mjs listen`, holds T3's live event stream open for most of each minute and passes as soon as something needs you. T3 runs the gate before it posts anything, so a minute with nothing leaves no trace here. Events only say when to look; what is new always comes from comparing T3's thread list with the ledger. So a missed event costs at most a minute, and a turn that dies before its acks only means the next gate passes again.

While you are in a turn or wait on a question, the gate holds news back instead of queueing another turn. Run `wake <home> --news` again before you end a long turn to pick up what arrived meanwhile.

## The news

`chief.mjs wake <home>` shows it under News, without the empty fields; `chief.mjs sync <home>` prints all of it as JSON. Both only read: running them twice changes nothing. T3 treats a failing gate as nothing new, so the listener writes its errors to `state/ears.json` and `wake` shows them under `Ears`.

| Field | Meaning | What to do |
| --- | --- | --- |
| `userSaid` | On `ended` and `joined` items: what the user typed in those runs, cut to 500 characters, from the thread's last 20 messages (T3 0.1.18) | Relay it. It shows you where to look, no more: a scheduled prompt looks the same here, and a missing field proves nothing. Before you record a decision, read the message itself, as in [memory](memory.md#who-said-it) |
| `ended` | Ended runs the ledger has not processed, oldest first in `runs` | For each entry in `runs`, in order: `t3_thread_wait` with its `runId` for `output`, process it, then `ack --run <runId>`. Read items after `afterPosition` for the user's own words. If `runs` is `null`, list them with `t3_thread_read` `runLimit: 50` |
| `needsYou` | A thread waits on a question or approval | Tell the user, with the link, then `ack <thread id> --question <question>`, passing the item's `question` field. `told: true` means you already did; mention it in one line at most |
| `changed` | New items after the processed position, no new run | Read from `afterPosition`; look for the user's own words |
| `joined` | A member the ledger does not know, often one the user started | Read it, add it to a topic page, then `ack` it |
| `left` | A known thread left the group or disappeared | Note it on its topic page, then `ack` it: that drops it |
| `due` | A reminder whose time has come | Raise it with the user, or do what it says if they already asked for it, then `remind <home> done <id>` |
| `launched` | A pending launch now matches a thread: by title in this project's group, or by the work id in its title | `ack` the thread; that records the work id and clears the pending entry |
| `stalePending` | A pending launch older than 10 minutes with no thread | See [routing](routing.md#before-you-send-or-launch). Once you have told the user, `pending <home> told <work id>`. Never relaunch without the user |
| `movedTo` | The thread was moved to a linked machine and continues there | This copy is stale. Read the live one with its `environmentId` and `threadId`, and note it on the topic page |
| `groupsVisible: false` | No listed thread has a group, so only this project's acked threads and own work ids are tracked | Mention it once. `ack` a thread the user started by hand to track it |
| `plainTitles` | `true` when this Chief is in the project's group, so launched threads are too | Launch with plain titles when `true`, with the `[w-xxxxxx]` prefix when `false` |
| `blockers` | On each item: `run not ended`, `waiting for input`, `background tasks`, `open pull requests`, `moved to another machine` | Never settle while any is listed |

A question you relayed and a stale launch you warned about stay in the digest with `told: true` but no longer wake you. Neither do `launched`, `left` and threads that joined and still run: you see those on your next turn. A run ack never marks a question as told: only `--question` with the mark you relayed does, so a question that arrives after your read still wakes you.

## Acknowledging

`chief.mjs ack <home> <thread id> --run <run id> --position <p> --items <k>`

- `--run` is one entry from `runs`. Ack runs one at a time, in order, from run 1 for a thread the ledger has not seen: `ack` refuses to skip a run, a run that is still running, a run of another thread, a run the thread does not have yet, and an `--ordinal` without `--run` or that disagrees with the run id. A refused ack changes nothing.
- Always pass `--items`: without it the items the run left count as `changed` and wake you again. `--position` and `--items` come from one `t3_thread_read` that you processed: its `nextPosition` and `thread.itemCount`. If that read says `hasMore: true`, read again from `nextPosition` until it does not, and only then ack. On T3 0.1.18 only that last page carries `itemCount`. Never take them from a later read.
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
