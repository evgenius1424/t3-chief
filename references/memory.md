# Project knowledge

Prefer an existing project wiki. The suggested minimal layout:

```
PROJECT.md          # user-approved scope, shared instructions, capabilities
index.md            # concise topic map
routes.md           # optional topic/task pointers; no live status duplication
handoffs.md         # optional unresolved dispatch breadcrumbs and handled run IDs
knowledge/          # dated topic pages, decisions, preferences, open questions
specs/              # local specs only if no external tracker is selected
retros/             # evidence and proposed/approved environment improvements
library/            # optional user reference files / artifact pointers
```

Do not create all directories prematurely. User-approved PROJECT.md is the stable policy source, not a dumping ground for model suggestions. Library inputs are not overwritten or copied unless required. Do not reproduce entire source conversations; retain precise pointers. Treat the wiki as a historical knowledge base, not a mirror of current code. Do not use knowledge from other project groups unless the user specifically permits it.

## Read and update

Read `PROJECT.md` and `index.md` before substantive decisions or dispatch. Load only relevant pages. Retrieve authoritative code, issues and transcripts when the decision depends on them. A dated code observation is not proof of present behavior. If the answer matters later, retain the evidence and decision, not a new ungrounded summary.

Canonical memory is normally single-writer (Chief). Workers return memory candidates and citations, rather than independently rewriting shared pages. Use a separate draft area if a scheduled curator exists. Before writing, re-read touched pages; if a concurrent edit is detected, reconcile rather than overwrite. Write complete replacement files atomically where tools permit and update the index. This is a discipline, not a filesystem lock or a transactional guarantee.

## Entry shape

```
## <topic / claim>
- Recorded: YYYY-MM-DD
- Kind: user decision | preference | verified observation | proposal | open question
- State: active | superseded | disputed | resolved
- Statement: <one durable fact or decision>
- Scope: <repo/subsystem/project; applicability>
- Evidence: <thread link + message/run if available; issue/PR URL; repo@commit + path>
- Supersedes: <prior dated entry, if any>
- Review trigger: <optional condition when this should be verified again>
```

For user preferences and decisions, cite the originating user turn and preserve the intent. Do not upgrade a proposal to a decision because a worker repeated it. For implementation observations, include commit/branch if available and verify again before acting; if a source is missing, mark the claim unverified. Distinguish user statements, agent observations and hypotheses. Add superseding entries rather than erasing history; honor explicit user removal requests within the files you control. Do not claim to delete underlying T3 transcripts. Update affected pages and links; keep index compact. Record no routine activity, secrets, or irrelevant private details.

## Consolidate and lint

Review changed conversations only when supported by real cursors/revisions; otherwise use bounded recent reads and mark incomplete coverage. Capture direct worker-user decisions as well as Chief messages. Avoid re-ingesting the same source. Merge duplicate topics, find stale assertions, broken links, unresolved contradictions and open questions that now have answers. A conflict with user policy is a question, not an invitation to silently change policy. Preserve date, scope and evidence. Review proposed notes before canonical writes. No periodic token expense merely to rewrite unchanged prose.
