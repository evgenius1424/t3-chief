# T3 tools

Behaviour read from T3 Code's source at `pingdotgg/t3code@9c07e7f` and checked by experiment on T3 Code 0.1.16 on 2026-12-13 (marked ✓). Re-read against the v0.1.17 source on 2026-12-23; what was checked live on 0.1.17 is marked ✓17. The 0.1.17 to 0.1.18 changes were read on 2026-12-26, and what was checked live on 0.1.18 is marked ✓18. Check the live tool list: names and schemas change between releases.

| Need | Tool | What to know |
| --- | --- | --- |
| List the group's threads | `t3_thread_list` with `allProjects` | With `clientRequestId` it finds a launch of yours without starting anything (0.1.17). No group filter: keep threads whose `group.id` matches. Pages of up to 100. `group` is present only when Labs → Thread groups is on and the thread is in a group ✓. Any agent can put any thread in a group by id, and the user can move threads. 0.1.18 rows leave out `latestRunId` and fields at their default, such as `waitingForInput: false`; a null `settledAt` means not settled ✓18. |
| Find a thread by words | `t3_thread_search` | Lexical, up to 50 hits, not exhaustive. |
| Read new items only | `t3_thread_read` with `afterPosition` | Store the position in the ledger with `ack`. Each item has `createdBy` (`user`, `agent`, `system`), `creationSource` (`web`, `mobile`, `mcp`, `provider`, `server`), `messageId` and, for a send from another thread, `senderThreadId`. Pages: when `hasMore` is true, read again from `nextPosition`. Since 0.1.18 a page with more after it names only the thread, so `itemCount` and `status` come with the last page ✓18, and defaults are left out: no `sourceThreadId` means this thread, no `status` means completed. To look back past a compaction, read your own thread this way. |
| List a thread's runs | `chief.mjs sync` `runs`, or `t3_thread_read` with `runLimit` (max 50) | Run ids end in `:ordinal:<n>`, ordinals count from 1 and are dense ✓, so sync names every unprocessed run itself. `recentRuns` is the fallback. |
| Start a thread | `t3_thread_launch` | Joins your group ✓17. Launch without `notifyOnCompletion`: the listener brings the result. That option posts "The thread you launched … ended: <status>" into your thread once, for the first run only ✓. It queues behind your active turn ✓, waits while the thread asks a question or runs background work ✓, and a server restart marks the run cancelled with no notice ✓. |
| Message a thread | `t3_thread_send` | Never wakes the sender ✓, but starts a turn in an idle target. Only to a thread whose modes are within yours. With `queue`, a send to a thread waiting on a question is accepted as `delivery: queued` and runs after the answer ✓. A Codex thread in `approval-required` asks for approval before the call ✓. Modes: `queue`, `steer`, `restart`, `auto`. With `outputSchema` it queues on a busy thread ✓. |
| Read a thread from a script | `t3 thread show --json` | Since 0.1.18 each message has `createdBy`, `creationSource` and `senderThreadId`, but no position or `messageId`, so a scheduled prompt cannot be told from a typed one. `wake` uses it for `userSaid` ✓18. |
| Get structured output | `t3_thread_wait` with `runId` (not offered to Codex threads on 0.1.16 ✓) | `output` stays on the run and can be read again after later runs ✓. `t3_thread_read`, `t3 thread show` and `t3 thread list` do not show it ✓. At most 45 s; on `next`, end the turn. |
| Fix a queued message | `t3_queue` | List, edit, cancel, reorder, promote to steer. |
| Answer a question | `t3_pending_request` | Works from another thread ✓. Only when the user's instructions decide the answer. Approvals are the user's. |
| Stop work | `t3_thread_interrupt` | `stop: true` also holds the queue and stops delegated tasks. |
| Try another approach | `t3_thread_transfer` `fork` | New thread with the same context. |
| Group a thread | `t3_thread_group` | 0.1.17 takes an `icon` (`{"kind": "lucide", "name", "color"}`); to join an existing group pass its id, name and icon exactly as listed. Hidden while Labs → Thread groups is off. A thread in another group needs `ungroup` first, with the user's say. |
| Pin, mark unread, settle | `t3_thread_organize` | `pin`, `unpin`, `mark_unread`, `settle`; omit `threadId` for this thread. Settle with `expectedLatestRunId`. A settled thread keeps its history, and a send to it unsettles it ✓. T3's own auto-settle only fires after days idle or a merged PR. Never archive: an archived thread refuses messages. |
| Switch model | `t3_thread_configure` | Same provider: the loaded skill stays ✓. Another provider or a context overflow: a fresh session with about 16,000 tokens of history, loaded skills not carried over. |
| Subagent | `delegate_task` | Opens under the parent with its own composer. Can use another model, a worktree or a linked machine. Not grouped. Its completion always reaches the parent, and on 0.1.17 its questions wake the parent too. |
| Schedule | `schedule_task` with `bindToCurrentThread` | Intervals are `{"type": "interval", "everyMs": 60000}`, daily is `{"type": "fixed_time", "timeOfDay": "03:30"}` in the server's time zone ✓17. A repeat is skipped while the previous run is still queued. At least 1 minute apart. `bindToCurrentThread: false` with `freshSession: true` runs in one ungrouped thread of its own, with a fresh context each time ✓17. `enabled: false` creates it paused. The gate script is only settable in the app; T3 runs it in `/bin/sh` from the thread's folder with a 60 s timeout, before anything is posted, and only exit 0 starts the turn ✓17. It also runs while the thread is busy. Run now skips the gate. |
| Another machine | `t3_environment_links`, then `environmentId` | The project home is not shared with it. |

