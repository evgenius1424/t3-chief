import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { main, withLock } from "../skills/t3-chief/scripts/chief.mjs";

const CHIEF = new URL("../skills/t3-chief/scripts/chief.mjs", import.meta.url).href;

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
  const [question] = digest(home, threads).needsYou;
  assert.equal(main(["ack", home, "a", "--question", question.question, "--threads", threads]), 0);
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 1);
  assert.deepEqual(digest(home, threads).needsYou.map((t) => [t.threadId, t.told]), [["a", true]]);
  const again = threadsFile(home, [thread("a", { ...waiting, updatedAt: "2026-12-13T11:00:00Z" })]);
  assert.equal(main(["sync", home, "--threads", again, "--quiet"]), 0);
});

test("a question that appears between reading the digest and acking stays untold", () => {
  const home = projectHome({ a: { title: "a", runId: runId("a", 1), ordinal: 1 } });
  const waiting = { status: "running", latestRunId: runId("a", 2), runCount: 2, waitingForInput: true, updatedAt: "2026-12-13T10:00:00Z" };
  const [seen] = digest(home, threadsFile(home, [thread("a", waiting)])).needsYou;
  const later = threadsFile(home, [thread("a", { ...waiting, updatedAt: "2026-12-13T10:05:00Z" })]);
  assert.equal(main(["ack", home, "a", "--question", seen.question, "--threads", later]), 0);
  assert.deepEqual(digest(home, later).needsYou.map((t) => t.told), [false]);
  assert.equal(main(["sync", home, "--threads", later, "--quiet"]), 0);
});

test("acking a run never marks a waiting question as told", () => {
  const home = projectHome({ a: { title: "a", runId: runId("a", 1), ordinal: 1 } });
  const threads = threadsFile(home, [thread("a", { status: "running", latestRunId: runId("a", 3), runCount: 3, waitingForInput: true, updatedAt: "2026-12-13T10:00:00Z" })]);
  assert.equal(main(["ack", home, "a", "--run", runId("a", 2), "--threads", threads]), 0);
  assert.deepEqual(digest(home, threads).needsYou.map((t) => t.told), [false]);
});

test("a stale pending launch wakes the scheduler until its warning is acked, however long the Chief was away", () => {
  const home = projectHome();
  const threads = threadsFile(home, []);
  const createdAt = new Date(Date.now() - 600 * 60_000).toISOString();
  writeFileSync(join(home, "state", "ledger.json"), JSON.stringify({ version: 1, threads: {}, pending: { "w-aaaaaa": { title: "x", createdAt } } }));
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 0);
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 0);
  assert.deepEqual(digest(home, threads).stalePending.map((p) => [p.workId, p.told]), [["w-aaaaaa", false]]);
  assert.equal(main(["pending", home, "told", "w-aaaaaa"]), 0);
  assert.equal(main(["sync", home, "--threads", threads, "--quiet"]), 1);
  assert.deepEqual(digest(home, threads).stalePending.map((p) => [p.workId, p.told]), [["w-aaaaaa", true]]);
});

test("a newly found thread cannot ack run 3 before runs 1 and 2", () => {
  const home = projectHome();
  const threads = threadsFile(home, [thread("a", { latestRunId: runId("a", 3), runCount: 3 })]);
  assert.equal(quietly(() => main(["ack", home, "a", "--run", runId("a", 3), "--threads", threads])), 2);
  assert.equal(main(["ack", home, "a", "--threads", threads]), 0);
  assert.equal(quietly(() => main(["ack", home, "a", "--run", runId("a", 3), "--threads", threads])), 2);
  assert.deepEqual(digest(home, threads).ended[0].runs.map((r) => r.ordinal), [1, 2, 3]);
});

