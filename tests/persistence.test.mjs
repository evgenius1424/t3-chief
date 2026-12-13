import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { main } from "../skills/t3-chief/scripts/chief.mjs";

const CHIEF = new URL("../skills/t3-chief/scripts/chief.mjs", import.meta.url).pathname;

test("init refuses another project's group before writing anything", () => {
  withRoot((root) => {
    quietly(() => main(["init", "demo", "--group", "g1"]));
    quietly(() => main(["init", "other"]));
    assert.equal(quietly(() => main(["init", "other", "--group", "g1"])), 2);
    assert.equal(readJson(join(root, "projects", "other", "project.json")).groupId, null);
  });
});

test("moving a project to a new group releases the old one", () => {
  withRoot((root) => {
    quietly(() => main(["init", "demo", "--group", "g1"]));
    quietly(() => main(["init", "demo", "--group", "g2"]));
    assert.deepEqual(readJson(join(root, "index.json")).groups, { g2: "demo" });
  });
});

test("home rebuilds a lost or corrupt index from the project homes", () => {
  withRoot((root) => {
    quietly(() => main(["init", "demo", "--group", "g1"]));
    rmSync(join(root, "index.json"));
    assert.equal(quietly(() => main(["home", "g1"])), 0);
    writeFileSync(join(root, "index.json"), "{ half");
    assert.equal(quietly(() => main(["home", "g1"])), 0);
    assert.equal(quietly(() => main(["home", "g9"])), 1);
  });
});

test("home refuses when two project homes claim the same group", () => {
  withRoot((root) => {
    quietly(() => main(["init", "demo", "--group", "g1"]));
    quietly(() => main(["init", "copy"]));
    const path = join(root, "projects", "copy", "project.json");
    writeFileSync(path, JSON.stringify({ ...readJson(path), groupId: "g1" }));
    rmSync(join(root, "index.json"));
    assert.equal(quietly(() => main(["home", "g1"])), 2);
  });
});

test("a corrupt ledger stops the sync with a recovery hint and a backup to restore", () => {
  const home = projectHome();
  const threads = threadsFile(home, [thread("a", "r1")]);
  main(["ack", home, "a", "--run", "r1", "--ordinal", "1", "--threads", threads]);
  main(["ack", home, "a", "--run", "r1", "--ordinal", "1", "--threads", threads]);
  assert.ok(existsSync(join(home, "state", "ledger.json.bak")));
  writeFileSync(join(home, "state", "ledger.json"), '{"threads": {"a": ');
  const errors = [];
  assert.equal(capture(errors, () => main(["sync", home, "--threads", threads])), 2);
  assert.match(errors.join("\n"), /ledger\.json\.bak/);
});

test("a lock held by a live process blocks writers, and a dead holder's lock is taken over", () => {
  const home = projectHome();
  const threads = threadsFile(home, [thread("a", "r1")]);
  const lock = join(home, "state", "lock");
  process.env.T3_CHIEF_LOCK_WAIT_MS = "200";
  try {
    writeFileSync(lock, JSON.stringify({ pid: process.pid, at: Date.now() }));
    assert.equal(quietly(() => main(["ack", home, "a", "--run", "r1", "--ordinal", "1", "--threads", threads])), 2);
    writeFileSync(lock, JSON.stringify({ pid: 2 ** 22 + 17, at: Date.now() }));
    assert.equal(main(["ack", home, "a", "--run", "r1", "--ordinal", "1", "--threads", threads]), 0);
    assert.equal(existsSync(lock), false);
  } finally {
    delete process.env.T3_CHIEF_LOCK_WAIT_MS;
  }
});

test("concurrent acks from separate processes never lose each other's updates", async () => {
  const home = projectHome();
  const ids = Array.from({ length: 12 }, (_, i) => `t${i}`);
  const threads = threadsFile(home, ids.map((id) => thread(id, "r1")));
  await Promise.all(ids.map((id) => run(["ack", home, id, "--run", "r1", "--ordinal", "1", "--threads", threads])));
  assert.deepEqual(Object.keys(readJson(join(home, "state", "ledger.json")).threads).sort(), ids.sort());
});

test("home refuses a duplicate claim even while the index still points at one valid owner", () => {
  withRoot((root) => {
    quietly(() => main(["init", "demo", "--group", "g1"]));
    quietly(() => main(["init", "copy"]));
    const path = join(root, "projects", "copy", "project.json");
    writeFileSync(path, JSON.stringify({ ...readJson(path), groupId: "g1" }));
    assert.deepEqual(readJson(join(root, "index.json")).groups, { g1: "demo" });
    assert.equal(quietly(() => main(["home", "g1"])), 2);
  });
});

test("a corrupt project.json stops home and init instead of being skipped", () => {
  withRoot((root) => {
    quietly(() => main(["init", "demo", "--group", "g1"]));
    mkdirSync(join(root, "projects", "broken"));
    writeFileSync(join(root, "projects", "broken", "project.json"), "{ half");
    const errors = [];
    assert.equal(capture(errors, () => main(["home", "g1"])), 2);
    assert.equal(capture(errors, () => main(["init", "other", "--group", "g2"])), 2);
    assert.match(errors.join("\n"), /broken\/project\.json/);
    assert.equal(existsSync(join(root, "projects", "other")), false);
  });
});

