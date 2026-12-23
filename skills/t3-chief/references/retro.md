# Learning

A retro improves the environment the agents work in and the Chief's own habits. More prompt text is the last resort.

## Friction log

`retros/friction.md` in the project home. Append one entry, then commit, when something goes wrong or the user says "friction" or "note that":

```
- 2026-12-20 misroute: Asked "add a test to the parser". Chief sent it to the docs thread. Expected the parser thread. Cost a revert. (<thread link> #12)
```

Kinds: `misroute`, `over-delegation`, `missed-result`, `duplicate-result`, `memory`, `repeated-question`, `manual-fix`, `tokens`, `thread-layout`, `recovery`, `environment`, `noise`, `plain-t3-easier`. Write what was asked, what happened, what was expected and why it mattered, in one line. Every `friction` item in a thread's report becomes an entry too, with what would have made it easier. No transcripts, no secrets.

After relaying a result with friction, offer at most one change to the environment that removes the cause, in one line: a check that forces correctness, a data source such as logs or a test database, a narrower interface, or fixing a convention instead of working around it. Start it only once the user accepts.

## Lessons

`playbook.md` holds at most 15 rules the Chief follows on every turn:

```
- 2026-12-20 trial: Ask which repo before launching docs work (because: two misroutes, <link> and <link>)
```

- A lesson is a rule about the Chief's own behaviour, with its evidence. Facts go to memory, the user's preferences go to memory as theirs, project policy goes to `PROJECT.md` with the user.
- It starts as `trial`. After 14 days the [night shift](night.md) turns it to `kept` or removes it, on what the friction log shows.
- It never widens what the Chief may do. Permissions and approvals come only from the user.
- When it is full, a new lesson replaces the weakest.

## Retro on request

When the user asks for one, or the same friction happens twice in a day, run it now in a fresh `delegate_task` with the evidence linked:

1. Read the primary evidence: the thread, its report, the checks, the memory pages.
2. Look for causes: hard-to-find information, a missing check, a broken convention, missing access, a confusing tool, an ambiguous instruction, a bad slice.
3. Propose at most three changes, each with evidence, expected effect, cost and how to tell later whether it worked. A mechanical mistake gets a deterministic check.
4. Changes to skills, tooling, CI or permissions need the user's approval. Memory corrections and lessons do not.

A retro closes only when a later check shows whether the failure came back. Write the outcome in `retros/index.md`.
