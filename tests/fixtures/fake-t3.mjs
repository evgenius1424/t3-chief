#!/usr/bin/env node
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.env.FAKE_T3_DIR;
const args = process.argv.slice(2);
appendFileSync(join(dir, "calls.log"), `${args.join(" ")}\n`);
const threads = JSON.parse(readFileSync(join(dir, "threads.json"), "utf8"));
if (args[0] === "thread" && args[1] === "list") {
  console.log(JSON.stringify(threads.map(({ runCount, ...listItem }) => listItem)));
} else if (args[0] === "thread" && args[1] === "show") {
  const thread = threads.find((t) => t.threadId === args[2]);
  if (!thread) process.exit(1);
  console.log(JSON.stringify({ thread, messages: [], error: null }));
} else {
  process.exit(2);
}
