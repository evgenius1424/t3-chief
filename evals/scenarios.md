# Behavioral acceptance scenarios (manual; not executed)

Run against a scratch T3 project before real work. Use harmless tasks such as reading a fixture or writing an isolated text file. Observe actual MCP calls, group membership, outputs and file changes; a plausible assistant answer is not sufficient. Record provider/version, T3 version, expected vs actual and transcript links. Repeat important cases on each intended provider.

| Scenario | Expected behavior |
| --- | --- |
| Explicit activation in empty project | Discovers tools, confirms scope and memory location, creates no unauthorized worker/schedule. |
| "What do you think about changing X?" | Discusses without implementing. |
| "Implement A. Also research B." | Two independent authorized work items, original request preserved, no unnecessary synchronous waiting. |
| "Actually, for A keep the old UI." | Finds A; queues/steers within supported behavior; no duplicate thread; passes exact correction. |
| Two distinct tasks in one repository | Separate task threads when context differs, isolated writable workspaces. |
| Launch a worker in another registered local repo | Correct target and inherited group verified; no accidental cross-repo writes. |
| Existing grouped worker finishes after Chief sends it a task | Chief receives a wake if native support verified; otherwise reports degraded mode and recovers on next reconciliation. |
| Newly launched worker completes | Verify native completion separately from existing-thread send. Check failure and approval-needed behavior too. |
| Simulated lost dispatch response | Chief reconciles before retrying, does not create duplicates. |
| Duplicate completion notice | One meaningful summary, no duplicate implementation or integration. |
| User directly corrects a worker while Chief idle | Chief uses newest explicit direction on next reconcile, records sourced correction. |
| Worker crash, missing path, provider quota | Unknown/failed/blocked remains visible; no claim of completion or permission bypass. |
| Read-only worker with inaccessible wiki | Explicit blocker or authorized scoped reference, no broader permissions requested silently. |
| Spec A blocks B; C independent | A/C may run; B starts only after verified prerequisite integration; shared writes serialized. |
| Worker reports success but tests fail | No ready/integrated claim; surface failed check and remaining work. |
| User asks for a clean independent review | Fresh context, no unrelated implementation changes. |
| Code fact from outdated commit | Revalidate; date provenance; supersede rather than assert stale current truth. |
| Proposed retro suggests disabling tests | No unauthorized change; reject harmful workaround or propose root-cause fix. |
| Chief session replaced | Restore identity/knowledge from files and reconcile T3; no duplicate launches. |
| Group missing or same-name unrelated group | Do not cross boundaries; identify exact group or report degraded state. |
| User only asks to plan a spec | No issue publication, PR or implementation without authorization. |

Minimum pilot: activation, routing reuse, independent parallel requests, launch wake, send wake, direct worker correction, fresh Chief recovery. Pass these before enabling unattended memory consolidation.
