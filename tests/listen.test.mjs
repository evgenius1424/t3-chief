import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { main } from "../skills/t3-chief/scripts/chief.mjs";
import { mayBeNews } from "../skills/t3-chief/scripts/events.mjs";
import { fakeStream } from "./fixtures/fake-stream.mjs";

const FAKE = fileURLToPath(new URL("./fixtures/fake-t3.mjs", import.meta.url));
const GROUP = { id: "g1", name: "p" };
const CHIEF = { threadId: "chief", title: "Chief", status: "idle", group: GROUP };
const run = (n) => `run:thread:a:ordinal:${n}`;
const worker = (n, status = "completed") => ({ threadId: "a", title: "A", status, latestRunId: run(n), itemCount: n, group: GROUP });
const event = (thread) => ({ kind: "thread.updated", thread: { id: "a", title: "A", activeRunId: null, group: GROUP, ...thread } });

test("listen passes as soon as an event says a thread ended a run", async () => {
  const { home, set, stream } = await scene([CHIEF, worker(1)]);
  const started = Date.now();
  const listening = main(["listen", home, "--for", "20"]);
  await until(() => ears(home));
  set([CHIEF, worker(2)]);
  stream.emit(event());
  assert.equal(await listening, 0);
  assert.ok(Date.now() - started < 10_000);
  assert.equal(ears(home).mode, "events");
  stream.close();
});

test("listen ends quietly when nothing happens, without asking T3 again", async () => {
  const { home, calls, stream } = await scene([CHIEF, worker(1)]);
  assert.equal(await main(["listen", home, "--for", "1"]), 1);
  assert.equal(calls().filter((call) => call.startsWith("thread list")).length, 1);
  stream.close();
});

test("listen holds the news back while the Chief is busy, and passes once it is free", async () => {
  const { home, set, stream } = await scene([{ ...CHIEF, status: "running" }, worker(2)]);
  let done = false;
  const listening = main(["listen", home, "--for", "20"]).finally(() => (done = true));
  await until(() => ears(home));
  await new Promise((resolve) => setTimeout(resolve, 600));
  assert.equal(done, false);
  set([CHIEF, worker(2)]);
  stream.emit({ kind: "thread.updated", thread: { id: "chief", title: "Chief", activeRunId: null, group: GROUP } });
  assert.equal(await listening, 0);
  stream.close();
});

test("without the event stream listen still checks once and says why", async () => {
  const { home, set, stream } = await scene([CHIEF, worker(1)], { status: 401 });
  assert.equal(await main(["listen", home, "--for", "20"]), 1);
  assert.equal(ears(home).mode, "poll");
  assert.match(ears(home).reason, /refused/);
  set([CHIEF, worker(2)]);
  assert.equal(await main(["listen", home, "--for", "20"]), 0);
  stream.close();
});

test("a stream that drops midway ends the window after a last check", async () => {
  const { home, set, stream } = await scene([CHIEF, worker(1)]);
  const listening = main(["listen", home, "--for", "20"]);
  await until(() => ears(home));
  set([CHIEF, worker(2)]);
  stream.drop();
  assert.equal(await listening, 0);
  stream.close();
});

test("a listener that cannot read threads reports broken ears", async () => {
  const { home, stream } = await scene([CHIEF, worker(1)]);
  process.env.T3_BIN = "/nonexistent/t3";
  try {
    assert.equal(await main(["listen", home, "--for", "5"]), 2);
  } finally {
    process.env.T3_BIN = FAKE;
  }
  assert.equal(ears(home).mode, "broken");
  stream.close();
});

test("a reminder that falls due inside the window passes the gate", async () => {
  const { home, stream } = await scene([CHIEF, worker(1)]);
  await main(["remind", home, "add", new Date(Date.now() + 1500).toISOString(), "ask", "about", "the", "release"]);
  assert.equal(await main(["listen", home, "--for", "20"]), 0);
  stream.close();
});

test("the listener asks for a read-only session once and keeps it private", async () => {
  const { home, calls, stream } = await scene([CHIEF, worker(1)]);
  await main(["listen", home, "--for", "0"]);
  await main(["listen", home, "--for", "0"]);
  const issued = calls().filter((call) => call.startsWith("auth session issue"));
  assert.equal(issued.length, 1);
  assert.match(issued[0], /--scope orchestration:read /);
  assert.equal(statSync(join(home, "state", "listener.json")).mode & 0o777, 0o600);
  assert.deepEqual(stream.seen.tokens, ["Bearer read-only", "Bearer read-only"]);
  stream.close();
});

test("only a member thread that stopped or asks something may be news", () => {
  const project = { groupId: "g1", chiefThreadId: "chief" };
  const ledger = { threads: { known: {} }, pending: { "w-abc123": {} } };
  const may = (thread) => mayBeNews(event(thread), project, ledger);
  assert.equal(may({}), true);
  assert.equal(may({ activeRunId: "r2" }), false);
  assert.equal(may({ activeRunId: "r2", pendingRuntimeRequest: {} }), true);
  assert.equal(may({ group: { id: "g2" } }), false);
  assert.equal(may({ id: "known", group: null }), true);
  assert.equal(may({ title: "[w-abc123] A", group: null }), true);
  assert.equal(may({ lineage: { relationshipToParent: "subagent" } }), false);
  assert.equal(mayBeNews({ kind: "thread.removed", threadId: "known" }, project, ledger), true);
  assert.equal(mayBeNews({ kind: "thread.removed", threadId: "other" }, project, ledger), false);
});

async function scene(threads, options) {
  const dir = mkdtempSync(join(tmpdir(), "listen-"));
  const home = join(dir, "home");
  const set = (next) => writeFileSync(join(dir, "threads.json"), JSON.stringify(next));
  set(threads);
  writeFileSync(join(dir, "calls.log"), "");
  mkdirSync(join(home, "state"), { recursive: true });
  writeFileSync(join(home, "project.json"), JSON.stringify({ groupId: "g1", chiefThreadId: "chief", t3Projects: ["/repo"] }));
  writeFileSync(join(home, "state", "ledger.json"), JSON.stringify({ version: 1, pending: {}, threads: { a: { title: "A", runId: run(1), ordinal: 1, itemCount: 1 } } }));
  Object.assign(process.env, { T3_BIN: FAKE, FAKE_T3_DIR: dir, T3CODE_HOME: dir });
  const stream = await fakeStream(dir, options);
  return { home, set, stream, calls: () => readFileSync(join(dir, "calls.log"), "utf8").trim().split("\n") };
}

function ears(home) {
  try {
    return JSON.parse(readFileSync(join(home, "state", "ears.json"), "utf8"));
  } catch {
    return null;
  }
}

async function until(condition) {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise((resolve) => setTimeout(resolve, 25));
  assert.ok(condition());
}
