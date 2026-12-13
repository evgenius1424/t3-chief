import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { main } from "../skills/t3-chief/scripts/chief.mjs";

test("sync is read-only: a quiet gate run consumes nothing the next reconciliation needs", () => {
  const home = projectHome();
  const id = printed(() => main(["pending", home, "add", "Research"]));
  const threads = threadsFile(home, [{ threadId: "a", title: `[${id}] Research`, status: "running", latestRunId: "r1", itemCount: 1 }]);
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
