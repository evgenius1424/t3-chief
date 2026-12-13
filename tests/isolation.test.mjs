import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { diff, main, members } from "../skills/t3-chief/scripts/chief.mjs";

const NOW = Date.parse("2026-12-13T12:00:00Z");

test("with groups off, another project's work-id threads in the same repository are not members", () => {
  const all = [
    { threadId: "mine", title: "[w-ru] Russian support", status: "completed", latestRunId: "r1" },
    { threadId: "theirs", title: "[w-ru] Russian support", status: "completed", latestRunId: "r1" },
    { threadId: "loose", title: "[w-x1] Someone else's work", status: "completed", latestRunId: "r1" },
  ];
  const a = ledger({ mine: { runId: "r1", workId: "w-ru" } });
  assert.deepEqual(ids(members(project("ga"), a, all)), ["mine"]);
  assert.deepEqual(ids(members(project("gb"), ledger(), all)), []);
});

test("with groups off, only this project's own pending work ids pull a new thread in", () => {
  const all = [
    { threadId: "a1", title: "[w-k3f9x2] Ours", status: "running", latestRunId: "r1" },
    { threadId: "b1", title: "[w-p0q8z1] Theirs", status: "running", latestRunId: "r1" },
  ];
  const mine = ledger({}, { "w-k3f9x2": { title: "Ours", createdAt: "2026-12-13T11:59:00Z" } });
  assert.deepEqual(ids(members(project("ga"), mine, all)), ["a1"]);
  const digest = diff(project("ga"), mine, members(project("ga"), mine, all), NOW, all);
  assert.deepEqual(digest.joined.map((t) => t.threadId), ["a1"]);
});

test("with groups on, membership is the group id even when titles and names collide", () => {
  const all = [
    { threadId: "a1", title: "[w-ru] Russian support", group: { id: "ga", name: "Language" }, status: "completed", latestRunId: "r1" },
    { threadId: "b1", title: "[w-ru] Russian support", group: { id: "gb", name: "Language" }, status: "completed", latestRunId: "r1" },
  ];
  assert.deepEqual(ids(members(project("ga"), ledger(), all)), ["a1"]);
  assert.deepEqual(ids(members(project("gb"), ledger(), all)), ["b1"]);
});

test("pending add mints a fresh work id that no other project can predict", () => {
  const home = projectHome();
  const first = printed(() => main(["pending", home, "add", "Russian support"]));
  const second = printed(() => main(["pending", home, "add", "Russian support"]));
  assert.match(first, /^w-[a-z0-9]{6}$/);
  assert.notEqual(first, second);
  const pending = JSON.parse(readFileSync(join(home, "state", "ledger.json"), "utf8")).pending;
  assert.deepEqual(Object.keys(pending).sort(), [first, second].sort());
});

test("pending drop removes a launch the user chose to abandon", () => {
  const home = projectHome();
  const id = printed(() => main(["pending", home, "add", "Lost"]));
  main(["pending", home, "drop", id]);
  assert.deepEqual(JSON.parse(readFileSync(join(home, "state", "ledger.json"), "utf8")).pending, {});
});

function project(groupId) {
  return { groupId, chiefThreadId: "chief", t3Projects: [] };
}

function ledger(threads = {}, pending = {}) {
  return { version: 1, threads, pending };
}

function ids(threads) {
  return threads.map((t) => t.threadId);
}

function projectHome() {
  const home = mkdtempSync(join(tmpdir(), "chief-home-"));
  mkdirSync(join(home, "state"));
  writeFileSync(join(home, "project.json"), JSON.stringify(project("ga")));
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

test("threads registered while groups were off stay tracked after groups are turned on", () => {
  const all = [
    { threadId: "old", title: "[w-k3f9x2] Ours", status: "completed", latestRunId: "r1" },
    { threadId: "new", title: "Grouped", group: { id: "ga", name: "Language" }, status: "completed", latestRunId: "r1" },
    { threadId: "moved", title: "Ours, moved by the user", group: { id: "gx", name: "Other" }, status: "completed", latestRunId: "r1" },
  ];
  const mine = ledger({ old: { runId: "r1", ordinal: 1 }, moved: { runId: "r1", ordinal: 1 } });
  assert.deepEqual(ids(members(project("ga"), mine, all)), ["old", "new"]);
});

test("another group's thread that carries one of our pending work ids is neither launched nor adopted", () => {
  const home = projectHome();
  const id = printed(() => main(["pending", home, "add", "Ours"]));
  const file = join(home, "threads.json");
  writeFileSync(file, JSON.stringify([
    { threadId: "theirs", title: `[${id}] Copied`, group: { id: "gb", name: "Other" }, status: "completed", latestRunId: "r1", itemCount: 1 },
    { threadId: "mine", title: "Grouped", group: { id: "ga", name: "Ours" }, status: "completed", latestRunId: "r1", itemCount: 1 },
  ]));
  const digest = JSON.parse(printed(() => main(["sync", home, "--threads", file])));
  assert.deepEqual(digest.launched, []);
  main(["ack", home, "theirs", "--threads", file]);
  assert.ok(id in JSON.parse(readFileSync(join(home, "state", "ledger.json"), "utf8")).pending);
});
