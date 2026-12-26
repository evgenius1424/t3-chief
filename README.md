# T3 Chief

![T3 Chief: a Claude Projects-style project chat for T3 Code](docs/social-preview.png)

**A long-lived, Claude Projects-style assistant for [T3 Code](https://github.com/pingdotgg/t3code).** Pin one thread as your project chat and talk to it like a colleague. It starts a visible thread for each piece of work, sends subagents for the questions, hears the moment something finishes, keeps its promises, and every night it tidies its memory and reviews its own habits.

No fork, no daemon, no database. Two agent skills and a few small Node scripts, installed into the skill folders that Claude Code and Codex already read.

> **Status: early, experimental.** The scripts and T3's side work on T3 Code 0.1.18, live and in tests. How well models follow the new instructions over weeks is not measured yet. See [What is verified](#what-is-verified).

Unofficial. Not affiliated with T3 Tools or Anthropic.

## Why

Claude Projects has a shape that works well for real projects: one chat where you think out loud, threads that each carry one piece of work, and a coordinator that remembers what was decided. T3 Code has the building blocks for that: agents can launch, message, read and settle threads, and v0.1.16 added **thread groups**. What it does not have is the coordinator. T3 Chief is that coordinator, written as plain instructions an agent follows, plus a deterministic script for the parts a model should not be trusted with.

## What you get

- **A project chat (the Chief).** Answers questions from memory and thread state, and routes real work to threads instead of doing it inline.
- **One thread per activity**, grouped in the sidebar. You can open any of them and talk to it directly; your words there win over the Chief's brief.
- **Subagents for the rest.** The Chief sends them for lookups, research and reviews; an activity thread splits multi-step work into them. You can open and steer those too.
- **It hears you at once.** The Chief listens to T3's live events, so a finished thread, a question or your own words in a thread reach it in about a second. A quiet minute costs no model turn and leaves no trace in the chat. If the listening ever breaks, the Chief says so.
- **A memory that lasts.** A git repo outside your code: open loops, dated and sourced pages, and only your own typed words become decisions. After `/clear` it picks up where it was.
- **A night shift.** Each night a separate thread merges duplicates, retires stale facts, reviews the day's threads and turns friction into lessons on trial, which are kept or dropped on evidence. A script refuses any night that loses or rewords something you decided, and one command undoes it.
- **Reminders.** "Bring this up on Monday" works.
- **Auto-settle.** The Chief settles threads once their work is done. You reopen one by writing in it. Nothing is archived.

## How it works

```mermaid
flowchart LR
    you((You))
    subgraph group["T3 thread group"]
        chief["Chief<br/>(pinned project chat)"]
        a["Activity thread A"]
        b["Activity thread B"]
        a1["subagent"]
        a2["subagent"]
    end
    home[("~/.t3-chief/projects/&lt;slug&gt;<br/>now · playbook · memory · ledger")]
    listen["chief.mjs listen"]
    night["Night shift<br/>(own thread)"]

    you <--> chief
    you -. steer directly .-> a
    chief -- launch / send --> a
    chief -- launch / send --> b
    a --> a1
    a --> a2
    group -. "live events" .-> listen
    listen -- "something needs you" --> chief
    night -- "checked merge" --> home
    chief <--> home
```

1. **Chief** ([`skills/t3-chief`](skills/t3-chief/SKILL.md)) runs in a pinned thread. Each turn starts with `chief.mjs wake`, which prints its whole working state, then it relays what is new and answers or routes the message.
2. **Threads** ([`skills/t3-chief-thread`](skills/t3-chief-thread/SKILL.md)) do the work, report back with a structured result, and mark decisions you made directly in them so the Chief can record them.
3. **Project home** (`~/.t3-chief/projects/<slug>/`) is its own git repo. It lives outside your repositories so every thread and worktree reads the same files.
4. **[`chief.mjs`](skills/t3-chief/scripts/chief.mjs)** (no dependencies) owns the state. `listen` is the gate of a scheduled task: it holds T3's event stream open and passes when something needs the Chief. What is new comes from comparing T3's thread list with a ledger of what was processed, so nothing is lost or relayed twice.
5. **The night shift** ([`night.md`](skills/t3-chief/references/night.md)) works on a git branch of the home, and `chief.mjs night` checks it before merging.

The design is written down in the [decision records](docs/decisions/): [skill first on stock T3](docs/decisions/0001-skill-first.md), [visible threads and reconciliation](docs/decisions/0002-visible-threads-and-reconciliation.md), [correctness boundaries](docs/decisions/0003-correctness-boundaries.md), [two levels of threads](docs/decisions/0004-two-levels.md), [a silent gated sync](docs/decisions/0006-silent-gated-sync.md), [plain titles in groups](docs/decisions/0007-plain-titles-in-groups.md), [live events in the gate](docs/decisions/0008-live-events-in-the-gate.md) and [one long-lived assistant](docs/decisions/0009-one-long-lived-assistant.md).

## Requirements

- [T3 Code](https://t3.codes) **v0.1.18**, with **Settings → Labs → Thread groups** turned on. 0.1.17 works too, without the quotes of what you typed in a thread. These are the versions 0.2 was tested on; where another version streams events differently, the Chief checks once a minute instead.
- A skill-capable provider in T3: Claude Code or Codex.
- Node.js 22 or newer and `git`.

## Install

```sh
git clone https://github.com/evgenius1424/t3-chief.git
cd t3-chief
npm run link             # symlink into ~/.claude/skills and ~/.agents/skills, so git pull updates them
npm run install-skills   # or copy instead of symlinking
npm run uninstall        # removes only what this repo installed
```

The installer never deletes a skill it did not install: a same-named skill of yours is moved to `<name>.bak.<random>`.

## Use

1. Turn on **Settings → Labs → Thread groups** in T3 Code.
2. Start a thread in your project and invoke `/t3-chief` (Claude Code) or `$t3-chief` (Codex).
3. It creates the project home, puts itself in a new group and writes `PROJECT.md` with you, including the standing authorization T3 requires before an agent starts threads.
4. Set the Chief thread's **Auto-settle behavior** to **Never**.
5. It creates a paused scheduled task and gives you a gate line from `chief.mjs gate <home>`. Open the task in the app, paste the line as its gate script and turn it on. In the same step it offers the night shift.
6. Talk normally, in the Chief or in any thread of the group. Ask questions and think out loud in the Chief; it starts a thread only for work that edits, commits or may need steering.

Full setup is in [setup](skills/t3-chief/references/setup.md).

### Permissions

The Chief and activity threads read and write `~/.t3-chief`, outside your repository, so they run in `full-access`; in narrower modes every read of the project home asks for approval. A `full-access` thread can read anything your user can. The Chief needs the standing authorization in `PROJECT.md` because T3 tells agents to start top-level threads only when you ask.

### Memory

Everything lives in `~/.t3-chief/projects/<slug>/`, a git repo:

| File | What it is |
| --- | --- |
| `now.md` | Open loops: promised, waited on, next |
| `playbook.md` | Lessons the Chief follows, on trial or kept |
| `memory/` | Dated, sourced Markdown pages |
| `PROJECT.md` | Policies you agree with the Chief |
| `retros/` | The friction log and what became of past lessons |
| `state/` | What the Chief has processed, reminders, the listener's session. Not committed |

Edit any of it by hand except `state/`; the Chief commits its own changes. `chief.mjs night <home> undo` reverts the last night.

### Recover or replace the Chief

After `/clear`, a compaction or a provider switch, write `$t3-chief` in the Chief: it rebuilds from the project home and the ledger, so nothing is relayed twice. To move the Chief to a new thread, invoke `/t3-chief` there and ask it to take over; then delete the old thread's scheduled task in the app.

### Turn it down

Pause or delete either scheduled task in the app. Without the listener nothing is lost: results wait until you next write to the Chief. Without the night shift memory only grows.

### Upgrade from 0.1

1. `git pull` in the clone, then `npm run link` or `npm run install-skills`.
2. Write `$t3-chief upgrade from 0.1` in the Chief. It adds the new pages, prints a new gate line and offers the night shift.
3. Paste the new gate line over the old one in the task. Until you do, the old line keeps working once a minute.

Memory, ledger and threads carry over.

### Report friction

Say "note that" or "friction: …" in the Chief, or edit `retros/friction.md` yourself. See [the dogfooding plan](docs/release/v0.1.md#two-weeks-of-dogfooding).

## What is verified

| | |
| --- | --- |
| Deterministic tests | `npm run check`: unit tests, a fake `t3` CLI contract, and a seeded interleaving model of runs, messages, restarts, crashes and two concurrent Chiefs driving the real script. |
| T3 0.1.17, live | On an isolated server with a stub agent: launch, grouping, the event stream, the gate from T3's own scheduler, reminders, and a night run in its own ungrouped thread. The Chief's turn was over 1.0 to 1.1 s after a thread's run ended. |
| T3 0.1.18, live | The same kind of server and stub agent: launch, grouping, the event stream, a turn started by the gate from T3's own scheduler, and `wake` quoting what the user typed in a thread. Reminders and the night run were not repeated. |
| T3 0.1.16 behaviour | Read from T3 Code's source and checked by [experiment](docs/experiments/2026-12-13-p0.md): wakes, sends, idempotency, provenance, permissions. |
| Thread groups | A [live check](docs/correctness/2026-12-13-review.md#live-check-2026-12-13) on an isolated T3 0.1.16 server with groups on; responses recorded as [fixtures](tests/fixtures/recorded/). |
| Behaviour | A pilot of the [acceptance scenarios](evals/scenarios.md) on a scratch project with Claude: 9 of 10 passed; the failure was fixed and needs a re-run. **The 0.2 instructions, including the night shift, have not been run with a real model yet.** |

## Limitations

- **Instructions, not enforcement.** Routing, briefing and memory rules are followed by a model. `chief.mjs` enforces state and membership; [safety](skills/t3-chief/references/safety.md) lists exactly what is enforced where.
- **Not yet dogfooded** over weeks on a real project, and **Codex has not been run live** yet.
- **The gate is set by hand.** T3 does not let agents set a gate script, so you paste one line in the app.
- **The event stream is T3's internal one.** A T3 release may change it. The Chief then checks once a minute and tells you why. News that lands just after a scheduled turn can wait up to a minute.
- **Subagents are seen through their activity thread.** T3's CLI does not list subagents, so their results, questions and your direct words in them reach the Chief through the activity thread, which T3 always notifies; see [the v0.1 review](docs/release/v0.1.md#two-level-architecture).
- **Work ids in titles without groups.** In a thread group, launched threads have plain titles. With groups off they carry a `[w-xxxxxx]` tag, since nothing else ties them to the project.
- **Thread groups are a Labs feature.** With them off, T3 Chief still works but cannot group threads in the sidebar, and tracks only threads it launched or acknowledged.
- **Permissions are T3's.** Threads need `full-access` to read the project home without approval prompts, and a `full-access` thread can read anything you can.
- **Tied to T3's tool surface.** Tool names and schemas may change between T3 releases.

## Develop

```sh
npm install
npm run check                                             # validator, installer syntax, tests
CHIEF_SEEDS=3000 node --test tests/interleavings.test.mjs # a longer random search
```

There is no CI by choice; checks run locally. [AGENTS.md](AGENTS.md) has the layout and style rules, and [the plan](docs/PLAN.md) has the roadmap. Every real failure becomes a scenario in [`evals/scenarios.md`](evals/scenarios.md).

## Credits

- [T3 Code](https://github.com/pingdotgg/t3code) by T3 Tools, which provides every primitive this builds on.
- Matt Pocock's [skills](https://github.com/mattpocock/skills), especially [`chief-of-staff`](https://github.com/mattpocock/skills/tree/main/skills/in-progress/chief-of-staff), `to-spec`, `to-tickets`, `implement-spec` and `retro`, for the coordinator and engineering flow.
- Anthropic's Claude Projects, for the shape of the experience.

## License

[MIT](LICENSE)
