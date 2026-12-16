import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { diff, lintMemory, main, members } from "../skills/t3-chief/scripts/chief.mjs";

const FIXTURE = new URL("./fixtures/threads.json", import.meta.url).pathname;
const PROJECT = { groupId: "g1", chiefThreadId: "chief" };
const NOW = Date.parse("2026-12-13T12:00:00Z");

test("a fresh ledger reports every group thread as joined, except the Chief", () => {
  const digest = diff(PROJECT, emptyLedger(), groupOnly(), NOW);
  assert.deepEqual(digest.joined.map((t) => t.threadId), ["a", "b", "c"]);
  assert.deepEqual(digest.needsYou.map((t) => t.threadId), ["c"]);
});

test("a run the ledger has not seen is reported once as ended", () => {
  const ledger = emptyLedger({ a: { runId: "r1", itemCount: 8, position: 7 }, b: { runId: "r5", itemCount: 9 } });
  const digest = diff(PROJECT, ledger, groupOnly(), NOW);
  assert.deepEqual(digest.ended.map((t) => [t.threadId, t.runId, t.afterPosition]), [["a", "r2", 7]]);
  assert.equal(digest.changed.length, 0);
});

test("new items without a new run are reported as changed", () => {
  const ledger = emptyLedger({ a: { runId: "r2", itemCount: 12 }, b: { runId: "r5", itemCount: 6, position: 5 } });
  const digest = diff(PROJECT, ledger, groupOnly(), NOW);
  assert.deepEqual(digest.changed.map((t) => [t.threadId, t.afterPosition]), [["b", 5]]);
});

test("known threads that vanish from the group are reported as left", () => {
  const ledger = emptyLedger({ gone: { title: "Old", runId: "r1", itemCount: 1 } });
  assert.deepEqual(diff(PROJECT, ledger, groupOnly(), NOW).left, [{ threadId: "gone", title: "Old" }]);
});

test("pending launches match by work id, and go stale after ten minutes", () => {
  const ledger = emptyLedger({}, {
    "w-1": { title: "German extraction research", createdAt: "2026-12-13T11:59:00Z" },
    "w-2": { title: "Lost launch", createdAt: "2026-12-13T11:00:00Z" },
    "w-3": { title: "Just sent", createdAt: "2026-12-13T11:58:00Z" },
  });
  const digest = diff(PROJECT, ledger, groupOnly(), NOW);
  assert.deepEqual(digest.launched.map((p) => [p.workId, p.threadId]), [["w-1", "a"]]);
  assert.deepEqual(digest.stalePending.map((p) => p.workId), ["w-2"]);
});

test("sync, ack and a second sync go quiet once everything is handled", () => {
  const home = projectHome();
  assert.equal(quietly(() => main(["sync", home, "--threads", FIXTURE, "--quiet"])), 0);
  main(["ack", home, "--baseline", "--threads", FIXTURE]);
  const ledger = JSON.parse(readFileSync(join(home, "state", "ledger.json"), "utf8"));
  assert.deepEqual(Object.keys(ledger.threads).sort(), ["a", "b", "c"]);
  const fixture = JSON.parse(readFileSync(FIXTURE, "utf8")).map((t) => ({ ...t, waitingForInput: false }));
  const calm = join(home, "calm.json");
  writeFileSync(calm, JSON.stringify(fixture));
  assert.equal(main(["sync", home, "--threads", calm, "--quiet"]), 1);
});

test("ack records the read position for one thread", () => {
  const home = projectHome();
  main(["ack", home, "a", "--run", "r1", "--ordinal", "1", "--threads", FIXTURE]);
  main(["ack", home, "a", "--run", "r2", "--ordinal", "2", "--position", "11", "--items", "12", "--threads", FIXTURE]);
  const ledger = JSON.parse(readFileSync(join(home, "state", "ledger.json"), "utf8"));
  assert.deepEqual(ledger.threads.a, { title: "[w-1] German extraction research", ref: 1, workId: null, runId: "r2", ordinal: 2, position: 11, itemCount: 12 });
});

test("each tracked thread gets a short ref that the digest carries and that is never reused", () => {
  const home = projectHome();
  main(["ack", home, "--baseline", "--threads", FIXTURE]);
  const ledger = () => JSON.parse(readFileSync(join(home, "state", "ledger.json"), "utf8"));
  assert.deepEqual(Object.values(ledger().threads).map((t) => t.ref), [1, 2, 3]);
  const [question] = diff(PROJECT, ledger(), groupOnly(), NOW).needsYou;
  assert.deepEqual([question.threadId, question.ref], ["c", 3]);
  main(["ack", home, "a", "--threads", emptyThreads(home)]);
  assert.equal(ledger().threads.a, undefined);
  main(["ack", home, "a", "--threads", FIXTURE]);
  assert.equal(ledger().threads.a.ref, 4);
  assert.equal(ledger().threads.c.ref, 3);
});

