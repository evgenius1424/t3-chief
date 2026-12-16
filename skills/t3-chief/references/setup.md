# Setup and identity

## Project home

Each project lives outside every repository, so all threads and worktrees read the same files and branches cannot fork it:

```
~/.t3-chief/
  index.json                  # {"groups": {"<group id>": "<slug>"}}
  me.md                       # optional: the user's preferences for every project
  projects/<slug>/            # a git repo of its own
    PROJECT.md                # instructions and policies, written with the user
    project.json              # {"slug", "groupId", "chiefThreadId", "t3Projects": ["<path or project id>"]}
    memory/index.md
    memory/<page>.md
    state/ledger.json         # written only by chief.mjs; listed in .gitignore
    retros/
```

`chief.mjs home <group id>` prints a project's home. A thread finds its own group with `t3_thread_read` on itself.

What is canonical and what can be rebuilt:

| File | Kind | If lost or corrupt |
| --- | --- | --- |
| `project.json`, `PROJECT.md`, `memory/` | Canonical, in the home's git repo | Restore from git |
| `index.json` | Cache | Rebuilt from every `project.json` by `init`; `home` scans when it is missing or wrong |
| `state/ledger.json` | Canonical for what was processed and which launches are pending | `chief.mjs` refuses to run and names `ledger.json.bak`, the previous version. Without either, move it aside: every thread is reported again, nothing is lost, and pending launches must be checked by hand |
| `state/lock` | Held for milliseconds by a writing `chief.mjs` | Taken over automatically when its process is gone, or after 10 minutes |

## Activate

Explicit activation (the user invoking `$t3-chief` or asking for a Chief) authorizes this whole section except the schedule, and the launch of the work the activation message asks for. Do steps 1 to 4, launch that work as a thread, then finish the rest. Never do the work in this thread while setup is incomplete.

1. Check the tools: `t3_thread_launch`, `t3_thread_send`, `t3_thread_list`, `t3_thread_group`. If `t3_thread_group` is missing, Labs → Thread groups is off. Recommend turning it on. Without it, threads are not grouped in the sidebar and the sync tracks only threads you `ack` by id and threads whose title carries a work id this project minted; `sync` reports `groupsVisible: false`. A `[w-...]` title alone never makes a thread a member: another project may share the repository.
2. Look for an existing project before creating one: `index.json`, then `t3_thread_list` with `allProjects` for groups. A name never identifies a group; only its id does.
3. If none exists, run `chief.mjs init <slug> --group <new uuid> --chief <this thread id> --t3-project <path>`. It creates the home, `git init`s it, and registers the group. The group id must be a new UUID, even with groups off: it is the project's identity and becomes its T3 group when groups are turned on. Threads registered while groups were off stay tracked after that. Put this thread in the group with `t3_thread_group`.
4. Write `PROJECT.md`: purpose, repositories, what threads may do without asking, and this line, which T3's own instructions require before agents start top-level threads. Activation is the user's request for it: write it now, tell the user in one line, and refine the rest with them later.

   > Standing authorization: the Chief may start new top-level threads in this group for work the user asked for, and this project's threads may start subagents.

5. Ask the user to set this thread's **Auto-settle behavior → Never**, and pin it with `t3_thread_organize`.
6. Run `chief.mjs sync <home>` once and `chief.mjs ack <home> --baseline` to take a baseline. Baseline marks everything as processed without reading it, so use it only here.
7. Set up a scheduled task bound to this thread. Threads ring you at the end of every turn (see the Chief skill's signals section), but a ring is lost when it is refused or the thread runs in `approval-required`, when a run fails before its last call, or when a thread runs without the thread skill. The schedule is the backstop that catches those, so it is required, not optional: without it such a result waits until the user next writes here (seen in a real project: 1.5 hours). Create it every 15 minutes, with the prompt "$t3-chief Run the sync and relay anything new." The `$t3-chief` prefix reloads the skill if this thread lost it. `schedule_task` cannot set a gate script, so ask the user to add one in the app's scheduled task form: `node <skill>/scripts/chief.mjs sync <home> --quiet`. With it, the task wakes you only when something changed. Until the user adds the gate, every run costs a turn; tell them so. If the user declines the schedule, say plainly that results from follow-up sends arrive only when they write in the Chief. One schedule per project: if this thread already has one, keep it rather than adding another. To turn it off, the user pauses or deletes the task in the app; the Chief then catches up at the next message.
8. Run this thread and the project's threads in `full-access`: signals reach you only from threads in the same or a wider mode. Project threads also read the project home from outside their repository, which works in `full-access`. In narrower modes, reading it needs approval, so pass the excerpts a thread needs in its brief.

## Take over as Chief

A new or different thread can become Chief, after a compaction gone wrong, a provider switch or a lost conversation:

1. Read `project.json`. If another thread is Chief and is not archived, confirm with the user first.
2. `chief.mjs init <slug> --chief <this thread id>` updates the pointer and commits it. Pin this thread with `t3_thread_organize` and unpin the old Chief. Threads read `project.json` every turn, so their signals come here from now on.
3. Run sync. The ledger already says what was handled, so nothing is relayed twice.
4. Move the scheduled sync: create it bound to this thread as in Activate step 7, and ask the user to delete the old Chief's task and add the gate to the new one. Until they do, the old task keeps spending a turn in the old thread whenever something changes.

An old Chief that wakes later sees it is no longer named, says so in one line and stands down.
