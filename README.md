# T3 Chief

Claude Projects for [T3 Code](https://github.com/pingdotgg/t3code). Talk to one pinned project chat; it starts a thread per activity, follows each one, relays results and remembers what the project learned.

It ships as agent skills, so it installs on any machine that runs T3 Code with Claude Code, Codex or another skill-capable provider. Unofficial; not affiliated with T3 Tools.

> Status: scaffold. See [the plan](docs/PLAN.md).

## Skills

- [`t3-chief`](skills/t3-chief/SKILL.md): the project chat. Talks with you, starts and tracks threads, keeps project memory.
- [`t3-chief-thread`](skills/t3-chief-thread/SKILL.md): how an activity thread follows its brief and reports back.

## Install

```sh
git clone https://github.com/evgenius1424/t3-chief.git
cd t3-chief
npm run install-skills   # copies into ~/.claude/skills and ~/.agents/skills
npm run link             # or symlink, so git pull updates them
```

As a Claude Code plugin: `/plugin marketplace add evgenius1424/t3-chief`, then `/plugin install t3-chief@t3-chief`.

## Use

1. In T3 Code, turn on **Settings → Labs → Thread groups**.
2. Start a thread in your project, pin it, and invoke `/t3-chief` (Claude Code) or `$t3-chief` (Codex).
3. Talk normally. Ask for work and it starts threads; ask what was decided and it checks memory.

## Develop

```sh
npm install
npm run check
```

## Credits

Ideas from Matt Pocock's [`chief-of-staff`](https://github.com/mattpocock/skills/tree/main/skills/in-progress/chief-of-staff) skill and Anthropic's Claude Projects.
