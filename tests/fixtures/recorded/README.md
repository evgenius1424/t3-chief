# Recorded T3 responses (T3 Code 0.1.16, isolated server, Thread groups on), 2026-12-13

`list-*.json` and `show-*.json` are raw `t3 thread list/show --json` output.

`t3_thread_read.*.json` were printed by a Claude Haiku driver thread (file writes were declined), so they passed through a model. I compared every message against the server's database (read-only) and corrected these fields in place:

- t3_thread_read.tr_driver.json: #24 creationSource: echoed 'mcp' db 'provider'; missing from echo: message:launch-notice:here:mcp:launch:ac56634ae9a9d1caea0dd7 createdBy=agent src=server; missing from echo: approval-feedback:runtime-request:provider:claudeAgent:provi createdBy=user src=server; missing from echo: message:provider:claudeAgent:native-item:msg_011ChyruJ9oRs6X createdBy=agent src=provider; missing from echo: message:provider:claudeAgent:native-item:msg_011ChyruZz4LHBx createdBy=agent src=provider
- t3_thread_read.tr_scheduled.json: no differences
- t3_thread_read.tr_w1_runs1to3.json: #9 senderThreadId: echoed 'mcp:18b92493-f63b-47bf-aafb-afe108e9f2b6' db None; missing from echo: message:mcp:90a0329a-b8a6-4796-a59d-3847e4a54eab:thread-send createdBy=agent src=mcp; missing from echo: message:provider:claudeAgent:native-item:msg_011ChyruJFWWd81 createdBy=agent src=provider
- t3_thread_read.tr_w1_runs1to4.json: #9 senderThreadId: echoed 'mcp:18b92493-f63b-47bf-aafb-afe108e9f2b6' db None

Notes:
- "missing from echo" lists messages in the database for that thread that the echo does not contain. Fields were corrected in place, but missing items were not added. Most of them were created after the read: run 4 for `tr_w1_runs1to3`, and the driver's own later replies. The launch notice (created 14:04:15Z, before the driver's read) is a genuine omission: either Haiku dropped it or the messages view hides it. It is not settled which.
- Home directory paths were replaced with `~`.
- Thread `pr3 scheduled probe` was created by a scheduled task made in the app. `list-groups-off.json` was recorded after `threadGroupsEnabled` was set to false (applied without a restart).