test("memory lint checks sources, user-only kinds and the index", () => {
  const dir = mkdtempSync(join(tmpdir(), "memory-"));
  writeFileSync(join(dir, "index.md"), "# Index\n\n- [Design](design.md): visual design\n- [Gone](gone.md): missing\n");
  writeFileSync(join(dir, "design.md"), [
    "- 2026-12-13 decision: Keep the colours. (source: t3://b #4, user)",
    "- 2026-12-14 decision: Use teal. (source: t3://b report)",
    "- 2026-12-14 finding: Contrast fails on teal.",
    "- 2026-12-15 vibe: Nice.  (source: t3://b #9, user)",
    "- 2026-12-16 decision: Ship it. (source: [chat](t3://c (#2)), user)",
  ].join("\n"));
  writeFileSync(join(dir, "orphan.md"), "nothing\n");
  assert.deepEqual(lintMemory(dir), [
    "index.md: broken link gone.md",
    "design.md:2: a decision must cite the user's own message: (source: <thread> #<position>, user)",
    "design.md:3: no (source: ...) at the end",
    "design.md:4: unknown kind \"vibe\"",
    "orphan.md: not listed in index.md",
  ]);
});

test("init creates a project home, registers its group and refuses a second owner", () => {
  const root = mkdtempSync(join(tmpdir(), "chief-root-"));
  process.env.T3_CHIEF_HOME = root;
  try {
    quietly(() => main(["init", "demo", "--group", "g1", "--chief", "t1", "--t3-project", "/repo"]));
    const config = JSON.parse(readFileSync(join(root, "projects", "demo", "project.json"), "utf8"));
    assert.deepEqual(config, { slug: "demo", groupId: "g1", chiefThreadId: "t1", t3Projects: ["/repo"] });
    assert.deepEqual(JSON.parse(readFileSync(join(root, "index.json"), "utf8")), { groups: { g1: "demo" } });
    assert.match(readFileSync(join(root, "projects", "demo", "retros", "friction.md"), "utf8"), /^# Friction log/);
    assert.equal(quietly(() => main(["init", "other", "--group", "g1"])), 2);
    assert.equal(quietly(() => main(["home", "g1"])), 0);
  } finally {
    delete process.env.T3_CHIEF_HOME;
  }
});

function groupOnly() {
  return JSON.parse(readFileSync(FIXTURE, "utf8")).filter((t) => t.group?.id === "g1" && t.threadId !== "chief");
}

function emptyLedger(threads = {}, pending = {}) {
  return { version: 1, threads, pending };
}

function projectHome() {
  const home = mkdtempSync(join(tmpdir(), "chief-home-"));
  mkdirSync(join(home, "state"));
  writeFileSync(join(home, "project.json"), JSON.stringify(PROJECT));
  return home;
}

function quietly(run) {
  const { log, error } = console;
  console.log = console.error = () => {};
  try {
    return run();
  } finally {
    console.log = log;
    console.error = error;
  }
}

test("without group fields, membership falls back to the ledger and this project's pending work ids", () => {
  const all = [
    { threadId: "chief", title: "Project chat", status: "idle" },
    { threadId: "a", title: "[w-1] Research", status: "completed", latestRunId: "r1" },
    { threadId: "m", title: "Started by hand", status: "completed", latestRunId: "r2" },
    { threadId: "z", title: "Unrelated", status: "completed", latestRunId: "r3" },
  ];
  const ledger = emptyLedger({ m: { runId: "r1", itemCount: 0 } }, { "w-1": { title: "Research", createdAt: "2026-12-13T11:59:00Z" } });
  assert.deepEqual(members(PROJECT, ledger, all).map((t) => t.threadId), ["a", "m"]);
  assert.deepEqual(members(PROJECT, emptyLedger({ m: { runId: "r1" } }), all).map((t) => t.threadId), ["m"]);
});

test("ack registers a hand-started thread even when groups are off, and its runs stay unprocessed until acked", () => {
  const home = projectHome();
  const file = join(home, "nogroups.json");
  writeFileSync(file, JSON.stringify([{ threadId: "m", title: "Started by hand", status: "completed", latestRunId: "r2", itemCount: 4 }]));
  main(["ack", home, "m", "--threads", file]);
  assert.equal(JSON.parse(readFileSync(join(home, "state", "ledger.json"), "utf8")).threads.m.runId, null);
  assert.equal(main(["sync", home, "--threads", file, "--quiet"]), 0);
  main(["ack", home, "m", "--run", "r1", "--ordinal", "1", "--threads", file]);
  assert.equal(main(["sync", home, "--threads", file, "--quiet"]), 0);
  main(["ack", home, "m", "--run", "r2", "--ordinal", "2", "--items", "4", "--threads", file]);
  assert.equal(main(["sync", home, "--threads", file, "--quiet"]), 1);
});

function emptyThreads(home) {
  const path = join(home, "none.json");
  writeFileSync(path, "[]");
  return path;
}
