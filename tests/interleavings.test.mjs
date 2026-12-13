import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { TERMINAL, main } from "../skills/t3-chief/scripts/chief.mjs";

const SEEDS = Number(process.env.CHIEF_SEEDS ?? 150);
const STEPS = 60;

test("a run that ended while the Chief was away stays visible after the user starts a newer one", () => {
  const { home, world, sync, ack } = setup();
  world.add("a");
  world.start("a");
  world.finish("a");
  ack("a", world.read("a"), 1);
  world.start("a");
  world.finish("a");
  world.start("a");
  world.finish("a");
  const [ended] = sync().ended;
  assert.deepEqual([ended.afterOrdinal, ended.latestOrdinal], [1, 3]);
  ack("a", world.read("a"), 2);
  ack("a", world.read("a"), 3);
  assert.equal(sync().ended.length, 0);
  assert.ok(home);
});

test("acking an older run again while a newer one runs keeps both later runs reported", () => {
  const { world, sync, ack } = setup();
  world.add("a");
  world.start("a");
  world.finish("a");
  ack("a", world.read("a"), 1);
  world.start("a");
  world.finish("a");
  world.start("a");
  ack("a", world.read("a"), 1);
  world.finish("a");
  const [ended] = sync().ended;
  assert.deepEqual([ended.afterOrdinal, ended.latestOrdinal], [1, 3]);
});

test("messages that arrive between reading a thread and acking it stay unread", () => {
  const { world, sync, ack } = setup();
  world.add("a");
  world.start("a");
  world.finish("a");
  const read = world.read("a");
  world.message("a");
  world.message("a");
  ack("a", read, 1);
  assert.deepEqual(sync().changed.map((t) => t.afterPosition), [read.lastPosition]);
});

test("a stale Chief acking an older run never moves the ledger backwards", () => {
  const { home, world, ack } = setup();
  world.add("a");
  world.start("a");
  world.finish("a");
  const old = world.read("a");
  world.start("a");
  world.finish("a");
  ack("a", old, 1);
  ack("a", world.read("a"), 2);
  ack("a", old, 1);
  const known = JSON.parse(readFileSync(join(home, "state", "ledger.json"), "utf8")).threads.a;
  assert.deepEqual([known.ordinal, known.position], [2, world.read("a").lastPosition]);
});

test("random interleavings of runs, questions, syncs, acks, bad acks, crashes, restarts and two Chiefs lose no ended run or question and duplicate only after a crash or overlap", () => {
  for (let seed = 1; seed <= SEEDS; seed++) {
    try {
      explore(seed);
    } catch (error) {
      error.message = `seed ${seed}: ${error.message}`;
      throw error;
    }
  }
});

function explore(seed) {
  const random = prng(seed);
  const { home, world, sync, ack } = setup();
  const processed = new Map();
  const told = new Set();
  const chiefs = seed % 2 === 0 ? [null] : [null, null];
  let crashes = 0;
  const pick = (list) => list[Math.floor(random() * list.length)];

  for (let step = 0; step < STEPS; step++) {
    const roll = random();
    if (roll < 0.1 && world.ids().length < 4) world.add(`t${world.ids().length}`);
    else if (roll < 0.45 && world.ids().length > 0) {
      const id = pick(world.ids());
      if (world.running(id) && random() < 0.25) world.toggleQuestion(id);
      else if (world.running(id)) world.finish(id, pick(["completed", "completed", "failed", "interrupted"]));
      else if (random() < 0.3) world.message(id);
      else world.start(id);
    } else if (roll < 0.5) world.restart();
    else if (roll < 0.55) {
      const i = Math.floor(random() * chiefs.length);
      if (chiefs[i]) crashes++;
      chiefs[i] = null;
    } else {
      const i = Math.floor(random() * chiefs.length);
      chiefs[i] ??= chiefTurn(world, processed, told, sync, ack, home, random);
      if (chiefs[i].next().done) chiefs[i] = null;
    }
  }

  crashes += chiefs.filter(Boolean).length;
  settle(world, processed, told, sync, ack, home, random);
  for (const id of world.ids()) {
    const question = world.question(id);
    if (question) assert.ok(told.has(`${id}:${question}`), `question ${question} on ${id} was never relayed`);
  }
  world.restart();
  settle(world, processed, told, sync, ack, home, random);
  for (const id of world.ids()) {
    for (const run of world.read(id).runs) {
      if (TERMINAL.has(run.status)) assert.ok(processed.has(`${id}:${run.ordinal}`), `run ${id}:${run.ordinal} (${run.status}) was never processed`);
    }
  }
  if (crashes === 0 && chiefs.length === 1) for (const [key, count] of processed) assert.equal(count, 1, `${key} processed ${count} times without a crash`);
}

function settle(world, processed, told, sync, ack, home, random) {
  for (let round = 0; round < 10; round++) {
    const turn = chiefTurn(world, processed, told, sync, ack, home, random);
    while (!turn.next().done);
    if (sync(true) === 1) break;
  }
  assert.equal(sync(true), 1, "sync never went quiet");
}

