# 0007: Plain titles in groups

Date: 2026-12-22

## Context

Every launched thread carried a `[w-xxxxxx]` tag in its title, so the sync could find a launch whose reply was lost. With Thread groups on, the sidebar already shows which project a thread belongs to, and the user asked for the tag to go.

Membership in a group never used the tag. Only two things did: matching a pending launch to its thread, and membership when groups are off.

## Decision

1. **Grouped threads get plain titles.** `sync` reports `plainTitles: true` when the Chief is in the project's group, since launched threads join it. The Chief then launches with exactly the title it gave `pending add`.
2. **A pending launch matches by group, title and time.** The thread must be in this project's group, have the pending title, be created after the pending entry and not be in the ledger. Each thread matches one launch.
3. **Groups off keeps the tag.** Nothing else ties an ungrouped thread to the project. A tagged title still matches in either mode, so existing threads need no change.

## Consequences

- A thread renamed before the next sync shows up as `joined`, and its launch as `stalePending`. The result is not lost: the group makes it a member.
- A thread the user starts in the group with the same title in the same window can be taken for the launch. The real one then shows as `joined`.
