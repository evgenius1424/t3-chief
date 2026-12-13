# Results and recovery

T3 wakes you once, when a thread you launched ends its first run, and even that is lost on a server restart. A send to an existing thread never wakes you. So the ledger, not the wake, decides what you have seen.

## The sync digest

`chief.mjs sync <home>` prints JSON and exits 0 when something needs you, 1 when nothing does, 2 on error.

| Field | Meaning | What to do |
| --- | --- | --- |
| `ended` | A run ended that the ledger has not seen, including one the user started by writing in the thread | `t3_thread_read` from `afterPosition` for the user's own words, then `t3_thread_wait` with its `runId` for `output` |
| `needsYou` | A thread waits on a question or approval | Tell the user, with the link |
| `changed` | New items since the read position, no run ended | Read from `afterPosition`; look for the user's own words |
| `joined` | A thread in the group the ledger does not know, often one the user started | Read it, add it to a topic page |
| `left` | A known thread left the group or disappeared | Note it on its topic page |
| `launched` | A pending work id now matches a thread title | Nothing; it is recorded |
| `stalePending` | A pending launch older than 10 minutes with no thread | Search by work id, then ask before relaunching |
| `groupsVisible: false` | Thread groups are off, so only work-id threads and acked threads are tracked | Mention it once; `ack` a thread the user started by hand to track it |

After handling an item: `chief.mjs ack <home> <thread id> --run <run id> --position <n>`. Duplicate wakes and repeated syncs are then no-ops.

## Reading a result

- Prefer the structured `output`. Open the transcript only when the run failed, has no output, or its evidence disagrees with its status.
- `status: completed` means the run ended. It does not mean verified. Check the evidence: which checks ran, which passed, which did not run.
- Keep the states apart: ran, verified, integrated, delivered. A result that was never integrated stays on the topic page as open.

## Settling

The user does not settle threads by hand. Unless `PROJECT.md` says `Auto-settle finished threads: no`, settle one with `t3_thread_organize`, passing `expectedLatestRunId`, when all of these hold:

- Its run completed, its report says done and the evidence passed.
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