function* chiefTurn(world, processed, told, sync, ack, home, random) {
  const digest = sync();
  yield;
  for (const item of digest.needsYou.filter((i) => !i.told)) {
    told.add(`${item.threadId}:${item.question}`);
    ack(item.threadId, null, null, item.question);
    yield;
  }
  for (const item of [...digest.ended, ...digest.joined, ...digest.changed]) {
    const read = world.read(item.threadId);
    yield;
    const known = ledgerOf(home).threads[item.threadId];
    const after = known?.ordinal ?? 0;
    let through = after;
    if (random() < 0.2) badAck(home, ack, item.threadId, world.read(item.threadId));
    for (const run of read.runs.filter((r) => r.ordinal > after)) {
      if (!TERMINAL.has(run.status)) break;
      const key = `${item.threadId}:${run.ordinal}`;
      processed.set(key, (processed.get(key) ?? 0) + 1);
      through = run.ordinal;
      ack(item.threadId, read, through);
      yield;
    }
    ack(item.threadId, read, through);
    const acked = ledgerOf(home).threads[item.threadId];
    for (let ordinal = 1; ordinal <= (acked?.ordinal ?? 0); ordinal++) {
      assert.ok(processed.has(`${item.threadId}:${ordinal}`), `ledger acknowledged unprocessed run ${item.threadId}:${ordinal}`);
    }
    yield;
  }
}

function badAck(home, ack, id, read) {
  const before = JSON.stringify(ledgerOf(home));
  const after = ledgerOf(home).threads[id]?.ordinal ?? 0;
  const latest = read.runs.length;
  const other = read.runs[0]?.runId.replace(`:${id}:`, ":elsewhere:");
  const attempts = [
    ["--run", runIdOf(id, after + 2)],
    ["--run", runIdOf(id, latest + 1)],
    ["--ordinal", String(after + 1)],
    ["--run", "invented", "--ordinal", String(after + 1)],
    ["--run", `run:thread:${id}:ordinal:nope`, "--ordinal", String(after + 1)],
    ["--items", "-1"],
    ["--position", "9007199254740993"],
    ["--run", runIdOf(id, after + 1), "--ordinal", String(after + 2)],
  ];
  if (other) attempts.push(["--run", other]);
  for (const flags of attempts) {
    ack(id, null, flags, null, 2);
    assert.equal(JSON.stringify(ledgerOf(home)), before, `refused ack ${flags.join(" ")} changed the ledger`);
  }
}

function runIdOf(id, ordinal) {
  return `run:thread:${encodeURIComponent(id)}:ordinal:${ordinal}`;
}

function setup() {
  const home = mkdtempSync(join(tmpdir(), "chief-model-"));
  mkdirSync(join(home, "state"));
  writeFileSync(join(home, "project.json"), JSON.stringify({ groupId: "g1", chiefThreadId: "chief" }));
  const world = new World();
  const file = join(home, "threads.json");
  const publish = () => writeFileSync(file, JSON.stringify(world.list()));
  const sync = (quiet = false) => {
    publish();
    if (quiet) return main(["sync", home, "--threads", file, "--quiet"]);
    return JSON.parse(printed(() => main(["sync", home, "--threads", file])));
  };
  const ack = (id, read, through, question, expected = 0) => {
    publish();
    const args = ["ack", home, id, "--threads", file];
    if (read) args.push("--position", String(read.lastPosition), "--items", String(read.itemCount));
    const run = read?.runs.find((r) => r.ordinal === through);
    if (run) args.push("--run", run.runId);
    if (question) args.push("--question", question);
    if (Array.isArray(through)) args.push(...through);
    const { error } = console;
    if (expected) console.error = () => {};
    try {
      assert.equal(main(args), expected, args.join(" "));
    } finally {
      console.error = error;
    }
  };
  return { home, world, sync, ack };
}

class World {
  #threads = {};

  ids() {
    return Object.keys(this.#threads);
  }

  #questions = 0;

  add(id) {
    this.#threads[id] = { runs: [], items: 0, question: null };
  }

  toggleQuestion(id) {
    const thread = this.#threads[id];
    thread.question = thread.question ? null : `q${++this.#questions}`;
    thread.items++;
  }

  question(id) {
    return this.#threads[id].question;
  }

  running(id) {
    return this.#threads[id].runs.at(-1)?.status === "running";
  }

  start(id) {
    const thread = this.#threads[id];
    thread.runs.push({ ordinal: thread.runs.length + 1, runId: runIdOf(id, thread.runs.length + 1), status: "running" });
    thread.items++;
  }

  finish(id, status = "completed") {
    this.#threads[id].runs.at(-1).status = status;
    this.#threads[id].question = null;
    this.#threads[id].items++;
  }

  message(id) {
    this.#threads[id].items++;
  }

  restart() {
    for (const thread of Object.values(this.#threads)) {
      const last = thread.runs.at(-1);
      if (last?.status === "running") last.status = "cancelled";
      thread.question = null;
    }
  }

  read(id) {
    const thread = this.#threads[id];
    return { runs: thread.runs.map((run) => ({ ...run })), itemCount: thread.items, lastPosition: thread.items - 1 };
  }

  list() {
    return Object.entries(this.#threads).map(([threadId, thread]) => ({
      threadId,
      title: threadId,
      status: thread.runs.at(-1)?.status ?? "idle",
      latestRunId: thread.runs.at(-1)?.runId ?? null,
      runCount: thread.runs.length,
      itemCount: thread.items,
      waitingForInput: Boolean(thread.question),
      updatedAt: thread.question ?? `items-${thread.items}`,
      group: { id: "g1", name: "model" },
    }));
  }
}

function ledgerOf(home) {
  try {
    return JSON.parse(readFileSync(join(home, "state", "ledger.json"), "utf8"));
  } catch {
    return { threads: {} };
  }
}

function prng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
  return lines.join("\n");
}