test("ack refuses a run that does not match its ordinal, its thread or the thread's runs, and changes nothing", () => {
  const home = projectHome({ a: { title: "a", runId: runId("a", 1), ordinal: 1 } });
  const threads = threadsFile(home, [thread("a", { latestRunId: runId("a", 3), runCount: 3 }), thread("b", { latestRunId: runId("b", 2), runCount: 2 })]);
  const before = readFileSync(join(home, "state", "ledger.json"), "utf8");
  const refused = [
    ["a", "--run", runId("a", 3), "--ordinal", "2"],
    ["a", "--run", runId("a", 2), "--ordinal", "3"],
    ["a", "--ordinal", "2"],
    ["a", "--run", runId("b", 2)],
    ["a", "--run"],
    ["a", "--run", runId("a", 0), "--ordinal", "0"],
    ["a", "--run", "r2"],
    ["gone", "--run", runId("gone", 1)],
    ["a", "--baseline"],
  ];
  for (const args of refused) {
    assert.equal(quietly(() => main(["ack", home, ...args, "--threads", threads])), 2, args.join(" "));
    assert.equal(readFileSync(join(home, "state", "ledger.json"), "utf8"), before, args.join(" "));
  }
  assert.deepEqual(digest(home, threads).ended[0].runs.map((r) => r.ordinal), [2, 3]);
});

test("ack refuses a run beyond the thread's latest, and repeated or stale acks change nothing", () => {
  const home = projectHome({ a: { title: "a", runId: runId("a", 2), ordinal: 2 } });
  const threads = threadsFile(home, [thread("a", { latestRunId: runId("a", 3), runCount: 3 })]);
  assert.equal(main(["ack", home, "a", "--run", runId("a", 3), "--threads", threads]), 0);
  assert.equal(main(["ack", home, "a", "--run", runId("a", 3), "--threads", threads]), 0);
  assert.equal(main(["ack", home, "a", "--run", runId("a", 1), "--threads", threads]), 0);
  assert.equal(quietly(() => main(["ack", home, "a", "--run", runId("a", 4), "--threads", threads])), 2);
  assert.equal(quietly(() => main(["ack", home, "a", "--run", "r4", "--ordinal", "4", "--threads", threads])), 2);
  assert.deepEqual([ledger(home).threads.a.ordinal, ledger(home).threads.a.runId], [3, runId("a", 3)]);
  assert.equal(digest(home, threads).ended.length, 0);
});

test("a lock held by a living process is never taken over, however old", () => {
  const home = projectHome();
  const threads = threadsFile(home, [thread("a")]);
  const lock = join(home, "state", "lock");
  process.env.T3_CHIEF_LOCK_WAIT_MS = "200";
  try {
    for (const holder of [{ pid: process.pid, at: Date.now() - 11 * 60_000 }, { pid: process.pid, at: Date.now() - 24 * 60 * 60_000 }]) {
      writeFileSync(lock, JSON.stringify(holder));
      assert.equal(quietly(() => main(["ack", home, "a", "--threads", threads])), 2);
      assert.deepEqual(JSON.parse(readFileSync(lock, "utf8")), holder);
    }
    writeFileSync(lock, "");
    assert.equal(quietly(() => main(["ack", home, "a", "--threads", threads])), 2);
    assert.equal(existsSync(lock), true);
  } finally {
    delete process.env.T3_CHIEF_LOCK_WAIT_MS;
  }
});

test("writers racing to recover a dead holder's lock never overlap", async () => {
  for (let round = 0; round < 4; round++) {
    const home = projectHome();
    const lock = join(home, "state", "lock");
    writeFileSync(join(home, "counter"), "0");
    writeFileSync(lock, JSON.stringify({ pid: 2 ** 22 + 17, at: Date.now() - 60 * 60_000, token: "dead" }));
    const done = Promise.all(Array.from({ length: 12 }, () => locker(home)));
    await new Promise((resolve) => setTimeout(resolve, 400));
    writeFileSync(join(home, "go"), "");
    await done;
    assert.equal(readFileSync(join(home, "counter"), "utf8"), "12");
    assert.equal(existsSync(join(home, "overlap")), false);
  }
});