Live events: `chief.mjs listen` subscribes to `orchestration.subscribeShell`, the stream T3's own apps use for the sidebar, with a read-only session it issues itself ✓17. It is an internal protocol and may change in any release; the listener then falls back to one check a minute and `wake` says so. T3 also offers MCP Events at `/mcp` for outside clients, but those need a browser sign-in that expires after 30 days.

Limits that shape the design:

- A thread cannot message a thread whose runtime or interaction mode is above its own. Run the Chief and its threads in `full-access`, so the Chief needs no approvals. Threads report through `output`.
- `clientRequestId` makes a retry safe within the calling thread, even after `/clear` ✓. The same key from another thread, such as a new Chief, makes a new thread ✓. In the source the scope is the random id of the MCP session T3 issued to the thread, so a restart or provider switch may also break it (not tested).
- Threads in `auto-accept-edits` need approval even to read files outside their project ✓. Threads in `approval-required` refused tasks sent by another agent ✓. Run project threads in `full-access`, or pass excerpts in the brief.
- After `/clear` a thread forgets the skill. A message starting with `$t3-chief`, from the user, the CLI or another thread, loads it again ✓.
- T3 tells every agent to start top-level threads only when the user asks for one. The standing authorization in `PROJECT.md` is that ask.

## Report schema

```json
{
  "type": "object",
  "required": ["status", "summary", "evidence", "deliverables", "needsUser", "memoryCandidates"],
  "properties": {
    "status": { "enum": ["completed", "partial", "blocked", "failed"] },
    "summary": { "type": "string" },
    "evidence": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["check", "result"],
        "properties": {
          "check": { "type": "string" },
          "result": { "enum": ["pass", "fail", "not run"] },
          "detail": { "type": "string" }
        }
      }
    },
    "deliverables": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["kind", "ref"],
        "properties": {
          "kind": { "enum": ["branch", "commit", "pr", "file", "doc"] },
          "ref": { "type": "string" },
          "state": { "enum": ["local", "pushed", "pr-open", "merged"] }
        }
      }
    },
    "needsUser": { "type": "array", "items": { "type": "string" } },
    "risks": { "type": "array", "items": { "type": "string" } },
    "friction": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["what", "easier"],
        "properties": {
          "what": { "type": "string" },
          "easier": { "type": "string" }
        }
      }
    },
    "memoryCandidates": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["kind", "claim", "source"],
        "properties": {
          "kind": { "enum": ["finding", "code-fact", "hypothesis", "reference"] },
          "claim": { "type": "string" },
          "source": { "type": "string" }
        }
      }
    }
  }
}
```

`friction` lists each workaround, retry or blocked step, with what would have made it easier. Empty when the run went smoothly.

`status` describes the run only. The Chief decides verified, integrated and delivered from the evidence.
