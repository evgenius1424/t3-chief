# Retros

A retro improves the environment the agents work in: checks, tests, tooling, docs and pointers. More prompt text is the last resort.

## When

Run one, in a fresh `delegate_task` with the evidence linked, when any of these happens:

- the same kind of failure twice within 14 days
- the user corrects a route, or restates something memory already held
- a result was missed or relayed twice
- a run cost more than about three times the usual for its kind
- a thread rediscovered a fact that was already in memory

Also pick about one in ten finished threads at random, to catch quiet friction. At most one retro a day. Record each reviewed thread in `retros/index.md` so none is reviewed twice.

## How

1. Read the primary evidence: the thread, its report, the checks, the relevant memory pages. If installed, follow Matt Pocock's `retro` and `writing-for-agents`.
2. Look for causes, not symptoms: hard-to-find information, a missing or unwired check, a broken convention, missing access, a confusing tool, an ambiguous instruction, a bad slice, a misroute.
3. A mechanical mistake gets a deterministic check. Only judgement calls become written guidance.
4. Propose at most three changes, each with the evidence, expected effect, cost and how to tell later whether it worked.
5. Changes to skills, tooling, CI or permissions need the user's approval. Memory corrections do not.

## Closing a retro

A retro closes only when a later check shows whether the failure came back. Write the outcome in `retros/index.md`. A retro whose only result is a longer prompt counts as failed: look again for a check or a tool.
