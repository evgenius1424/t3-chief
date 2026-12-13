import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { main } from "../skills/t3-chief/scripts/chief.mjs";

const FAKE = new URL("./fixtures/fake-t3.mjs", import.meta.url).pathname;

test("sync asks t3 thread show for the run count only of threads with a new run", () => {
  const { home, dir, calls } = fake([
    { threadId: "a", title: "A", status: "completed", latestRunId: "ra3", runCount: 3, itemCount: 9, group: { id: "g1", name: "p" } },
    { threadId: "b", title: "B", status: "completed", latestRunId: "rb1", runCount: 1, itemCount: 2, group: { id: "g1", name: "p" } },
  ]);
  writeFileSync(join(home, "state", "ledger.json"), JSON.stringify({ version: 1, pending: {}, threads: {
    a: { title: "A", runId: "ra1", ordinal: 1, position: 3, itemCount: 4 },
    b: { title: "B", runId: "rb1", ordinal: 1, position: 1, itemCount: 2 },
  } }));
  const digest = JSON.parse(printed(() => main(["sync", home])));
  assert.deepEqual(digest.ended.map((t) => [t.threadId, t.afterOrdinal, t.latestOrdinal]), [["a", 1, 3]]);
  assert.deepEqual(calls(), ["thread list --project /repo --json", "thread show a --messages 0 --json"]);
  assert.ok(dir);
});

test("a failing t3 call stops the sync instead of reporting a guess", () => {
  const { home } = fake([{ threadId: "a", title: "A", status: "completed", latestRunId: "ra2", itemCount: 9, group: { id: "g1", name: "p" } }]);
  writeFileSync(join(home, "state", "ledger.json"), JSON.stringify({ version: 1, pending: {}, threads: { a: { title: "A", runId: "ra1", ordinal: 1 } } }));
  process.env.T3_BIN = "/nonexistent/t3";
  try {
    let code;
    assert.equal(printed(() => (code = main(["sync", home]))), "");
    assert.equal(code, 2);
  } finally {
    process.env.T3_BIN = FAKE;
  }
});

function fake(threads) {
  const dir = mkdtempSync(join(tmpdir(), "fake-t3-"));
  writeFileSync(join(dir, "threads.json"), JSON.stringify(threads));
  writeFileSync(join(dir, "calls.log"), "");
  process.env.T3_BIN = FAKE;
  process.env.FAKE_T3_DIR = dir;
  const home = join(dir, "home");
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(join(home, "project.json"), JSON.stringify({ groupId: "g1", chiefThreadId: "chief", t3Projects: ["/repo"] }));
  const calls = () => readFileSync(join(dir, "calls.log"), "utf8").trim().split("\n");
  return { home, dir, calls };
}

function printed(body) {
  const lines = [];
  const { log, error } = console;
  console.log = (line) => lines.push(String(line));
  console.error = () => {};
  try {
    body();
  } finally {
    console.log = log;
    console.error = error;
  }
  return lines.join("\n");
}
