import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { main, withLock } from "../skills/t3-chief/scripts/chief.mjs";

test("acking run 3 while run 2 is unprocessed is refused and run 2 stays reported", () => {
  const home = projectHome({ a: { title: "a", runId: runId("a", 1), ordinal: 1 } });
  const threads = threadsFile(home, [thread("a", { latestRunId: runId("a", 3), runCount: 3 })]);
  assert.equal(quietly(() => main(["ack", home, "a", "--run", runId("a", 3), "--ordinal", "3", "--threads", threads])), 2);
  assert.equal(ledger(home).threads.a.ordinal, 1);
  const [ended] = digest(home, threads).ended;
  assert.deepEqual(ended.runs, [{ ordinal: 2, runId: runId("a", 2) }, { ordinal: 3, runId: runId("a", 3) }]);
  assert.equal(main(["ack", home, "a", "--run", runId("a", 2), "--threads", threads]), 0);
  assert.equal(main(["ack", home, "a", "--run", runId("a", 3), "--threads", threads]), 0);
  assert.equal(digest(home, threads).ended.length, 0);
});

test("ack never registers another group's thread, so turning groups off cannot pull it in", () => {
  const home = projectHome();
  const on = threadsFile(home, [thread("x", { group: { id: "g2", name: "other" } })]);
  assert.equal(quietly(() => main(["ack", home, "x", "--threads", on])), 0);
  assert.equal("x" in ledger(home).threads, false);
  const off = threadsFile(home, [thread("x", { group: undefined })]);
  const after = digest(home, off);
  assert.deepEqual([...after.joined, ...after.ended, ...after.changed].map((t) => t.threadId), []);
});

test("acking a thread that moved to another group drops it, and left is reported once", () => {
  const home = projectHome({ m: { title: "m", runId: runId("m", 1), ordinal: 1 } });
  const threads = threadsFile(home, [thread("m", { group: { id: "g2", name: "other" } })]);
  assert.deepEqual(digest(home, threads).left.map((t) => t.threadId), ["m"]);
  assert.equal(quietly(() => main(["ack", home, "m", "--threads", threads])), 0);
  assert.deepEqual(digest(home, threads).left, []);
});

test("baseline leaves a running run unprocessed, so its completion is reported", () => {
  const home = projectHome();
  const running = threadsFile(home, [thread("a", { status: "running", latestRunId: runId("a", 2), runCount: 2 })]);
  main(["ack", home, "--baseline", "--threads", running]);
  assert.equal(digest(home, running).ended.length, 0);
  const done = threadsFile(home, [thread("a", { latestRunId: runId("a", 2), runCount: 2 })]);
  assert.deepEqual(digest(home, done).ended.map((t) => t.runs.map((r) => r.ordinal)), [[2]]);
});

test("acking a run that is still running is refused", () => {
  const home = projectHome({ a: { title: "a", runId: runId("a", 1), ordinal: 1 } });
  const threads = threadsFile(home, [thread("a", { status: "running", latestRunId: runId("a", 2), runCount: 2 })]);
  assert.equal(quietly(() => main(["ack", home, "a", "--run", runId("a", 2), "--ordinal", "2", "--threads", threads])), 2);
});

test("an old lock held by a live process is not taken over", () => {
  const home = projectHome();
  const threads = threadsFile(home, [thread("a")]);
  process.env.T3_CHIEF_LOCK_WAIT_MS = "200";
  try {
    writeFileSync(join(home, "state", "lock"), JSON.stringify({ pid: process.pid, at: Date.now() - 120_000 }));
    assert.equal(quietly(() => main(["ack", home, "a", "--threads", threads])), 2);
  } finally {
    delete process.env.T3_CHIEF_LOCK_WAIT_MS;
  }
});

test("a writer never removes a lock that another writer took over", () => {
  const home = projectHome();
  const lock = join(home, "state", "lock");
  withLock(lock, () => writeFileSync(lock, JSON.stringify({ pid: process.pid, at: Date.now(), token: "someone-else" })));
  assert.equal(existsSync(lock), true);
});

test("the scheduler gate stays quiet about a question the Chief already relayed, until a new one comes", () => {
  const home = projectHome({ a: { title: "a", runId: runId("a", 1), ordinal: 1 } });
  const waiting = { status: "running", latestRunId: runId("a", 2), runCount: 2, waitingForInput: true, updatedAt: "2026-12-13T10:00:00Z" };
  const threads = threadsFile(home, [thread("a", waiting)]);
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 0);
  assert.equal(main(["ack", home, "a", "--threads", threads]), 0);
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 1);
  assert.deepEqual(digest(home, threads).needsYou.map((t) => [t.threadId, t.told]), [["a", true]]);
  const again = threadsFile(home, [thread("a", { ...waiting, updatedAt: "2026-12-13T11:00:00Z" })]);
  assert.equal(main(["sync", home, "--threads", again, "--quiet"]), 0);
});

test("a stale pending launch wakes the scheduler once, then stays listed without waking it", () => {
  const home = projectHome();
  const createdAt = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();
  const threads = threadsFile(home, []);
  writeFileSync(join(home, "state", "ledger.json"), JSON.stringify({ version: 1, threads: {}, pending: { "w-aaaaaa": { title: "x", createdAt: createdAt(15) } } }));
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 0);
  writeFileSync(join(home, "state", "ledger.json"), JSON.stringify({ version: 1, threads: {}, pending: { "w-aaaaaa": { title: "x", createdAt: createdAt(120) } } }));
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 1);
  assert.equal(digest(home, threads).stalePending.length, 1);
});

function runId(threadId, ordinal) {
  return `run:thread:${encodeURIComponent(threadId)}:ordinal:${ordinal}`;
}

function thread(threadId, fields = {}) {
  return { threadId, title: threadId, status: "completed", latestRunId: runId(threadId, 1), runCount: 1, itemCount: 5, group: { id: "g1", name: "demo" }, ...fields };
}

function digest(home, threads) {
  let out = "";
  const { log } = console;
  console.log = (line) => (out += line);
  try {
    main(["sync", home, "--threads", threads]);
  } finally {
    console.log = log;
  }
  return JSON.parse(out);
}

function ledger(home) {
  return JSON.parse(readFileSync(join(home, "state", "ledger.json"), "utf8"));
}

function threadsFile(home, threads) {
  const path = join(home, "threads.json");
  writeFileSync(path, JSON.stringify(threads));
  return path;
}

function projectHome(known = {}) {
  const home = mkdtempSync(join(tmpdir(), "chief-home-"));
  mkdirSync(join(home, "state"));
  writeFileSync(join(home, "project.json"), JSON.stringify({ groupId: "g1", chiefThreadId: "chief" }));
  if (Object.keys(known).length) writeFileSync(join(home, "state", "ledger.json"), JSON.stringify({ version: 1, threads: known, pending: {} }));
  return home;
}

function quietly(body) {
  const { log, error } = console;
  console.log = () => {};
  console.error = () => {};
  try {
    return body();
  } finally {
    console.log = log;
    console.error = error;
  }
}
