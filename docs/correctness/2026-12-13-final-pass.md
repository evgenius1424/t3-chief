# Final deterministic pass, 2026-12-13

Scope: `skills/t3-chief/scripts/chief.mjs` at `eaa2059`, seven review findings. No redesign. Each confirmed defect has a regression test that fails on `eaa2059` and passes after the fix. After this pass, changes come from observed dogfooding failures or new native T3 capabilities.

## Confirmed and fixed

| # | Defect | Fix | Tests |
| --- | --- | --- | --- |
| 1 | `ack` enforced run order only for threads already in the ledger, so a new thread could ack run 3 first. `--ordinal` alone was accepted, and `--ordinal 2` with run 3's id recorded run 3's id, which hid run 3 from sync. A run id of another thread, or of a run that does not exist yet, was accepted. | The ordinal comes from the run id (`run:thread:<id>:ordinal:<n>`); `--ordinal` is optional and must agree. `ack` refuses another thread's run, a run beyond the latest, a skipped run (also for new threads), `--ordinal` without `--run`, a valueless `--run`, `--baseline` with a thread id, and a run on an unlisted thread. A refused ack changes nothing; repeated and stale acks still change nothing. | `release.test.mjs`: newly found thread, refused acks, beyond the latest; seeded model now makes bad acks |
| 2 | A lock older than 10 minutes was taken from a living holder (a sleeping Mac). Two writers recovering the same dead holder's lock could both enter: one removed the lock the other had just created. 12 racing writers kept 4 to 8 of 12 updates. An unreadable lock was taken after 1 s. | Never take a lock from a living process, however old. A dead holder's lock is removed only under a second `lock.break` file, and only if it still is the same lock. An unreadable lock is never taken; the error says which files to delete. | `release.test.mjs`: living holder 11 min and 24 h, racing recovery with delayed reads |
| 3 | Any ack stored the question marker from the ack-time listing, so a question that arrived after the Chief read the digest was marked told. | The digest gives each waiting thread a `question` marker; only `ack --question <marker>` marks that one told. Run acks never touch it. | `release.test.mjs`: question between digest and ack, run ack; seeded model now has questions |
| 4 | Status and run id came from `thread list`, the run count from a later `thread show`. A run starting in between made the baseline record the new run as processed. | The run count is the latest run id's ordinal, so no second call is needed. Only for run ids without an ordinal does `thread show` supply status, run id and count together. | `cli-contract.test.mjs`: fake T3 whose `show` differs from `list` |
| 5 | A stale pending launch woke the gate only between 10 and 30 minutes, so a sleeping Mac could miss it entirely. | It wakes the gate until the Chief runs `pending <home> told <work id>`. Sync stays read-only. | `release.test.mjs`: stale launch after 10 hours |
| 6 | `home` trusted the cached index without checking for a second claim. A corrupt `project.json` was skipped silently, so another project could claim its group. Ledger entries without ordinals reprocessed every run. A ledger of the wrong shape crashed without a recovery hint. | `home` always scans the project homes. A corrupt `project.json` stops `home` and `init` with its path. Missing ordinals are taken from the stored run id. A misshapen ledger stops with the `.bak` hint. | `persistence.test.mjs` |
| 7 | From a path with a space, or through the symlink `install.sh --link` creates, the CLI did nothing and exited 0. A hung `t3` hung the sync forever. Thread lists over 1 MB failed. | Entry point compares real paths via `fileURLToPath`. `t3` calls time out after 60 s (`T3_CHIEF_T3_TIMEOUT_MS`), allow 256 MB of output, and report non-JSON output by command. | `cli-contract.test.mjs` |

## Rejected or not a separate defect

- **Tokens do not protect concurrent writes (2).** True only because a live lock could be taken over. With takeover limited to dead holders, two writers cannot both hold the lock; no separate fix.
- **Partial initialization (6).** `init` writes `project.json` atomically before scaffolding. A second `init` completes missing scaffolding without replacing the config. A folder without `project.json` is ignored by `home`. Both partial states are covered by regression tests; no ordering change.

## Remaining limitations

- **Question identity is `updatedAt`.** T3 lists no question or request id. Any thread update while it waits gives a new marker, so a question can be relayed twice; it is never marked told without being relayed.
- **PID reuse.** If a dead holder's pid is reused, the lock looks alive and writers fail with the delete hint. A crash inside the microseconds that `lock.break` exists needs the same manual delete.
- **Trust in the Chief's values.** `ack` checks run identity and order but cannot know whether the Chief actually processed the run, read every page (`hasMore`), or relayed the question.
- **Delivery.** Processing is at least once; relaying to the user is at most once per ack. Two Chiefs can relay twice.
- **Notifications.** T3 has no native wake for later runs or questions; the scheduled sync remains the only guarantee, and its interval bounds the delay.
- **Run history beyond 50.** Ordinals are checked, but outputs of runs older than T3's `runLimit` window are reached only by paging items.
