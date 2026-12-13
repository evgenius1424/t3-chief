# T3 Chief — v0.1 prototype

A provider-oriented Agent Skill for reproducing the conversational workflow of redesigned Claude Projects using T3 Code's normal persistent threads, groups and a local Markdown knowledge base. No daemon, vector database, custom MCP server or frontend required for the initial trial. This is an instruction package, not executable orchestration infrastructure.

## Install on your Mac

Unzip this package; from its parent directory choose the provider(s) you actually use. Standard user skill locations, assuming default provider configuration:

```sh
# Codex
mkdir -p ~/.agents/skills
cp -R t3-chief ~/.agents/skills/

# Claude Code (if you also use Claude as Chief)
mkdir -p ~/.claude/skills
cp -R t3-chief ~/.claude/skills/
```

If the destination already exists, inspect/backup it rather than overwriting. T3 uses provider skill discovery; reload/start a new agent session if needed. Do not install dependencies unless you want the optional upstream engineering procedures. The package includes independent fallback procedures.

Update T3 to a version with groups (0.1.16 or newer), enable Settings → Labs → Thread groups, and create a regular project conversation. Pin it. Invoke the skill explicitly (`$t3-chief` in Codex/T3 skill picker or `/t3-chief` in Claude Code where supported). If the provider doesn't discover the skill, instruct the agent to read the installed absolute `SKILL.md` and its references.

### Activation prompt

> Activate t3-chief for my project <name>. This conversation is the Chief. I authorize you to launch new persistent top-level T3 threads and continue existing threads when needed to fulfill my explicit project work requests, using native group membership and isolated worktrees for independent code changes. Discover the tools and relevant existing threads first. Propose a local memory location and group configuration. Do not implement anything until I give you work. No new schedules, external publishing, CI changes or merges to main without my approval. Tell me which wakeup and memory capabilities are available.

After confirming setup, just talk normally. Example: "Investigate why German extraction misses compound constructions, and separately prototype subtle improvements to the web visual design. Preserve existing behavior." Later: "Actually keep the current colors on the web." Or: "What did we decide about word ranking?"

## Files

- `SKILL.md` — core Chief behavior and activation.
- `references/operations.md` — T3 tools, routing, worker briefs, recovery.
- `references/memory.md` — shared project instructions and historical wiki.
- `references/engineering.md` — spec dependency graph, implementation, review and retro.
- `evals/scenarios.md` — manual acceptance scenarios, not run against live T3.

## Known limitations

T3 groups are organizational, not a security boundary or shared-memory injector. Verify tool support and notification semantics on your installed version; existing-thread send wakeups may differ from launch/delegation. A worker self-report cannot survive every crash. The project wiki is local only if the underlying files remain local; remote model providers still receive context. The skill is probabilistic: it cannot enforce exactly-once dispatch, locks, isolation or consistent state by itself. Schedules need an available T3 server/provider. No claim of parity with Claude Projects' internal memory or proactive interface. Start same-machine and manually test before expanding.

## Sources and attribution (reviewed 2026-12-13)

- Matt Pocock, [chief-of-staff](https://github.com/mattpocock/skills/blob/main/skills/in-progress/chief-of-staff/SKILL.md), [to-spec](https://github.com/mattpocock/skills/blob/main/skills/engineering/to-spec/SKILL.md), [to-tickets](https://github.com/mattpocock/skills/blob/main/skills/engineering/to-tickets/SKILL.md), [implement-spec](https://github.com/mattpocock/skills/blob/main/skills/engineering/implement-spec/SKILL.md), [retro](https://github.com/mattpocock/skills/blob/main/skills/engineering/retro/SKILL.md). Original adaptation, not a vendored copy of upstream skills.
- Anthropic, [Projects redesigned](https://claude.com/resources/articles/projects-redesigned), [Team and Enterprise beta](https://claude.com/resources/articles/claude-projects-beta-on-team-and-enterprise).
- T3 Code, [0.1.16 release](https://github.com/pingdotgg/t3code/releases/tag/v0.1.16), [thread groups](https://t3.codes/docs/thread-sidebar#thread-groups-beta), [orchestration instructions](https://github.com/pingdotgg/t3code/blob/main/packages/provider-core/src/server/orchestrationInstructions.ts), [subagents](https://t3.codes/docs/subagents), [settings](https://t3.codes/docs/project-settings), [existing-thread wake issue](https://github.com/pingdotgg/t3code/issues/28180), [launch wake proposal](https://github.com/pingdotgg/t3code/discussions/15148).

Upstream files on `main` can change. Live schemas and provider constraints take precedence.
