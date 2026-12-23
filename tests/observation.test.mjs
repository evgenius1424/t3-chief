import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { main } from "../skills/t3-chief/scripts/chief.mjs";

const LATER = "2100-01-01T00:00:00Z";
const CHIEF = { threadId: "chief", title: "Chief", status: "idle", group: { id: "g1" } };

test("sync is read-only: a quiet gate run consumes nothing the next reconciliation needs", () => {
  const home = projectHome();
  const id = printed(() => main(["pending", home, "add", "Research"]));
  const threads = threadsFile(home, [{ threadId: "a", title: `[${id}] Research`, status: "completed", latestRunId: "r1", itemCount: 1 }]);
  const before = readFileSync(ledgerPath(home), "utf8");
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 0);
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 0);
  assert.equal(readFileSync(ledgerPath(home), "utf8"), before);
  const first = JSON.parse(printed(() => main(["sync", home, "--threads", threads])));
  const second = JSON.parse(printed(() => main(["sync", home, "--threads", threads])));
  assert.deepEqual(first, second);
  assert.deepEqual(first.launched.map((l) => [l.workId, l.threadId]), [[id, "a"]]);
});

test("sync on a fresh home creates no state", () => {
  const home = projectHome();
  const threads = threadsFile(home, []);
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 1);
  assert.equal(existsSync(ledgerPath(home)), false);
});

test("acking the launched thread is what resolves the pending launch", () => {
  const home = projectHome();
  const id = printed(() => main(["pending", home, "add", "Research"]));
  const threads = threadsFile(home, [{ threadId: "a", title: `[${id}] Research`, status: "running", latestRunId: "r1", itemCount: 1 }]);
  main(["ack", home, "a", "--threads", threads]);
  const ledger = JSON.parse(readFileSync(ledgerPath(home), "utf8"));
  assert.deepEqual(ledger.pending, {});
  assert.equal(ledger.threads.a.workId, id);
  assert.equal(JSON.parse(printed(() => main(["sync", home, "--threads", threads]))).launched.length, 0);
});

test("a plain title in the project's group resolves the pending launch", () => {
  const home = projectHome();
  const id = printed(() => main(["pending", home, "add", "Research"]));
  const threads = threadsFile(home, [CHIEF, grouped("a", "Research", LATER)]);
  const digest = JSON.parse(printed(() => main(["sync", home, "--threads", threads])));
  assert.equal(digest.plainTitles, true);
  assert.deepEqual(digest.launched.map((l) => [l.workId, l.threadId]), [[id, "a"]]);
  main(["ack", home, "a", "--threads", threads]);
  const ledger = JSON.parse(readFileSync(ledgerPath(home), "utf8"));
  assert.deepEqual(ledger.pending, {});
  assert.equal(ledger.threads.a.workId, id);
});

test("a plain title never matches an older, ungrouped, foreign or differently titled thread", () => {
  const home = projectHome();
  printed(() => main(["pending", home, "add", "Research"]));
  const threads = threadsFile(home, [
    grouped("older", "Research", "2020-01-01T00:00:00Z"),
    { ...grouped("loose", "Research", LATER), group: undefined },
    { ...grouped("foreign", "Research", LATER), group: { id: "g2" } },
    grouped("other", "Research more", LATER),
  ]);
  assert.deepEqual(JSON.parse(printed(() => main(["sync", home, "--threads", threads]))).launched, []);
});

test("two pending launches with one title claim one thread each", () => {
  const home = projectHome();
  const ids = [1, 2].map(() => printed(() => main(["pending", home, "add", "Research"])));
  const one = threadsFile(home, [grouped("a", "Research", LATER)]);
  assert.equal(JSON.parse(printed(() => main(["sync", home, "--threads", one]))).launched.length, 1);
  main(["ack", home, "a", "--threads", one]);
  const both = threadsFile(home, [grouped("a", "Research", LATER), grouped("b", "Research", LATER)]);
  assert.deepEqual(JSON.parse(printed(() => main(["sync", home, "--threads", both]))).launched.map((l) => [l.workId, l.threadId]), [[ids[1], "b"]]);
});

test("titles need the work id when the Chief is not in the project's group", () => {
  const home = projectHome();
  const threads = threadsFile(home, [{ threadId: "chief", title: "Chief", status: "idle" }]);
  assert.equal(JSON.parse(printed(() => main(["sync", home, "--threads", threads]))).plainTitles, false);
});

function ledgerPath(home) {
  return join(home, "state", "ledger.json");
}

function threadsFile(home, threads) {
  const path = join(home, "threads.json");
  writeFileSync(path, JSON.stringify(threads));
  return path;
}

function projectHome() {
  const home = mkdtempSync(join(tmpdir(), "chief-home-"));
  mkdirSync(join(home, "state"));
  writeFileSync(join(home, "project.json"), JSON.stringify({ groupId: "g1", chiefThreadId: "chief" }));
  return home;
}

function printed(body) {
  const lines = [];
  const { log } = console;
  console.log = (line) => lines.push(String(line));
  try {
    body();
  } finally {
    console.log = log;
  }
  return lines.join("\n").trim();
}

function grouped(threadId, title, createdAt) {
  return { threadId, title, createdAt, status: "running", latestRunId: "r1", itemCount: 1, group: { id: "g1" } };
}
