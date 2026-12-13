# T3 Chief

Claude Projects for [T3 Code](https://github.com/pingdotgg/t3code). Talk to one pinned project chat; it answers, routes work to visible threads you can also talk to directly, notices what happened in them, and keeps a project memory you can read and edit.

It ships as two agent skills and one small script, so it installs on any machine that runs T3 Code with Claude Code, Codex or another skill-capable provider. Unofficial; not affiliated with T3 Tools.

> Status: core loop written, not yet dogfooded. See [the plan](docs/PLAN.md).

## How it works

- **Chief** ([`t3-chief`](skills/t3-chief/SKILL.md)): the project chat. Answers questions itself, sends work to threads, relays results.
- **Threads** ([`t3-chief-thread`](skills/t3-chief-thread/SKILL.md)): every thread in the project's T3 group, including ones you start by hand. You can steer any of them directly; your words there win.
- **Project home**: `~/.t3-chief/projects/<slug>/`, a git repo outside your code repos with `PROJECT.md`, `project.json`, `memory/` and a ledger.
- **Sync** (`skills/t3-chief/scripts/chief.mjs sync`): compares T3's thread list with the ledger of processed runs, so finished runs, questions and your direct conversations reach the Chief even when T3 sends no wake. See [ADR 0002](docs/decisions/0002-visible-threads-and-reconciliation.md) and, for what it does and does not guarantee, [ADR 0003](docs/decisions/0003-correctness-boundaries.md).

## Install

```sh
git clone https://github.com/evgenius1424/t3-chief.git
cd t3-chief
npm run install-skills   # copies into ~/.claude/skills and ~/.agents/skills
npm run link             # or symlinks, so git pull updates them
npm run uninstall        # removes only what this repo installed
```

The installer never deletes a skill it did not install: a same-named skill of yours is moved to `<name>.bak.<random>`.

## Use

Needs T3 Code v0.1.16 or newer, **Settings → Labs → Thread groups** on, Node 22 and git.

1. Start a thread in your project and invoke `/t3-chief` (Claude Code) or `$t3-chief` (Codex).
2. It finds or creates the project home, groups itself, and writes `PROJECT.md` with you, including the standing authorization T3 needs before agents start threads.
3. Set the Chief thread's **Auto-settle behavior** to **Never** and pin it.
4. Talk normally, here or in any thread of the group.

## Develop

```sh
npm install
npm run check   # validator, installer syntax, unit and interleaving tests
CHIEF_SEEDS=3000 node --test tests/interleavings.test.mjs   # a longer random search
```

## Credits

Ideas from Matt Pocock's [`chief-of-staff`](https://github.com/mattpocock/skills/tree/main/skills/in-progress/chief-of-staff), `to-spec`, `to-tickets`, `implement-spec` and `retro` skills, and Anthropic's Claude Projects.
