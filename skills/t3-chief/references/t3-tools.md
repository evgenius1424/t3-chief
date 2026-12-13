# T3 tools

How Claude Projects concepts map onto T3 Code's built-in agent tools. Tool names follow T3 Code's orchestration instructions; check the live tool list, since names and schemas change between releases.

| Claude Projects     | T3 Code                                                                 |
| ------------------- | ----------------------------------------------------------------------- |
| Project chat        | A pinned thread running `t3-chief`                                      |
| Start a thread      | `t3_thread_launch` or `create_threads`; the new thread joins your group |
| Message a thread    | `t3_thread_send`                                                        |
| Read a thread       | `t3_thread_read`                                                        |
| Resolve a thread    | `t3_thread_organize` to settle it                                       |
| Remind me later     | Snooze, or `schedule_task` with the user's approval                     |
| Short-lived helper  | `delegate_task` or the provider's native subagent                       |
| Other machine       | `t3_environment_links`, then pass its `environmentId`                   |

## Thread brief

Every thread you start gets:

- The user's request, verbatim.
- Your reading of it, marked as yours.
- The goal and what counts as done.
- Pointers to memory pages, files, issues and commits, not retyped content.
- Scope limits and anything already ruled out.
- An instruction to load the `t3-chief-thread` skill.

## Open questions

- Whether a launched thread wakes the project chat when it finishes, on the user's T3 version.
- Whether groups are on for every machine the project uses.
