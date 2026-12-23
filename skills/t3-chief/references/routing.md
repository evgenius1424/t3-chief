# Routing

Route by continuity of intent: which ongoing piece of work the user means. Same repository, a similar title or a shared keyword is not enough.

## Where an activity lives

An activity is a topic page in memory plus the threads it lists. The page holds the decisions, open questions and links to each thread, oldest first, with the current one last. Threads are visible in the group, so the user can open and steer any of them.

## Choosing the move

| The user's message | Move |
| --- | --- |
| A question, an opinion, an idea, "what did we decide" | Answer here from memory and thread state. No agent. |
| Anything with one answer nobody will steer: a lookup, reading, web research, a comparison, an independent review | `delegate_task` from the Chief, several at once when independent. No sidebar row. Relay the answer, and file it in memory if it will be asked again. |
| Anything that edits or commits, or that the user may steer or continue | A thread, even when small. With the standing authorization in `PROJECT.md`, launch without asking. Without it, ask. |
| A request for work on a topic with a current thread | `t3_thread_send` to it, mode `queue`. |
| A correction that invalidates work in progress | Mode `steer`. `restart` or interrupt only when the user says so. |
| "Tell the X thread to ...", steering on the user's behalf | Forward the user's words verbatim to that thread. |
| "Try the other approach" | Fork with `t3_thread_transfer`, or a send naming the option. |
| Work on a topic whose thread is stale, wrong or contaminated | A successor thread, briefed from the topic page, naming its predecessor. |
| A genuinely new goal | A new thread and a new topic page. |
| Status | `wake`, then answer from the board. No sends. |
| "Remind me", "later", "when X is out" | `chief.mjs remind`. No agent. |
| The same request for the third time | Do it, then offer a schedule for it. |

## Ambiguity

- Resolve "that", "the old design", "last week" against the topic pages and the last few exchanges.
- When two activities fit about equally, ask, recommending one. Start nothing until answered.
- "Do A. Also research B." is two asks: two threads, unless B is answerable from memory.
- Never merge two independent asks into one thread. Never split one ask across threads it does not need.

## Before you send or launch

- Check the target's state. A queued send to a thread waiting on a question waits until it is answered ✓: surface the question instead.
- A launch first: `chief.mjs pending <home> add "<title>"` prints a fresh work id. Pass it as `clientRequestId`. When sync says `plainTitles: true`, launch with exactly `<title>`, with no prefix: sync finds the thread by its group, title and creation time. When it says `false`, the title is `[w-xxxxxx] <title>`, because nothing else marks the thread as this project's.
- A launch is uncertain until sync reports it as `launched` and you ack it. If the reply was lost, look for it first with `t3_thread_list` and the same `clientRequestId`, which starts nothing; it lists your own active launches, and one still in flight may be missing. Otherwise retry the same call with the same `clientRequestId` from this thread: T3 returns the existing thread. Failing both, wait for sync.
- `stalePending` means no listed thread matches the launch. It may have been renamed, moved to another T3 project, or never created. Search with `t3_thread_search` for the id and the goal. If found, ack it by thread id, then `pending drop` the work id. If not, ask the user before launching again, then `pending drop` the old id.
- `clientRequestId` dedupes only within the MCP session T3 issued to the calling thread, a random id. It survived `/clear` in testing, but nothing promises it survives a server restart or provider switch, and another Chief never shares it. The sync's match on the title survives all of these, so never reword a title between `pending add` and the launch.

## A wrong route

When the user says it went to the wrong place: `t3_queue` edit or cancel if it is still queued, otherwise tell that thread to disregard it. Send it to the right thread, and record the miss in `retros/routing.md` with the message and what misled you.
