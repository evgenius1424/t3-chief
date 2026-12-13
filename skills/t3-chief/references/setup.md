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

## Activate

1. Check the tools: `t3_thread_launch`, `t3_thread_send`, `t3_thread_list`, `t3_thread_group`. If `t3_thread_group` is missing, Labs → Thread groups is off. Recommend turning it on. Without it, threads are not grouped in the sidebar and the sync tracks only threads with a work id in their title or ones you `ack` by id; `sync` reports `groupsVisible: false`.
2. Look for an existing project before creating one: `index.json`, then `t3_thread_list` with `allProjects` for groups. A name never identifies a group; only its id does.
3. If none exists, run `chief.mjs init <slug> --group <new uuid> --chief <this thread id> --t3-project <path>`. It creates the home, `git init`s it, and registers the group. Put this thread in the group with `t3_thread_group`.
4. Write `PROJECT.md` with the user: purpose, repositories, what threads may do without asking, and this line, which T3's own instructions require before agents start top-level threads:

   > Standing authorization: the Chief and this project's threads may start new top-level threads in this group for work the user asked for.

5. Ask the user to set this thread's **Auto-settle behavior → Never**, and pin it with `t3_thread_organize`.
6. Run `chief.mjs sync <home>` once and `chief.mjs ack <home> --all` to take a baseline.
7. Offer a scheduled task bound to this thread, every 15 minutes, with the prompt "$t3-chief Run the sync and relay anything new." The `$t3-chief` prefix reloads the skill if this thread lost it. `schedule_task` cannot set a gate script, so ask the user to add one in the app's scheduled task form: `node <skill>/scripts/chief.mjs sync <home> --quiet`. With it, the task wakes you only when something changed.
8. Project threads read the project home from outside their repository. That works in `full-access`. In narrower modes, reading it needs approval, so pass the excerpts a thread needs in its brief.

## Take over as Chief

A new or different thread can become Chief, after a compaction gone wrong, a provider switch or a lost conversation:

1. Read `project.json`. If another thread is Chief and is not archived, confirm with the user first.
2. `chief.mjs init <slug> --chief <this thread id>` updates the pointer and commits it.
3. Run sync. The ledger already says what was handled, so nothing is relayed twice.

An old Chief that wakes later sees it is no longer named and stands down.
