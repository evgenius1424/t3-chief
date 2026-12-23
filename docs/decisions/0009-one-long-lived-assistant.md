# 0009: One long-lived assistant

Date: 2026-12-23

## Context

The user wants an assistant that lives for months: remembers, does its own retros and improves its memory, at the level of Claude Projects. What we compared with:

- **Claude Projects** ([docs](https://code.claude.com/docs/en/projects)): the coordinator works from recent messages, recent threads and memory, not from its whole history. It is proactive, has reminders and an overview grouped by who has to act.
- **Claude's "dreams"** ([docs](https://platform.claude.com/docs/en/managed-agents/dreams)): a separate run reads a memory store and past sessions and writes a new store, which can be reviewed or discarded. The input is never modified.
- **Matt Pocock's [`ea`](https://github.com/mattpocock/skills/tree/main/skills/in-progress/ea)**: one page of instructions. Everything goes to background subagents; a dated wiki; a retro on about one session in five.

T3 Chief had the memory and the ledger, but its state was spread over files the Chief had to remember to read, retros and consolidation were advice nobody triggered, and open promises lived only in the conversation.

## Decision

1. **The mind is on disk.** `chief.mjs wake` prints status, news, a thread board, open loops (`now.md`), lessons (`playbook.md`), policies, preferences and the memory index in one call. A Chief after `/clear` starts from the same place as one that never forgot.
2. **A night shift.** A second scheduled task runs each night in its own fresh session, reads the day's threads and consolidates memory on a git branch. `chief.mjs night finish` merges only what passes fixed checks: nothing outside memory, lessons and retro notes; no decision, preference or instruction of the user lost, added or reworded. `night undo` reverts it. A night with nothing new stops at once.
3. **Lessons are experiments.** A lesson starts on trial with its evidence, and after 14 days is kept or removed on what the friction log shows. At most 15.
4. **Two hands.** Subagents for anything with one answer nobody will steer, as in `ea`. Visible threads for anything that edits, commits or that the user may want to steer, as before.
5. **Reminders** live in the ledger and wake the Chief when due.

What stays: skills on stock T3, no daemon, no database, one level of visible threads.

## Why not only subagents

`ea` is simpler, and for lookups and research it is right, so the Chief now does the same. For work that changes code, a subagent is hidden inside the coordinator's thread, while the user asked to see and steer each piece of work. That is what threads are for.

## Consequences

- The night costs one agent run a day, in one extra thread outside the group. The Chief's history shows nothing of it.
- The Chief may change its own habits without asking, because every change is small, evidenced, dated and reversible. Changes to skills, tools, CI and permissions still need the user.
- `finish` proves that the user's entries survived. It cannot prove that a merged finding is still well worded, or that a lesson is wise.