test("a half-created project home without project.json is ignored by home", () => {
  withRoot((root) => {
    quietly(() => main(["init", "demo", "--group", "g1"]));
    mkdirSync(join(root, "projects", "partial", "state"), { recursive: true });
    assert.equal(quietly(() => main(["home", "g1"])), 0);
  });
});

test("ledger entries written before ordinals existed take their ordinal from the run id", () => {
  const home = projectHome();
  const run = (n) => `run:thread:a:ordinal:${n}`;
  writeFileSync(join(home, "state", "ledger.json"), JSON.stringify({ version: 1, pending: {}, threads: { a: { title: "a", runId: run(3), position: 4, itemCount: 5 } } }));
  const threads = threadsFile(home, [{ ...thread("a", run(4)), runCount: 4 }]);
  assert.deepEqual(syncDigest(home, threads).ended.map((t) => t.runs.map((r) => r.ordinal)), [[4]]);
});

test("a ledger with the wrong shape stops the sync with a recovery hint", () => {
  const home = projectHome();
  const threads = threadsFile(home, [thread("a", "r1")]);
  for (const text of ['{"threads": null, "pending": {}}', '[]', '{"threads": {"a": 3}, "pending": {}}', '{"threads": {"a": {"ordinal": "2"}}, "pending": {}}']) {
    writeFileSync(join(home, "state", "ledger.json"), text);
    const errors = [];
    assert.equal(capture(errors, () => main(["sync", home, "--threads", threads])), 2, text);
    assert.match(errors.join("\n"), /ledger\.json\.bak/, text);
  }
});

test("semantically corrupt ledgers fail safely with the backup hint", () => {
  const home = projectHome();
  const threads = threadsFile(home, [thread("a", "run:thread:a:ordinal:3")]);
  const states = [
    {},
    { version: 99, threads: {}, pending: {} },
    ...[
      { ordinal: -1 }, { ordinal: 9007199254740992 }, { runId: 3 },
      { runId: "run:thread:a:ordinal:3", ordinal: 2 },
      { runId: "run:thread:b:ordinal:1", ordinal: 1 },
      { runId: "run:thread:a:ordinal:nope", ordinal: 1 },
      { itemCount: -1 },
    ].map((a) => ({ threads: { a }, pending: {} })),
    { threads: {}, pending: { "w-1": { title: "lost", createdAt: "bad" } } },
  ];
  for (const state of states) {
    const text = JSON.stringify(state);
    writeFileSync(join(home, "state", "ledger.json"), text);
    const errors = [];
    assert.equal(capture(errors, () => main(["sync", home, "--threads", threads])), 2, text);
    assert.match(errors.join("\n"), /ledger\.json\.bak/, text);
    assert.equal(readFileSync(join(home, "state", "ledger.json"), "utf8"), text);
  }
});

test("legacy opaque run ids without an ordinal replay conservatively", () => {
  const home = projectHome();
  writeFileSync(join(home, "state", "ledger.json"), JSON.stringify({ threads: { a: { runId: "r3" } }, pending: {} }));
  const threads = threadsFile(home, [{ ...thread("a", "r3"), runCount: 3 }]);
  assert.equal(syncDigest(home, threads).ended.length, 1);
});

test("a valid JSON project with invalid fields cannot be silently ignored", () => {
  withRoot((root) => {
    quietly(() => main(["init", "demo", "--group", "g1"]));
    mkdirSync(join(root, "projects", "broken"));
    for (const value of [[], {}, { groupId: 3 }, { groupId: "g2", t3Projects: "repo" }]) {
      writeFileSync(join(root, "projects", "broken", "project.json"), JSON.stringify(value));
      assert.equal(quietly(() => main(["home", "g1"])), 2, JSON.stringify(value));
      assert.equal(quietly(() => main(["init", "other", "--group", "g3"])), 2);
      assert.equal(existsSync(join(root, "projects", "other")), false);
    }
  });
});

test("init completes a home whose project config was written before a crash", () => {
  withRoot((root) => {
    const home = join(root, "projects", "partial");
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, "project.json"), JSON.stringify({ groupId: "g1", chiefThreadId: "chief" }));
    assert.equal(quietly(() => main(["init", "partial"])), 0);
    for (const path of ["PROJECT.md", "memory/index.md", "retros/friction.md", "state"]) assert.ok(existsSync(join(home, path)), path);
    assert.equal(readJson(join(home, "project.json")).chiefThreadId, "chief");
  });
});

function syncDigest(home, threads) {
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

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CHIEF, ...args], { stdio: "ignore" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
  });
}

function thread(threadId, latestRunId) {
  return { threadId, title: threadId, status: "completed", latestRunId, itemCount: 1, group: { id: "g1", name: "demo" } };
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

function withRoot(body) {
  const root = mkdtempSync(join(tmpdir(), "chief-root-"));
  process.env.T3_CHIEF_HOME = root;
  try {
    body(root);
  } finally {
    delete process.env.T3_CHIEF_HOME;
  }
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function capture(errors, body) {
  const { log, error } = console;
  console.log = () => {};
  console.error = (line) => errors.push(String(line));
  try {
    return body();
  } finally {
    console.log = log;
    console.error = error;
  }
}

function quietly(body) {
  return capture([], body);
}

test("init refuses a group id T3 could not hold", () => {
  withRoot(() => {
    assert.equal(quietly(() => main(["init", "demo", "--group", "Language support"])), 2);
  });
});
