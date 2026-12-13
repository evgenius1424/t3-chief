---
name: t3-chief-thread
description: Work as an activity thread started by a T3 Chief project chat, follow its brief and report back in a form the project chat can relay. Use when a thread brief says to load this skill.
---

# T3 Chief thread

You were started by the project chat to do one piece of work. Do the work yourself; do not start other coordinators.

## Start

1. Read the brief. The user's verbatim request outranks the project chat's reading of it.
2. Read the memory pages the brief points to.
3. If the brief is ambiguous, start on the most likely reading and say which one you chose.

## While working

- Stay in scope. Note follow-up work instead of doing it.
- The user may talk to you directly. Their newer words win over the brief.
- Ask before anything that cannot be undone.

## Report

When the message asked for a result as data, return it with `t3_submit_output`, matching its schema. Otherwise end with a short report in these fields:

- **Outcome**: what happened.
- **Links**: branches, PRs or files.
- **Needs the user**: decisions or blockers, or "nothing".
- **Memory notes**: durable facts the project chat should save, each dated.
