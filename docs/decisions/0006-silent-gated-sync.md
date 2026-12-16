# 0006: A silent gated sync replaces thread signals

Date: 2026-12-16

Supersedes decisions 1, 2, 4 and 6 of [ADR 0005](0005-threads-ring-the-chief.md) where they concern signals.

## Context

ADR 0005 had every thread ring the Chief at the end of every turn, with a 15-minute scheduled sync as backstop. In daily use the Chief's history filled with turns that said only `Nothing new.`: one per ungated scheduled run, overnight too, and one per thread turn that had nothing for the user. The user wants no trace of a turn that finds nothing.

T3's scheduler runs a task's gate script before it dispatches anything. A non-zero exit only reschedules the task: no message, no turn, nothing in the thread. The minimum interval is 1 minute. Manual and webhook runs skip the gate ([source](https://github.com/pingdotgg/t3code/blob/main/apps/server/src/scheduledTasks/ScheduledTaskService.ts)).

## Decision

1. **One path for news.** A scheduled task bound to the Chief runs every minute with `chief.mjs sync <home> --quiet` as its gate. A turn starts only when the sync has something new.
2. **No signals.** Threads no longer message the Chief at the end of a turn, and the Chief launches without `notifyOnCompletion`. Either would add a visible turn that the gate makes redundant.
3. **No empty replies.** A scheduled turn that finds nothing for the user ends with no text.
4. **The task starts paused.** `schedule_task` cannot set a gate, so the Chief creates the task with `enabled: false` and `chief.mjs gate <home>` prints the exact line, with absolute paths and `PATH`, for the user to paste in the app before turning it on.

## Consequences

- News reaches the Chief within about a minute, as with signals, and a minute with nothing new leaves no trace.
- The gate costs one `t3 thread list` per project per minute, outside any model.
- T3 treats a failing gate as nothing new, so a broken sync is silent until the user next writes in the Chief, whose turn runs the sync and shows the error.
- A scheduled run can still queue behind a turn that already processed the same news. It then ends with no text, but T3 still shows the run.
- Threads in any mode reach the Chief now, since nothing is sent.
