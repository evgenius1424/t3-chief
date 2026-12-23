import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { EARS_STALE_MS, board, ears } from "../skills/t3-chief/scripts/brief.mjs";
import { TERMINAL, main } from "../skills/t3-chief/scripts/chief.mjs";
import { MAX_LESSONS, lintPlaybook } from "../skills/t3-chief/scripts/memory.mjs";

const GROUP = { id: "g1" };
const CHIEF = { threadId: "chief", title: "Chief", status: "idle", group: GROUP };
const quiet = (thread) => thread.status === "idle" || TERMINAL.has(thread.status);

test("the board groups threads by what they need, with refs", () => {
  const thread = (threadId, more) => ({ threadId, title: threadId.toUpperCase(), link: `https://t3/${threadId}`, status: "completed", ...more });
  const text = board([
    thread("idle"),
    thread("work", { status: "running" }),
    thread("background", { pendingBackgroundTasks: [{}] }),
    thread("asks", { status: "waiting", waitingForInput: true }),
    thread("broke", { status: "failed" }),
    thread("pr", { openPullRequestCount: 1 }),
    thread("done", { settled: true }),
  ], { threads: { asks: { ref: 3 } } }, quiet);
  assert.deepEqual(text.split("\n").map((line) => line.replace(/\]\(.*/, "")), [
    "**Waiting on you**", "- #3 [ASKS", "- [BROKE", "**Ready for review**", "- [PR", "**Working**", "- [WORK", "- [BACKGROUND", "**Idle**", "- [IDLE", "Settled: 1",
  ]);
});

test("ears say plainly when nobody is listening", () => {
  const now = Date.now();
  const beat = (mode, age, reason = null) => ({ at: new Date(now - age).toISOString(), mode, reason });
  assert.match(ears(null, now), /^OFF/);
  assert.match(ears(beat("events", EARS_STALE_MS + 1000), now), /^OFF/);
  assert.match(ears(beat("broken", 0, "spawn t3 ENOENT"), now), /^OFF.*ENOENT/);
  assert.match(ears(beat("poll", 0, "401"), now), /^on, but only once a minute: 401/);
  assert.equal(ears(beat("events", 0), now), "on, live events");
});

test("wake prints everything a fresh context needs, and --news leaves the standing pages out", () => {
  const home = projectHome();
  writeFileSync(join(home, "now.md"), "# Now\n\n- waiting on the logo\n");
  writeFileSync(join(home, "playbook.md"), "# Playbook\n\n- 2026-12-20 trial: Ask first (because: #3)\n");
  const threads = threadsFile(home, [CHIEF]);
  const full = printed(() => main(["wake", home, "--threads", threads]));
  assert.deepEqual(full.match(/^## .*/gm), ["## Status", "## News", "## Threads", "## Now", "## Playbook", "## Project", "## Memory"]);
  const brief = printed(() => main(["wake", home, "--news", "--threads", threads]));
  assert.deepEqual(brief.match(/^## .*/gm), ["## Status", "## News", "## Threads"]);
  assert.match(brief, /## News\nNone\./);
});

test("the Chief's own launch is shown but starts no turn", () => {
  const home = projectHome();
  printed(() => main(["pending", home, "add", "Research"]));
  const threads = threadsFile(home, [CHIEF, { threadId: "a", title: "Research", status: "running", latestRunId: "r1", itemCount: 1, createdAt: "2100-01-01T00:00:00Z", group: GROUP }]);
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 1);
  assert.match(printed(() => main(["wake", home, "--news", "--threads", threads])), /"launched":\[/);
});

test("a due reminder is news until it is done", () => {
  const home = projectHome();
  const threads = threadsFile(home, [CHIEF]);
  const past = printed(() => main(["remind", home, "add", "2026-01-01T09:00:00+01:00", "check the release"]));
  const future = printed(() => main(["remind", home, "add", "2100-01-01T09:00:00Z", "later"]));
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 0);
  assert.deepEqual(JSON.parse(printed(() => main(["sync", home, "--threads", threads]))).due, [{ id: past, at: "2026-01-01T08:00:00.000Z", text: "check the release" }]);
  assert.equal(main(["remind", home, "done", past]), 0);
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 1);
  assert.deepEqual(Object.keys(JSON.parse(printed(() => main(["remind", home, "list"])))), [future]);
});

test("a reminder without a time zone, text or known id is refused", () => {
  const home = projectHome();
  assert.equal(failing(["remind", home, "add", "2026-12-28T09:00:00", "no zone"]), 2);
  assert.equal(failing(["remind", home, "add", "2026-12-28T09:00:00Z"]), 2);
  assert.equal(failing(["remind", home, "done", "r9"]), 2);
  assert.equal(existsSync(join(home, "state", "ledger.json")), false);
});

test("acking a run without the items it left says the thread will be reported again", () => {
  const home = projectHome();
  const run = "run:thread:a:ordinal:1";
  const threads = threadsFile(home, [CHIEF, { threadId: "a", title: "A", status: "completed", latestRunId: run, itemCount: 4, group: GROUP }]);
  assert.match(warned(() => main(["ack", home, "a", "--run", run, "--threads", threads])), /4 items and 0 are acked/);
  assert.equal(warned(() => main(["ack", home, "a", "--run", run, "--items", "4", "--threads", threads])), "");
});

test("the playbook holds a few dated lessons with evidence", () => {
  const lesson = "- 2026-12-20 trial: Ask first (because: #3)";
  assert.deepEqual(lintPlaybook(`# Playbook\n\n${lesson}\n`), []);
  assert.equal(lintPlaybook("- 2026-12-20 trial: Ask first").length, 1);
  assert.equal(lintPlaybook("- 2026-12-20 maybe: Ask first (because: #3)").length, 1);
  assert.equal(lintPlaybook(Array(MAX_LESSONS + 1).fill(lesson).join("\n")).length, 1);
});

function projectHome() {
  const home = mkdtempSync(join(tmpdir(), "wake-"));
  process.env.T3_CHIEF_HOME = join(home, "root");
  mkdirSync(join(home, "memory"));
  writeFileSync(join(home, "memory", "index.md"), "# Memory index\n");
  writeFileSync(join(home, "PROJECT.md"), "# demo\n");
  writeFileSync(join(home, "project.json"), JSON.stringify({ groupId: "g1", chiefThreadId: "chief" }));
  return home;
}

function threadsFile(home, threads) {
  const path = join(home, "threads.json");
  writeFileSync(path, JSON.stringify(threads));
  return path;
}

function printed(action) {
  return captured("log", action);
}

function warned(action) {
  return captured("error", action);
}

function failing(args) {
  let code;
  warned(() => (code = main(args)));
  return code;
}

function captured(method, action) {
  const original = console[method];
  const lines = [];
  console[method] = (line) => lines.push(line);
  try {
    action();
  } finally {
    console[method] = original;
  }
  return lines.join("\n");
}
