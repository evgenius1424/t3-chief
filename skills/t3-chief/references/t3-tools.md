# T3 tools

How Claude Projects concepts map onto T3 Code's agent tools. Verified against T3 Code v0.1.16 (released 2026-12-12); check the live tool list, since names and schemas change between releases.

| Claude Projects       | T3 Code                                                                  |
| --------------------- | ------------------------------------------------------------------------ |
| Project chat          | A pinned thread running `t3-chief`, in the project's group               |
| Project               | A thread group: `t3_thread_group` with a stable `{id, name}`             |
| List the threads      | `t3_thread_list` with `allProjects`; filter by the project's group id    |
| Start a thread        | `t3_thread_launch` with `notifyOnCompletion` and `outputSchema`          |
| Thread reports back   | Completion wakes you; read `output` with `t3_thread_wait`                |
| Message a thread      | `t3_thread_send`, with `outputSchema` when you need a report back        |
| Read a thread         | `t3_thread_read`                                                         |
| Resolve a thread      | `t3_thread_organize` to settle it                                        |
| Remind me later       | `t3_thread_organize` snooze, or `schedule_task` with the user's approval |
| Short-lived helper    | `delegate_task` or the provider's native subagent                        |
| Other machine         | `t3_environment_links`, then pass its `environmentId`                    |

## Project group

On activation, create the group once: a new UUID and the project's name. Put the project chat in it with `t3_thread_group` and save the id to memory. Threads you launch join your group on their own. A thread the user started elsewhere joins with `t3_thread_group`; one already in another group needs the user's say before you `ungroup` it. Groups need **Settings → Labs → Thread groups** on each machine; the tool is hidden while it is off.

## Launching

- Pass `notifyOnCompletion: true` so the first run's end wakes you. It is best effort: if no wake comes, `t3_thread_wait` the thread on your next turn.
- Pass the [report schema](#report-schema) as `outputSchema`. Never poll; when a wait times out and returns `next`, end your turn.
- Reuse `clientRequestId` after an error or lost reply, so a retry does not start a second thread.
- Mention a thread by its `link`.

## Thread brief

Every thread you start gets, in `message`:

- The user's request, verbatim.
- Your reading of it, marked as yours.
- The goal and what counts as done.
- Pointers to memory pages, files, issues and commits, not retyped content.
- Scope limits and anything already ruled out.
- An instruction to load the `t3-chief-thread` skill.

## Report schema

```json
{
  "type": "object",
  "required": ["outcome", "needsUser", "memoryNotes"],
  "properties": {
    "outcome": { "type": "string" },
    "links": { "type": "array", "items": { "type": "string" } },
    "needsUser": { "type": "string" },
    "memoryNotes": { "type": "array", "items": { "type": "string" } }
  }
}
```
