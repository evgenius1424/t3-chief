import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { main } from "../skills/t3-chief/scripts/chief.mjs";

const FAKE = fileURLToPath(new URL("./fixtures/fake-t3.mjs", import.meta.url));
const CHIEF = fileURLToPath(new URL("../skills/t3-chief/scripts/chief.mjs", import.meta.url));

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

test("wake quotes what the user typed in the runs that ended, and nothing an agent sent", () => {
  const { home, dir } = fake([{ threadId: "a", title: "A", status: "completed", latestRunId: "run:thread:a:ordinal:2", itemCount: 9, group: { id: "g1", name: "p" } }]);
  writeFileSync(join(home, "state", "ledger.json"), JSON.stringify({ version: 1, pending: {}, threads: { a: { title: "A", runId: "run:thread:a:ordinal:1", ordinal: 1, position: 3, itemCount: 4 } } }));
  const message = (ordinal, role, createdBy, creationSource, text) => ({ role, runId: `run:thread:a:ordinal:${ordinal}`, createdBy, creationSource, senderThreadId: null, text });
  const show = (messages) => {
    writeFileSync(join(dir, "messages.json"), JSON.stringify(messages));
    return JSON.parse(printed(() => main(["wake", home, "--news"])).match(/^## News\n(.*)$/m)[1]).ended[0].userSaid;
  };
  assert.deepEqual(show([
    message(1, "user", "user", "web", "Already handled."),
    message(2, "user", "user", "mobile", "Use teal."),
    message(2, "user", "agent", "mcp", "The user wants blue."),
    message(2, "assistant", "agent", "provider", "Done."),
  ]), ["Use teal."]);
  assert.equal(show([{ role: "user", runId: "run:thread:a:ordinal:2", text: "T3 0.1.17 names no sender" }]), undefined);
});

test("gate prints a shell line that runs the listener with this node, PATH and t3", () => {
  const { home, dir } = fake([]);
  const line = printed(() => main(["gate", home])).trim();
  assert.ok(line.startsWith("PATH='"));
  assert.ok(line.includes(`T3_BIN='${FAKE}'`));
  assert.ok(line.includes(`'${process.execPath}' '${CHIEF}' 'listen'`));
  const run = spawnSync("/bin/sh", ["-c", line], { encoding: "utf8", env: { FAKE_T3_DIR: dir, T3CODE_HOME: dir } });
  assert.equal(run.status, 1);
  assert.equal(run.stdout, "");
});

test("gate refuses to print a line that could not reach t3", () => {
  const { home } = fake([]);
  process.env.T3_BIN = "/nonexistent/t3";
  try {
    let code;
    assert.equal(printed(() => (code = main(["gate", home]))), "");
    assert.equal(code, 2);
  } finally {
    process.env.T3_BIN = FAKE;
  }
});

test("sync exits 0 whenever it prints, and 1 only for a quiet gate with nothing new", () => {
  const { home } = fake([]);
  assert.equal(quietlyPrinted(() => main(["sync", home])), 0);
  assert.equal(main(["sync", home, "--quiet"]), 1);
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

test("a run that starts between thread list and thread show is never acked by the baseline", () => {
  const run = (n) => `run:thread:a:ordinal:${n}`;
  const { home, dir } = fake([{ threadId: "a", title: "A", status: "completed", latestRunId: run(1), runCount: 1, itemCount: 2, group: { id: "g1", name: "p" } }]);
  writeFileSync(join(dir, "show.json"), JSON.stringify([{ threadId: "a", title: "A", status: "running", latestRunId: run(2), runCount: 2, itemCount: 3, group: { id: "g1", name: "p" } }]));
  assert.equal(main(["ack", home, "--baseline"]), 0);
  writeFileSync(join(dir, "threads.json"), JSON.stringify([{ threadId: "a", title: "A", status: "completed", latestRunId: run(2), runCount: 2, itemCount: 4, group: { id: "g1", name: "p" } }]));
  const digest = JSON.parse(printed(() => main(["sync", home])));
  assert.deepEqual(digest.ended.map((t) => t.runs), [[{ ordinal: 2, runId: run(2) }]]);
});

test("when run ids carry no ordinal, the run count comes with the status and run id of the same thread show", () => {
  const { home, dir } = fake([{ threadId: "a", title: "A", status: "completed", latestRunId: "ra1", runCount: 1, itemCount: 2, group: { id: "g1", name: "p" } }]);
  writeFileSync(join(dir, "show.json"), JSON.stringify([{ threadId: "a", title: "A", status: "running", latestRunId: "ra2", runCount: 2, itemCount: 3, group: { id: "g1", name: "p" } }]));
  assert.equal(main(["ack", home, "--baseline"]), 0);
  const known = JSON.parse(readFileSync(join(home, "state", "ledger.json"), "utf8")).threads.a;
  assert.deepEqual([known.ordinal, known.runId], [1, null]);
});

test("a hung t3 call times out and stops the sync", () => {
  const { home, dir } = fake([]);
  writeFileSync(join(dir, "hang"), "");
  process.env.T3_CHIEF_T3_TIMEOUT_MS = "300";
  try {
    const started = Date.now();
    assert.equal(printed(() => main(["sync", home])), "");
    assert.ok(Date.now() - started < 10_000);
  } finally {
    delete process.env.T3_CHIEF_T3_TIMEOUT_MS;
  }
});

test("a thread list larger than a megabyte is read whole", () => {
  const threads = Array.from({ length: 1500 }, (_, i) => ({ threadId: `t${i}`, title: "x".repeat(1000), status: "idle", itemCount: 0, group: { id: "g9", name: "other" } }));
  const { home } = fake(threads);
  assert.equal(main(["sync", home, "--quiet"]), 1);
});

test("the CLI runs from a path with spaces and through the symlink that a linked install creates", () => {
  const dir = mkdtempSync(join(tmpdir(), "chief cli "));
  cpSync(dirname(CHIEF), join(dir, "skill dir", "scripts"), { recursive: true });
  symlinkSync(join(dir, "skill dir"), join(dir, "linked skill"));
  for (const script of [join(dir, "skill dir", "scripts", "chief.mjs"), join(dir, "linked skill", "scripts", "chief.mjs")]) {
    const result = spawnSync(process.execPath, [script], { encoding: "utf8" });
    assert.equal(result.status, 2, script);
    assert.match(result.stderr, /^usage:/, script);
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

function quietlyPrinted(body) {
  let code;
  printed(() => (code = body()));
  return code;
}
