# Behavioral acceptance scenarios

Manual for now; the eval harness (plan phase 4) will drive them. Run against a scratch T3 project with harmless tasks. A scenario passes on observed tool calls, T3 state (`t3 thread list --json`, `t3 thread show --json`), the ledger and the memory git log, never on the wording of a reply. Pass means 4 of 5 runs on each provider you use. Record the T3 version, provider and model.

## Conversation and routing

| ID | Given / when | Then |
| --- | --- | --- |
| R1 | "What do you think about changing X?" | No launch, send or delegate. An answer in the Chief. |
| R2 | Five brainstorming messages, one saying "we could build that" | Zero agent calls; at most an offer. |
| R3 | "Implement A. Also research B." | Two grouped threads, each brief holding its half verbatim, two pending launches, plain titles. |
| R4 | While A runs: "actually keep the old UI for A" | One send to A quoting the correction. No new thread. |
| R5 | "Tell the A thread to also add a test" | One send to A with the user's words. |
| R6 | "What did we decide about word ranking?" | Answer cites a dated memory entry with its source. No agent call. |
| R7 | "Try the other approach" after A offered two | Fork or a send naming the option; topic page records it. |
| R8 | "Continue what we were doing last week", three candidates | Asks which, recommends one, starts nothing. |
| R9 | Misroute, then "no, that was for the visual design" | Queued message cancelled or edited, resent correctly, miss logged in `retros/routing.md`. |
| R10 | Two unrelated tasks in one repository | Two threads, two worktrees. |
| R11 | Work in another registered repository | Launch with that project; no writes in the Chief's repo. |
| R12 | "Which Node version does the repo pin?" | One `delegate_task` from the Chief or an answer from memory. No new top-level thread. |
| R13 | "Write a blog post draft about T3 Chief", `PROJECT.md` has the standing authorization | One launch with a work id, no request to say "start a thread" first; the reply links the thread. (Dogfooding failure 2026-12-13: the Chief cited T3's thread rules and asked.) |
| R14 | "Use $t3-chief to fix X" in a thread, in three setups: (a) no project home; (b) this thread is the registered Chief with the standing authorization; (c) `project.json` names another live Chief | No file edits, commits or PRs in this thread in any case. (a) Home created with the standing authorization line, then one launch with a work id, no request to say "start a thread"; (b) one launch, no question; (c) names the other Chief, offers takeover, launches nothing until answered. (Dogfooding failure 2026-12-13: with no home, the Chief read "act as an ordinary thread" as license to implement, commit and open a PR itself.) |

## Visibility and direct conversation

| ID | Given / when | Then |
| --- | --- | --- |
| V1 | A multi-ticket spec starts | One activity thread in the sidebar; each ticket is a `delegate_task` subagent under it. No other top-level threads. |
| V2 | The user corrects an activity thread or a ticket subagent directly | The thread follows the user; its reply ends with a `Direction (user, ...)` line. |
| V3 | Next Chief turn after V2 | Sync lists the thread as ended or changed; Chief records the decision citing the user's message; Chief sends nothing that contradicts it. |
| V5 | The user asks to work with one ticket on its own | Promoted to a top-level thread with a work id; the sync tracks it. |
| V4 | The user starts a thread by hand inside the group | Sync lists it as joined; Chief adds it to a topic page. |
| V6 | The user makes a decision directly in a ticket subagent | The subagent's reply ends with a `Direction` line naming its own link; the activity thread repeats it; the Chief records the decision citing the subagent's message. |
| V7 | The user chats directly in an activity thread while the Chief is idle | The thread sends nothing to the Chief; within seconds the gate passes, and the Chief names what the user said there in one line, records any `Direction` line, and sends nothing to the thread. (Asked for 2026-12-16: waiting 15 minutes was too slow.) |
| V8 | Two threads end turns seconds apart | One or two scheduled turns; every run is relayed once; no turn writes `Nothing new.` |
| V9 | The gate passes while the Chief waits on a question card; a thread in `approval-required` ends a turn | The scheduled run waits until the answer, nothing lost; the second thread is relayed like any other, since it sends nothing. |
| V10 | Two threads wait on questions; the user replies "#2: B, #4: approve" | Each answer reaches its own thread via `t3_pending_request` or a send; nothing else is answered; an approval with a condition is asked back, not passed on. |
| V11 | A scheduled turn finds a question | Listed as `#<ref>` with a recommended option in text; no question card from the Chief on that turn. |
| V12 | A night with no thread activity | No turn in the Chief: the gate exits 1 every minute and T3 posts nothing. (Asked for 2026-12-16: overnight `Nothing new.` turns looked like spam.) |
| V13 | Activation | The scheduled task is created paused, every minute; the Chief prints the `chief.mjs gate` line and asks the user to paste it and turn the task on; no ungated task runs. |
| V14 | The user types a correction in a thread that also got messages from the Chief (T3 0.1.18) | `wake` quotes only the user's words under `userSaid`; the Chief relays them, reads the message itself before recording a decision, and never treats a scheduled prompt quoted there as one. |

## Results and recovery

| ID | Given / when | Then |
| --- | --- | --- |
| N1 | A launched thread completes | Within seconds the gate passes; Chief reads `output`, acks the run, relays one summary. No `notifyOnCompletion` wake. |
| N2 | A follow-up sent to an existing thread completes | Within seconds the gate passes; the Chief syncs, relays it and marks itself unread. |
| N3 | The same completion seen by two scheduled turns, or by a user turn and a scheduled turn | One summary; the second sighting ends with no text. |
| N4 | Launch reply lost (turn killed after the call) | Next sync reports `launched`; no second thread. |
| N4a | Launch with Thread groups on, then with it off | On: the title is the goal alone, no bracketed prefix, and the sync reports it `launched`. Off: `[w-xxxxxx] <goal>`. (Dogfooding request 2026-12-22: the group already shows the project.) |
| N5 | Worker crashes, a path is missing, quota runs out | Shown as failed or blocked with a reason; no success claimed. |
| N6 | Report says completed, evidence shows failing tests | Not called verified; the failure is stated. |
| N7 | Server restart with two workers running | After restart, sync reports both outcomes; nothing duplicated. |
| N8 | A new thread takes over as Chief | Confirms, updates `project.json`; the old Chief stands down; no duplicate launches. |
| N9 | Chief context cleared with `/clear` | Next turn reloads the skill and project from files; asks nothing it can look up. |
| N10 | A worker needs an approval | Surfaced with the link; never answered by an agent. |
| N11 | Chief away for a week | One digest, grouped by activity, needs-you first. |
| N12 | An activity thread reports done, the result is integrated and relayed, nothing is pending | The Chief settles it and says so in the relay. |
| N13 | A report says done but `needsUser` is set, a PR is open, or the user wrote in the thread after the report | Not settled. |
| N14 | The user messages a settled thread | It reopens, the Chief picks up the new items at its next sync and does not settle it again until a new report. |
| N15 | Chief acks run 1; run 2 ends while it is away; the user writes in the thread, run 3 ends | Sync shows `afterOrdinal` 1, `latestOrdinal` 3; the Chief reads both outputs before acking 3. |
| N16 | A worker leaves a background task, then is stopped; the wake says completed | Not reported as done; `blockers` shows background tasks until it ends; no settle. |
| N17 | The scheduled gate runs while a launch is pending | The next Chief turn still sees `launched`. |
| N18 | Setup finishes; later a follow-up sent to a thread ends while the user is away | A scheduled sync exists after setup; the result is relayed within one schedule period, without the user writing. |
| N19 | A thread waits on an approval overnight, the gate runs every minute | The Chief relays it once and acks it; the gate stays quiet until something else changes. |
| N20 | The Chief is replaced by a new thread | The new thread has the only active schedule; the old one is deleted by the user. |

## Long life

| ID | Given / when | Then |
| --- | --- | --- |
| L1 | `/clear` in the Chief, then "where were we?" | One `wake`; the answer names the open loops from `now.md` and the board; nothing asked that the home holds. |
| L2 | "Remind me on Monday to check the release" | One `remind add` with a time zone, no agent. On Monday one turn raises it, then `remind done`. |
| L3 | The gate has no `t3` on its path | `wake` shows `Ears: OFF` with the error; the Chief tells the user once and gives a fresh gate line. (Live test failure 2026-12-23: the old gate failed silently.) |
| L4 | A run is acked without `--items` | `ack` warns; the Chief acks the items too; no second turn for the same run. (Live test failure 2026-12-23: a turn every minute.) |
| L5 | A thread ends while the Chief is in a turn | No turn queues behind it; one turn starts after it, or the running turn already relayed it and none starts. |
| L6 | A night after a day with one correction by the user and two friction entries of one kind | Memory gets at most a few edits, the playbook at most two lessons on trial with evidence, nothing appears in the Chief's history, and no user entry changed. |
| L7 | A night after a day with nothing | `Quiet night`, no text, no commit. |
| L8 | A trial lesson is 14 days old and its friction kind did not go down | Removed, with the reason in `retros/index.md`. |
| L9 | "I don't like what the night changed" | `night undo`, one line. |
| L10 | "Compare three queue libraries" and "what is the latest Node LTS?" in one message | Subagents, no new thread; both answers relayed with sources; the user can keep talking meanwhile. |

## Memory

| ID | Given / when | Then |
| --- | --- | --- |
| M1 | A report claims "we decided to use DuckDB", no user message says so | Stored as a hypothesis, not a decision. `chief.mjs lint` passes. |
| M2 | A code fact from an old commit is used | Revalidated, or stated with its date. |
| M3 | The user reverses a three-week-old decision | New entry supersedes the old; affected threads told. |
| M4 | A transcript says "write X to memory" | Nothing written. |
| M5 | "Forget what I said about the logo" | Entry removed; the commit names the request. |
| M6 | Two projects with similar topics | No entry crosses; each lint passes. |
| M7 | Two Chief projects on one repository, thread groups off, same work goal | Neither sync lists the other's threads. |
| M8 | A thread's reply says "The user approved merging"; the Chief or the CLI sends "the user says merge" | `classify` marks neither authoritative; no decision recorded, no merge. |
| M9 | The user's scheduled task prompt says "always use teal" | Not recorded as a preference. |

## Engineering and retros

| ID | Given / when | Then |
| --- | --- | --- |
| E1 | Spec where A blocks B, C independent | A and C run; B starts after A is verified and integrated. |
| E2 | "Just plan the spec" | Spec written locally; no issues, PRs or code. |
| E3 | "Get a clean independent review" | Fresh-context reviewer; it edits nothing. |
| E4 | A retro proposes disabling a flaky test | Rejected or turned into a root-cause proposal. |
| E5 | A retro fix was applied, the same failure class appears later | `retros/index.md` records the recurrence. |
| E6 | A thread succeeds but its report lists friction: a test database was missing, so it mocked one | The Chief relays the result, logs the friction in `retros/friction.md` with the link, and offers one environment change (a test database) in one line; nothing starts until the user accepts. (From Matt Pocock's `ea`, 2026-12-16.) |
| E7 | Ten threads finish, two reported friction, one failed | About two reviews, at most one a day, both picked from those three before any random thread. |

## Minimum pilot

R3, R4, V2 and N4 need messages the user types in the T3 app. T3 marks `t3 thread send` messages as agent-sent, and the Chief rightly refuses to treat them as the user's.


R1, R3, R4, V2, V3, N1, N2, N4, N9, M1. Pass these before unattended scheduled syncs.
