# Engineering work

Use this for work that is broad, risky, cross-cutting or spans sessions. A small scoped change needs one brief and acceptance criteria, nothing more. Adapted from Matt Pocock's `to-spec`, `to-tickets`, `implement-spec` and `code-review`; if the user has them installed, read them from their actual paths and follow their decision gates.

## Who does what

Two levels: the Chief, then one visible thread per activity. Everything deeper runs inside the activity thread.

- **The activity thread** owns the spec and coordinates the tickets. It keeps the conversational context across the whole effort, and it is the one thread in the sidebar for this work.
- **One subagent per ticket**, started by the activity thread with `delegate_task` in an isolated worktree, with the report schema. It opens under the activity thread, has its own composer so the user can still steer it, and its completion always reaches the activity thread. Never `t3_thread_launch` a ticket.
- **Promote** a ticket to its own top-level thread only when the user asks to work with it there. T3 cannot move a subagent, so this starts a new thread: `chief.mjs pending <home> add`, then launch it as in [routing](routing.md#before-you-send-or-launch) with a brief that links the subagent and its report.
- **The Chief** stays available for everything else and hears about the activity through sync.

## Spec

Discuss the behaviour with the user first. Write the spec in the project home or the tracker the user chose: problem, solution, user stories, decisions, test seams, out of scope. No file paths or code snippets, which go stale. Get the user's approval of material decisions and the test approach. Planning is not permission to publish issues or implement.

## Tickets

- Vertical slices, each verifiable on its own and small enough for one fresh context.
- Each ticket lists the tickets that block it. The graph must be acyclic. Expand–migrate–contract for wide refactors.
- Show the breakdown to the user before starting.
- Only tickets whose blockers are verified and integrated may start. Overlapping writes are serialized even without a declared edge.

## Implementation

- Each ticket thread starts from the integration branch, uses TDD where it pays, and merges the integration tip before reporting.
- One integration owner per repository merges finished tickets and runs the checks after each merge.
- A ticket is done when it is integrated and checked, not when its thread says done.
- When all tickets are in, an independent reviewer subagent in a fresh context reviews the integrated diff against the spec. Material findings go to one fresh fix subagent.

## Delivery

Keep apart: a local branch, a pushed branch, an open PR, a merge, a deploy. Do only what the user's policy allows. Report checks not run and residual risks. Clean up worktrees only after verification.
