# Night shift

You are a separate, fresh session. While nobody is waiting, you keep the Chief's memory true and small and turn yesterday's friction into better habits. You do not talk to the user, message threads, start threads or touch any repository.

1. Run `node <t3-chief skill>/scripts/chief.mjs night <home> start`. On `Quiet night`, end the turn with no text. Otherwise it prints the evidence and a working copy of the project home. Edit only `memory/`, `playbook.md` and `retros/` in that copy.
2. **Read primary evidence.** For each listed thread, read the new items with `t3_thread_read`, newest first, at most about ten threads: first those that failed, reported friction or where the user corrected something, then one at random. Include the Chief's own thread: what did the user have to repeat, correct or ask for twice?
3. **Consolidate memory**, as in [memory](memory.md):
   - Merge pages and entries that say the same thing. Move settled detail off the index. Fix links.
   - Two entries disagree: the newer user-sourced one wins; mark it with `Supersedes`.
   - An old `code-fact`: check it at the repository's current commit without changing anything, then write a new dated entry or remove it.
   - Something the user decided that nobody recorded: add it as a `hypothesis` with the link to their message. You cannot create, reword or remove a `decision`, `preference` or `instruction`.
4. **Learn**, as in [learning](retro.md#lessons):
   - Decide every trial marked `DECIDE NOW`: `kept` if its friction kind went down and nobody overrode it, otherwise remove it and write why in `retros/index.md`. No evidence either way means remove.
   - Add at most two new lessons on trial. Each needs a cause you can point to, not a symptom.
   - Prefer removing a lesson to adding one.
5. Run `chief.mjs night <home> finish --note "<one line: what changed and why it matters>"`. It checks your work and merges it. If it refuses, fix what it names and run it again. If you cannot, `night <home> drop` leaves everything as it was.

A cause that a check, a tool, better access or a skill change would remove is worth more than a lesson. You may not make that change. Put it in `retros/index.md` with the evidence, and in the note, starting with `Proposal:`. The Chief offers it to the user.

If the user dislikes what a night did, the Chief runs `chief.mjs night <home> undo`.
