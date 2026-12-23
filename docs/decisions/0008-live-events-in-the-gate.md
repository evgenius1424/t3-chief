# 0008: Live events in the gate

Date: 2026-12-23

Amends decision 1 of [ADR 0006](0006-silent-gated-sync.md). Its other decisions stand.

## Context

The gate asked T3 once a minute whether anything was new. News therefore waited up to a minute, 30 seconds on average, and every check paid for a full `t3 thread list`. A gate that failed looked the same as a quiet one. A run queued behind a busy Chief could start a turn whose news was already handled.

T3 Code 0.1.17 offers three ways to be told instead of asking:

| Way | Verdict |
| --- | --- |
| `notifyOnCompletion` | First run of a launched thread only, best effort. Does not see the user's own conversations in threads. |
| MCP Events at `/mcp` (`thread.run_settled`, `thread.needs_input`) | Public and documented, but needs a browser sign-in that expires after 30 days, and something has to stay running to receive them. An ordinary T3 session token is refused (tried on 0.1.17). |
| `orchestration.subscribeShell`, the stream T3's own sidebar uses | Carries status, runs, questions and groups for every thread. A read-only session is enough and `t3 auth session issue` creates one without a prompt. Internal, so it may change in any release. |

T3 gives a gate script 60 seconds.

## Decision

1. **The gate listens.** `chief.mjs listen` keeps the sidebar stream open for 55 of the 60 seconds and exits 0 as soon as something needs the Chief. No daemon: T3's scheduler starts each window.
2. **Events say when, the ledger says what.** An event only triggers the same comparison as before. Losing one costs at most a minute.
3. **It holds while the Chief is busy** or waits on a question, and passes when the Chief is free.
4. **The Chief's own launches start no turn.** Neither do threads that left or that joined and still run.
5. **It fails loudly.** Every window writes a heartbeat. `wake` shows `Ears: OFF` with the reason when windows stop or fail, and says when the stream is unavailable and only the check at the start of each minute works.

## Consequences

- On a T3 0.1.17 server, the Chief's turn had started and finished 1.0 to 1.1 seconds after a thread's run ended (three runs, with a stub agent that answers instantly).
- News that lands between two windows waits for the next one: a few seconds normally, up to a minute right after a scheduled turn.
- A quiet minute costs one `t3 thread list` and one socket, and still leaves no trace in the Chief.
- A read-only session token is stored in `state/listener.json`, mode 0600, for 24 hours.
- Existing installations must paste a new gate line once. The old `sync --quiet` line keeps working at its old pace.
