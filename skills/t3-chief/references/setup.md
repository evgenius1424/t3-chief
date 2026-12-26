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
    now.md                    # open loops: promised, waited on, next
    playbook.md               # lessons the Chief follows
    memory/index.md
    memory/<page>.md
    retros/                   # friction.md, index.md
    state/                    # written only by chief.mjs; listed in .gitignore
```

`chief.mjs home <group id>` prints a project's home. A thread finds its own group with `t3_thread_read` on itself.

What is canonical and what can be rebuilt:

| File | Kind | If lost or corrupt |
| --- | --- | --- |
| `project.json`, `PROJECT.md`, `now.md`, `playbook.md`, `memory/`, `retros/` | Canonical, in the home's git repo | Restore from git |
| `index.json` | Cache | Rebuilt from every `project.json` by `init`; `home` scans when it is missing or wrong |
| `state/ledger.json` | Canonical for what was processed and which launches and reminders are pending | `chief.mjs` refuses to run and names `ledger.json.bak`, the previous version. Without either, move it aside: every thread is reported again, nothing is lost, and pending launches must be checked by hand |
| `state/lock` | Held for milliseconds by a writing `chief.mjs` | Taken over automatically when its process is gone |
| `state/listener.json` | A read-only T3 session for the listener, valid 24 hours, private to your user | Deleted: the next listen gets a new one |
| `state/ears.json`, `state/night.json`, `state/night/` | The listener's last sign of life, the last night shift, its working copy | Rebuilt by the next run |

## Activate

Explicit activation (the user invoking `$t3-chief` or asking for a Chief) authorizes this whole section except the schedules, and the launch of the work the activation message asks for. Do steps 1 to 4, launch that work as a thread, then finish the rest. Never do the work in this thread while setup is incomplete.

1. Check the tools: `t3_thread_launch`, `t3_thread_send`, `t3_thread_list`, `t3_thread_group`. If `t3_thread_group` is missing, Labs → Thread groups is off. Recommend turning it on. Without it, threads are not grouped in the sidebar and the sync tracks only threads you `ack` by id and threads whose title carries a work id this project minted; `sync` reports `groupsVisible: false`. A `[w-...]` title alone never makes a thread a member: another project may share the repository.
2. Look for an existing project before creating one: `index.json`, then `t3_thread_list` with `allProjects` for groups. A name never identifies a group; only its id does.
3. If none exists, run `chief.mjs init <slug> --group <new uuid> --chief <this thread id> --t3-project <path>`. It creates the home, `git init`s it, and registers the group. The group id must be a new UUID, even with groups off: it is the project's identity and becomes its T3 group when groups are turned on. Threads registered while groups were off stay tracked after that. Put this thread in the group with `t3_thread_group`.
4. Write `PROJECT.md`: purpose, repositories, what threads may do without asking, and this line, which T3's own instructions require before agents start top-level threads. Activation is the user's request for it: write it now, tell the user in one line, and refine the rest with them later.

   > Standing authorization: the Chief may start new top-level threads in this group for work the user asked for, and this project's threads may start subagents.

5. Ask the user to set this thread's **Auto-settle behavior → Never**, and pin it with `t3_thread_organize`.
6. Run `chief.mjs wake <home>` once and `chief.mjs ack <home> --baseline` to take a baseline. Baseline marks everything as processed without reading it, so use it only here.
7. Set up the [ears](#ears). They are how results and the user's words in threads reach you, so they are required.
8. Offer the [night shift](#night-shift) in the same message as the gate line, so the user decides once.
9. Run this thread and the project's threads in `full-access`. Project threads read the project home from outside their repository, which works in `full-access`. In narrower modes, reading it needs approval, so pass the excerpts a thread needs in its brief.

## Ears

One scheduled task, bound to this thread, whose gate script listens to T3's live events. It starts a turn here the moment something needs you and otherwise leaves no trace.

1. Create it with `schedule_task`: `bindToCurrentThread: true`, `enabled: false`, `schedule: {"type": "interval", "everyMs": 60000}`, title "Chief ears", prompt "$t3-chief News from your threads." The `$t3-chief` prefix reloads the skill if this thread lost it. Keep an existing one: one per project. T3 tells agents to schedule only when the user asks: setting up a Chief is that ask, and it stays paused until the user turns it on.
2. `schedule_task` cannot set a gate, on purpose, and without one the task would start a turn every minute. That is why it starts paused. Run `node <this skill>/scripts/chief.mjs gate <home>` and ask the user to paste the line it prints into the task's gate script field in the app, then turn the task on. Until then results wait until they next write here; say so.
3. Check with `wake`: `Ears: on, live events`.

| `Ears` says | Meaning and fix |
| --- | --- |
| `on, live events` | Listening. News starts a turn within about a second, or within a minute if it lands between two listening windows |
| `on, but only once a minute` | The event stream failed, for the reason shown; results still arrive every minute. Usually a T3 upgrade changed the stream: check for a T3 Chief update. If the session was refused, delete `state/listener.json` |
| `OFF: … never run` or `last ran …` | Normal right after the machine slept or during a long scheduled turn: report it only if your next turn says the same. Otherwise the task is paused, deleted or has an old gate line: ask the user to paste a fresh `gate` line and turn it on. A gate line ending in `sync … --quiet` is the old one: it works once a minute, but shows as OFF here |
| `OFF: the listener fails` | The error shown, often a moved `t3` or `node`. Print a fresh `gate` line |

If a scheduled turn ever finds nothing new, the gate is missing or wrong: tell the user once.

## Night shift

A second task that runs the [night shift](night.md) in its own thread, so nothing of it appears here. It costs one short run a night, and stops at once when nothing happened. Create it once the user agrees, with `schedule_task`: `bindToCurrentThread: false`, `freshSession: true`, `schedule: {"type": "fixed_time", "timeOfDay": "03:30"}`, title "Chief night shift", and this prompt with the real paths:

> Read <this skill>/references/night.md and do the night shift for <home>.

It needs no gate. All nights share one thread outside the group; leave it ungrouped, or its runs become news. Pick an hour when the machine is awake. `wake` says when the last one ran.

## Take over as Chief

A new or different thread can become Chief, after a compaction gone wrong, a provider switch or a lost conversation:

1. Read `project.json`. If another thread is Chief and is not archived, confirm with the user first.
2. `chief.mjs init <slug> --chief <this thread id>` updates the pointer and commits it. Pin this thread with `t3_thread_organize` and unpin the old Chief.
3. Run `wake`. The ledger already says what was handled, so nothing is relayed twice.
4. Move the ears: create the task bound to this thread as in [ears](#ears), and ask the user to delete the old Chief's task, then add the gate to the new one and turn it on. Until they do, the old task keeps spending a turn in the old thread whenever something changes. The night shift needs no change.

An old Chief that wakes later sees it is no longer named, says so in one line and stands down.

## Upgrade from 0.1

Run `chief.mjs init <slug>` once: it adds `now.md` and `playbook.md` and changes nothing else. Then replace the gate line and offer the night shift, both as above. Memory, ledger and threads carry over.