test("native run identity cannot be replaced by an arbitrary or malformed id", () => {
  const home = projectHome();
  const threads = threadsFile(home, [thread("a")]);
  for (const id of ["invented", "run:thread:a:ordinal:nope", "run:thread:b:ordinal:nope", "run:thread:a:ordinal:01", "run:thread:a:ordinal:9007199254740993"]) {
    assert.equal(quietly(() => main(["ack", home, "a", "--run", id, "--ordinal", "1", "--threads", threads])), 2, id);
    assert.equal(existsSync(join(home, "state", "ledger.json")), false);
  }
});

test("ack rejects negative item counts and unsafe positions without writing state", () => {
  const home = projectHome();
  const threads = threadsFile(home, [thread("a")]);
  for (const args of [["--items", "-1"], ["--position", "9007199254740993"], ["--items", ""], ["--position", "1", "--position", "2"]]) {
    assert.equal(quietly(() => main(["ack", home, "a", ...args, "--threads", threads])), 2, args.join(" "));
    assert.equal(existsSync(join(home, "state", "ledger.json")), false);
  }
});

test("a stale question ack cannot undo acknowledgement of the current question", () => {
  const home = projectHome();
  const threads = threadsFile(home, [thread("a", { waitingForInput: true, updatedAt: "q2" })]);
  assert.equal(main(["ack", home, "a", "--question", "q2", "--threads", threads]), 0);
  assert.equal(main(["ack", home, "a", "--question", "q1", "--threads", threads]), 0);
  assert.equal(ledger(home).threads.a.waitingSeen, "q2");
});

test("an old lock held by a suspended process is not stolen", async () => {
  const home = projectHome();
  const threads = threadsFile(home, [thread("a")]);
  const lock = join(home, "state", "lock");
  const body = `
    const { withLock } = await import(${JSON.stringify(CHIEF)});
    withLock(process.argv[1], () => {
      process.stdout.write("locked");
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30000);
    });
  `;
  const child = spawn(process.execPath, ["--input-type=module", "-e", body, lock], { stdio: ["ignore", "pipe", "inherit"] });
  const exited = once(child, "exit");
  try {
    await Promise.race([once(child.stdout, "data"), exited.then(() => { throw new Error("holder exited before locking"); })]);
    const holder = JSON.parse(readFileSync(lock, "utf8"));
    writeFileSync(lock, JSON.stringify({ ...holder, at: Date.now() - 11 * 60_000 }));
    child.kill("SIGSTOP");
    const contender = spawnSync(process.execPath, [fileURLToPath(CHIEF), "ack", home, "a", "--threads", threads], {
      encoding: "utf8", timeout: 5000, env: { ...process.env, T3_CHIEF_LOCK_WAIT_MS: "200" },
    });
    assert.equal(contender.status, 2);
    assert.match(contender.stderr, /held by another/);
    assert.equal(JSON.parse(readFileSync(lock, "utf8")).token, holder.token);
  } finally {
    child.kill("SIGCONT");
    child.kill("SIGTERM");
    await exited;
  }
});

function locker(home) {
  const body = `
    import fs, { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
    import { syncBuiltinESMExports } from "node:module";
    import { join } from "node:path";
    const read = fs.readFileSync;
    fs.readFileSync = (path, ...rest) => {
      const text = read(path, ...rest);
      if (String(path).endsWith("lock")) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.random() * 60);
      return text;
    };
    syncBuiltinESMExports();
    const { withLock } = await import(${JSON.stringify(CHIEF)});
    const home = process.argv[1];
    while (!existsSync(join(home, "go")));
    withLock(join(home, "state", "lock"), () => {
      const inside = join(home, "inside");
      if (existsSync(inside)) writeFileSync(join(home, "overlap"), "");
      writeFileSync(inside, "");
      const count = Number(readFileSync(join(home, "counter"), "utf8"));
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15);
      writeFileSync(join(home, "counter"), String(count + 1));
      rmSync(inside, { force: true });
    });
  `;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", body, home], { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, T3_CHIEF_LOCK_WAIT_MS: "20000" } });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
  });
}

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
