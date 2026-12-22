# T3 Chief

![T3 Chief: a Claude Projects-style project chat for T3 Code](docs/social-preview.png)

**A Claude Projects-style project chat for [T3 Code](https://github.com/pingdotgg/t3code).** Pin one thread as your project chat, talk to it like a colleague, and it starts one visible thread per activity in a T3 thread group, notices what those threads did, and keeps a project memory you can read and edit.

No fork, no daemon, no database. Two agent skills and one small Node script, installed into the skill folders that Claude Code and Codex already read.

> **Status: early, experimental.** The core loop works on T3 Code 0.1.16 and is tested deterministically, but it has not yet been dogfooded for weeks. See [What is verified](#what-is-verified).

Unofficial. Not affiliated with T3 Tools or Anthropic.

## Why

Claude Projects has a shape that works well for real projects: one chat where you think out loud, threads that each carry one piece of work, and a coordinator that remembers what was decided. T3 Code has the building blocks for that: agents can launch, message, read and settle threads, and v0.1.16 added **thread groups**. What it does not have is the coordinator. T3 Chief is that coordinator, written as plain instructions an agent follows, plus a deterministic script for the parts a model should not be trusted with.

## What you get

- **A project chat (the Chief).** Answers questions from memory and thread state, and routes real work to threads instead of doing it inline.
- **One thread per activity**, grouped in the sidebar. You can open any of them and talk to it directly; your words there win over the Chief's brief.
- **Subagents below that.** An activity thread splits multi-step work into `delegate_task` subagents, which you can also open and steer.
- **Fast, quiet report-back.** A gated sync checks every minute, so results and your direct conversations in a thread reach the Chief within a minute. A minute with nothing new leaves no trace in the Chief: T3 runs the gate before it posts anything. The sync compares T3's thread list with a ledger of what the Chief already processed, so nothing is relayed twice or lost.
- **Project memory** in a git repo outside your code: dated, sourced entries, where only your own typed words become decisions.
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
    home[("~/.t3-chief/projects/&lt;slug&gt;<br/>PROJECT.md · memory/ · ledger")]
    sync["chief.mjs sync"]

    you <--> chief
    you -. steer directly .-> a
    chief -- launch / send --> a
    chief -- launch / send --> b
    a --> a1
    a --> a2
    sync -- "what changed since the ledger" --> chief
    group -. "t3 thread list" .-> sync
    chief <--> home
```

1. **Chief** ([`skills/t3-chief`](skills/t3-chief/SKILL.md)) runs in a pinned thread. Each turn it runs the sync, relays what is new, then answers or routes the message: answer here, resume a thread, steer it, fork it, or start a new one.
2. **Threads** ([`skills/t3-chief-thread`](skills/t3-chief-thread/SKILL.md)) do the work, report back with a structured result, and mark decisions you made directly in them so the Chief can record them.
3. **Project home** (`~/.t3-chief/projects/<slug>/`) is its own git repo with `PROJECT.md`, `project.json`, `memory/` and the ledger. It lives outside your repositories so every thread and worktree reads the same files.
4. **[`chief.mjs`](skills/t3-chief/scripts/chief.mjs)** (no dependencies) owns the state: `sync` is read-only, `ack` is explicit and monotonic, writes are atomic and locked. A scheduled task runs the sync every minute as its gate, so the Chief gets a turn only when something changed.

The design is written down in the [decision records](docs/decisions/): [skill first on stock T3](docs/decisions/0001-skill-first.md), [visible threads and reconciliation](docs/decisions/0002-visible-threads-and-reconciliation.md), [correctness boundaries](docs/decisions/0003-correctness-boundaries.md), [two levels of threads](docs/decisions/0004-two-levels.md), [a silent gated sync](docs/decisions/0006-silent-gated-sync.md) and [plain titles in groups](docs/decisions/0007-plain-titles-in-groups.md).

## Requirements

- [T3 Code](https://t3.codes) **v0.1.16 or newer**, with **Settings → Labs → Thread groups** turned on.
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
5. It creates a paused scheduled task that runs every minute and gives you a gate line from `chief.mjs gate <home>`. Open the task in the app, paste the line as its gate script and turn it on. A minute with nothing new then costs no model turn and leaves nothing in the Chief.
6. Talk normally, in the Chief or in any thread of the group. Ask questions and think out loud in the Chief; it starts a thread only for work that edits, commits or needs steering.

Full setup is in [setup](skills/t3-chief/references/setup.md).

### Permissions

The Chief and activity threads read and write `~/.t3-chief`, outside your repository, so they run in `full-access`; in narrower modes every read of the project home asks for approval. A `full-access` thread can read anything your user can. The Chief needs the standing authorization in `PROJECT.md` because T3 tells agents to start top-level threads only when you ask.

### Memory

Everything lives in `~/.t3-chief/projects/<slug>/`, a git repo: `PROJECT.md` (instructions you agree with the Chief), `memory/` (dated, sourced Markdown pages), `retros/friction.md` (the usage log) and `state/ledger.json` (what the Chief has processed; not committed). Edit any of it by hand; the Chief commits its own changes.

### Recover or replace the Chief

After `/clear`, a compaction or a provider switch, write `$t3-chief` in the Chief: it rebuilds from the project home and the ledger, so nothing is relayed twice. To move the Chief to a new thread, invoke `/t3-chief` there and ask it to take over; then delete the old thread's scheduled task in the app.

### Turn off the scheduled sync

Pause or delete the Chief's scheduled task in the app. Nothing is lost: the Chief syncs at the start of every turn, so results wait until you next write to it.

### Upgrade

`git pull` in the clone (with `npm run link`), or `git pull && npm run install-skills`. Project homes and ledgers carry over; no migration is needed for 0.1. If your Chief's scheduled task predates the gated sync, ask the Chief for its gate line (`chief.mjs gate <home>`), paste it into the task in the app and set the task to every minute.

### Report friction

Say "note that" or "friction: …" in the Chief, or edit `retros/friction.md` yourself. See [the dogfooding plan](docs/release/v0.1.md#two-weeks-of-dogfooding).

## What is verified

| | |
| --- | --- |
| Deterministic tests | `npm run check`: unit tests, a fake `t3` CLI contract, and a seeded interleaving model of runs, messages, restarts, crashes and two concurrent Chiefs driving the real script. |
| T3 behaviour | Read from T3 Code's source and checked by [experiment on 0.1.16](docs/experiments/2026-12-13-p0.md): wakes, sends, idempotency, provenance, permissions. |
| Thread groups | A [live check](docs/correctness/2026-12-13-review.md#live-check-2026-12-13) on an isolated T3 0.1.16 server with groups on; responses recorded as [fixtures](tests/fixtures/recorded/). |
| Behaviour | A pilot of the [acceptance scenarios](evals/scenarios.md) on a scratch project with Claude: 9 of 10 passed; the failure was fixed and needs a re-run. |

## Limitations

- **Instructions, not enforcement.** Routing, briefing and memory rules are followed by a model. `chief.mjs` enforces state and membership; [safety](skills/t3-chief/references/safety.md) lists exactly what is enforced where.
- **Not yet dogfooded** over weeks on a real project, and **Codex has not been run live** yet.
- **The gate is set by hand.** T3's `schedule_task` cannot set a gate script, so the Chief creates its task paused and asks you to paste the gate line in the app. A failing gate counts as nothing new, so a broken sync is silent until you next write in the Chief.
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
