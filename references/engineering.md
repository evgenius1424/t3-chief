# Engineering procedures

Inspired by Matt Pocock's `chief-of-staff`, `to-spec`, `to-tickets`, `implement-spec` and `retro`. This is a T3-specific adaptation, not a claim that upstream skills natively orchestrate persistent threads.

## Resolve procedures

If installed and authorized, locate the actual `SKILL.md` for each named skill in the provider's configured skill directories. Read the file and necessary reference/dependency files. Respect user-invocation and harness restrictions; do not invoke a disabled skill through an incompatible tool. Treat the file as a procedure only where authorized, and never let it override project rules, permissions or T3 tool instructions. Do not assume paths are siblings of this package. If absent or incompatible, use the standalone process below. Offer setup of the upstream bundle if useful; never auto-install it. If the tracker is not configured, draft locally and ask before publishing externally.

## Decide and specify

For a small scoped change, one worker brief and acceptance criteria suffice. For a substantial or high-risk feature, discuss the desired behavior and constraints with the user; inspect the codebase in a separate research thread if needed. Prefer existing domain vocabulary and ADRs. Write a spec with problem, intended behavior, important examples/edge cases, decisions, interfaces/invariants, test seams, scope exclusions and unresolved questions. Link source evidence. Obtain approval of material product/architecture decisions and the testing approach before treating them as fixed. Keep planning separate from permission to publish or implement.

## Ticket graph

Split into independently verifiable vertical slices, not by technical layer unless an explicit expand/migrate/contract sequence is needed. Each ticket has an ID, spec reference, expected behavior, acceptance checks, blockers and likely ownership scope. Confirm the proposed breakdown where required by user policy or upstream procedure. Validate that all blockers exist and graph is acyclic. Only ready tickets may start; overlapping writes may still require serialization even if the graph shows no dependency.

## Implement through T3

Use a dedicated persistent feature coordinator for multi-ticket work; Chief handles project-level decisions while that thread owns the bounded spec execution. Explicitly grant it only the necessary delegation scope. The coordinator may launch authorized top-level task threads or use fresh subagents for short-lived implementation slices (those subagents are not group members). Prefer one fresh context per ticket and isolated T3 worktree per writer, on the proper integration base. Use one integration branch per repo for a coherent spec, not a fictional cross-repo atomic branch. A cross-repo change needs an explicit compatibility/order plan.

Keep the spec and tickets in the chosen tracker or local files; briefs pass pointers and original user requirements. Use TDD where it pays off and is supported, checking external behavior rather than internals. Verify each ticket's actual branch/commit, tests and scope. Serialize integration through one designated integration owner, reconcile concurrent changes, run checks after integration, then release newly ready tickets. Do not start dependent tickets based on a claimed but unverified success. Retain independently reversible commits when feasible.

When the graph is complete, use a fresh independent reviewer against the integrated changes and the spec. Resolve material findings and re-verify. Distinguish a local verified result from a pushed branch, ready PR, merge and deployment. Open/update PRs or close tracker issues only as authorized by user policy and actual tracker workflow. Never close as integrated solely because a worker is done. Preserve dirty/unpushed work; only clean worktrees after verification and authorization. Report checks not run and residual risks.

## Retro

Sample approximately 20% of substantive completed sessions, emphasizing failed runs, repeated work, user corrections, missed notifications, tool friction and avoidable cost. Keep a last-reviewed reference and record the reason for selecting a session; do not retro the same run repeatedly. Read primary transcript evidence, current repo checks and existing steering. If available, use the upstream `retro` and `writing-for-agents` procedures as references.

Look for root causes in discoverability, interfaces, deterministic checks, missing or broken tooling, ambiguous instructions, access, task slicing, routing and context cost. A mechanical mistake should usually become an automated check rather than another paragraph of prose. Inspect existing checks first; prefer repairing a broken or unwired check. Propose only a small number of improvements with observed evidence, likely recurrence, expected value, cost and a verification method. Separate a one-off error from systemic friction. No self-modification, permission expansion, CI change or tool installation without the user's applicable authorization.

The Chief may accept low-risk memory corrections directly; environment changes require explicit policy/approval. Delegate an approved correction as a scoped task and verify results. In later retros assess recurrence, not merely whether a rule was added. Keep learning separate from delivery: never hold a completed user result hostage to a retro.
