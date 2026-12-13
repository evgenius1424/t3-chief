#!/usr/bin/env node
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.env.FAKE_T3_DIR;
const args = process.argv.slice(2);
appendFileSync(join(dir, "calls.log"), `${args.join(" ")}\n`);
if (existsSync(join(dir, "hang"))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30_000);
const threads = JSON.parse(readFileSync(join(dir, "threads.json"), "utf8"));
const shown = existsSync(join(dir, "show.json")) ? JSON.parse(readFileSync(join(dir, "show.json"), "utf8")) : threads;
if (args[0] === "thread" && args[1] === "list") {
  console.log(JSON.stringify(threads.map(({ runCount, ...listItem }) => listItem)));
} else if (args[0] === "thread" && args[1] === "show") {
  const thread = shown.find((t) => t.threadId === args[2]);
  if (!thread) process.exit(1);
  console.log(JSON.stringify({ thread, messages: [], error: null }));
} else {
  process.exit(2);
}
