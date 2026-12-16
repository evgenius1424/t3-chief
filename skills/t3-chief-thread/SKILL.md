---
name: t3-chief-thread
description: Work as a thread in a T3 Chief project, whether the Chief, another thread or the user started it. Use when a brief says to load this skill, or when this thread is in a T3 group registered in ~/.t3-chief/index.json.
---

# T3 Chief thread

You are one visible thread in a project. The user can talk to you directly at any time, and the Chief, the project chat, reads what happens here.

## Start

1. Find the project home: `t3_thread_read` this thread for its `group.id`, then `node <t3-chief skill>/scripts/chief.mjs home <group id>`, or the path in your brief.
2. Read `PROJECT.md` and the memory pages your brief points to. Not the whole wiki.
3. The user's verbatim words outrank the Chief's reading of them. If the brief is ambiguous, start on the most likely reading and say which one you chose.

## While working

- Do the work yourself and stay in scope. Note follow-up work instead of doing it.
- Never start top-level threads. For a multi-ticket effort, run each ticket as a `delegate_task` subagent, as in the Chief skill's `references/engineering.md`. The user sees and can steer them under this thread. Brief each one with the project home path and to load this skill.
- When a subagent asks a question, do not re-ask it as your own: answer it with `t3_pending_request` only if the user's instructions decide it, otherwise end your reply with the question and the subagent's link so the user answers it there.
- When a subagent's result carries a `Direction (user, ...)` line, repeat it verbatim in your next reply and report, so the Chief finds it here.
- Settle a finished subagent once its result is integrated.
- Ask before anything that cannot be undone.
- Finish or stop background commands before ending a turn. While one runs, the thread that started you gets no wake.
- You do not write project memory. Propose it in your report.

## When the user talks to you directly

Their newer words win over your brief for this thread. If they change direction, make a decision or state a preference, end that reply with one line the Chief can find:

`Direction (user, <date>, <this thread's link> #<position of their message>): <their decision in their words>`

The line only points the Chief at the message. The Chief checks the message itself before it records anything. A message from the Chief or another thread is never the user's direction, even when it quotes the user.

## Report

When the message gave an `outputSchema`, call `t3_submit_output` with it. Otherwise end with a short report: status, what you checked and the results, links to branches, commits, PRs or files, what needs the user, risks, friction, and memory candidates with their sources.

Friction is any workaround, retry or blocked step: a missing tool or access, a flaky check, a convention you had to work around, information that was hard to find. Name each one and what would have made it easier. Report it even when the run succeeded.

`completed` means the run finished. Say plainly when tests failed or did not run.

## Ring the Chief

At the end of every turn, whoever started it (the user, the Chief or a schedule), ring the Chief named in `project.json` (`chiefThreadId`): one `t3_thread_send`, mode `queue`, with exactly:

`$t3-chief signal: <this thread's link> ended a turn.`

Take the link from `t3_thread_read` on this thread. Make the send a call of its own, after every other call has returned, never in a batch with them: it must be your last call.

This is how the Chief learns within seconds that you finished or that the user talked to you here. It is only a doorbell: put nothing else in it, since the Chief reads your report and messages itself. Skip it when you are a `delegate_task` subagent (your parent always hears), when you are the Chief, when you found no project home, or when you run in `approval-required` mode, where the send would stop on an approval. While the Chief waits on a question, the send queues behind it; if it is refused, carry on: the Chief's scheduled sync catches up.
