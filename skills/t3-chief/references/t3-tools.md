# T3 tools

Behaviour read from T3 Code's source at `pingdotgg/t3code@9c07e7f` (2026-12-13), after v0.1.16. Not yet verified by experiment. Check the live tool list: names and schemas change between releases.

| Need | Tool | What to know |
| --- | --- | --- |
| List the group's threads | `t3_thread_list` with `allProjects` | No group filter: keep threads whose `group.id` matches. Pages of up to 100. |
| Find a thread by words | `t3_thread_search` | Lexical, up to 50 hits, not exhaustive. |
| Read new items only | `t3_thread_read` with `afterPosition` | Store the position in the ledger with `ack`. |
| Start a thread | `t3_thread_launch` | Joins your group. `notifyOnCompletion` wakes you once, for the first run only, and a server restart drops it. |
| Message a thread | `t3_thread_send` | Never wakes you. Modes: `queue`, `steer`, `restart`, `auto`. Refused while the thread waits on a question. With `outputSchema` it always queues. |
| Get structured output | `t3_thread_wait` with `runId` | `output` stays on the run. `t3_thread_read` does not show it. At most 45 s; on `next`, end the turn. |
| Fix a queued message | `t3_queue` | List, edit, cancel, reorder, promote to steer. |
| Answer a question | `t3_pending_request` | Only when the user's instructions decide the answer. Approvals are the user's. |
| Stop work | `t3_thread_interrupt` | `stop: true` also holds the queue and stops delegated tasks. |
| Try another approach | `t3_thread_transfer` `fork` | New thread with the same context. |
| Group a thread | `t3_thread_group` | Hidden while Labs → Thread groups is off. A thread in another group needs `ungroup` first, with the user's say. |
| Pin | `t3_thread_organize` | Do not settle or archive: T3 settles idle threads itself, and an archived thread refuses messages. |
| Switch model | `t3_thread_configure` | Starts a fresh session with about 16,000 tokens of history; loaded skills are not carried over. |
| Disposable helper | `delegate_task` | Not grouped. Its completion always reaches the parent. |
| Schedule | `schedule_task` with `bindToCurrentThread` | A repeat is skipped while the previous run is still queued. |
| Another machine | `t3_environment_links`, then `environmentId` | The project home is not shared with it. |

Limits that shape the design:

- A thread cannot message a thread whose runtime or interaction mode is above its own. Run the Chief at the highest mode its threads use; threads report through `output`, not by messaging the Chief.
- `clientRequestId` makes a retry safe only within the same provider session.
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

`status` describes the run only. The Chief decides verified, integrated and delivered from the evidence.
