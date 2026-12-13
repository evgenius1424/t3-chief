#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

export const TERMINAL = new Set(["completed", "failed", "cancelled", "interrupted", "rolled_back"]);
export const WORK_ID = /\[w-[\w-]+\]/;
export const STALE_PENDING_MS = 10 * 60 * 1000;
export const ENTRY_KINDS = ["preference", "instruction", "decision", "finding", "experiment", "code-fact", "hypothesis", "reference"];
export const USER_ONLY_KINDS = ["preference", "instruction", "decision"];

const USAGE = `usage:
  chief.mjs init <slug> [--group <id>] [--chief <thread id>] [--t3-project <path or id>]...
  chief.mjs home <group id>
  chief.mjs sync <home> [--threads <file>] [--quiet]
  chief.mjs ack <home> (<thread id> [--run <run id>] [--position <n>] | --all) [--threads <file>]
  chief.mjs pending <home> add <work id> <title>
  chief.mjs lint <home>`;

const COMMANDS = { init, home, sync, ack, pending, lint };

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  process.exitCode = main(process.argv.slice(2));
}

export function main(argv) {
  const [name, ...rest] = argv;
  const command = COMMANDS[name];
  if (!command) {
    console.error(USAGE);
    return 2;
  }
  try {
    return command(parseArgs(rest)) ?? 0;
  } catch (error) {
    console.error(`chief.mjs ${name}: ${error.message}`);
    return 2;
  }
}

export function init({ positional: [slug], flags }) {
  if (!slug || !/^[a-z0-9][a-z0-9-]*$/.test(slug)) throw new Error("slug must be lowercase letters, digits and dashes");
  const root = chiefRoot();
  const dir = join(root, "projects", slug);
  mkdirSync(join(dir, "memory"), { recursive: true });
  mkdirSync(join(dir, "state"), { recursive: true });

  const configPath = join(dir, "project.json");
  const config = existsSync(configPath) ? readJson(configPath) : { slug, groupId: null, chiefThreadId: null, t3Projects: [] };
  if (flags.group) config.groupId = one(flags.group);
  if (flags.chief) config.chiefThreadId = one(flags.chief);
  for (const project of flags["t3-project"] ?? []) {
    if (!config.t3Projects.includes(project)) config.t3Projects.push(project);
  }
  writeJson(configPath, config);

  writeIfMissing(join(dir, ".gitignore"), "state/\n");
  writeIfMissing(join(dir, "PROJECT.md"), projectTemplate(slug));
  writeIfMissing(join(dir, "memory", "index.md"), "# Memory index\n");

  if (config.groupId) {
    const indexPath = join(root, "index.json");
    const index = existsSync(indexPath) ? readJson(indexPath) : { groups: {} };
    const owner = index.groups[config.groupId];
    if (owner && owner !== slug) throw new Error(`group ${config.groupId} already belongs to project ${owner}`);
    index.groups[config.groupId] = slug;
    writeJson(indexPath, index);
  }

  commit(dir, `Update project ${slug}`);
  console.log(dir);
}

export function home({ positional: [groupId] }) {
  if (!groupId) throw new Error("missing group id");
  const indexPath = join(chiefRoot(), "index.json");
  const slug = existsSync(indexPath) ? readJson(indexPath).groups[groupId] : undefined;
  if (!slug) {
    console.error(`no T3 Chief project for group ${groupId}`);
    return 1;
  }
  console.log(join(chiefRoot(), "projects", slug));
}

export function sync({ positional: [dir], flags }) {
  const project = loadProject(dir);
  const ledger = loadLedger(dir);
  const all = loadThreads(project, flags);
  const digest = { ...diff(project, ledger, members(project, ledger, all), Date.now()), groupsVisible: groupsVisible(all) };
  for (const { workId } of digest.launched) delete ledger.pending[workId];
  if (digest.launched.length > 0) saveLedger(dir, ledger);
  if (!flags.quiet) console.log(JSON.stringify(digest, null, 2));
  return isEmpty(digest) ? 1 : 0;
}

export function ack({ positional: [dir, threadId], flags }) {
  const project = loadProject(dir);
  const ledger = loadLedger(dir);
  const all = loadThreads(project, flags);
  const threads = members(project, ledger, all);
  const targets = flags.all ? threads : all.filter((thread) => thread.threadId === threadId);

  if (!flags.all && targets.length === 0) {
    if (!threadId) throw new Error("missing thread id or --all");
    delete ledger.threads[threadId];
  }
  for (const thread of targets) {
    const known = ledger.threads[thread.threadId] ?? {};
    ledger.threads[thread.threadId] = {
      title: thread.title,
      runId: one(flags.run) ?? thread.latestRunId ?? null,
      status: thread.status,
      itemCount: thread.itemCount ?? 0,
      position: flags.position ? Number(one(flags.position)) : known.position ?? null,
    };
  }
  if (flags.all) {
    const live = new Set(threads.map((thread) => thread.threadId));
    for (const id of Object.keys(ledger.threads)) if (!live.has(id)) delete ledger.threads[id];
  }
  saveLedger(dir, ledger);
}

export function pending({ positional: [dir, action, workId, ...title] }) {
  if (action !== "add" || !workId || title.length === 0) throw new Error("usage: pending <home> add <work id> <title>");
  loadProject(dir);
  const ledger = loadLedger(dir);
  ledger.pending[workId] = { title: title.join(" "), createdAt: new Date().toISOString() };
  saveLedger(dir, ledger);
}

export function lint({ positional: [dir] }) {
  loadProject(dir);
  const problems = lintMemory(join(dir, "memory"));
  for (const problem of problems) console.error(problem);
  if (problems.length === 0) console.log("Memory is consistent.");
  return problems.length === 0 ? 0 : 1;
}

export function diff(project, ledger, threads, now) {
  const digest = { chiefThreadId: project.chiefThreadId, ended: [], needsYou: [], changed: [], joined: [], left: [], launched: [], stalePending: [] };
  const live = new Set();

  for (const thread of threads) {
    live.add(thread.threadId);
    const summary = summarize(thread);
    const known = ledger.threads[thread.threadId];
    if (thread.waitingForInput) digest.needsYou.push(summary);
    if (!known) {
      digest.joined.push(summary);
      continue;
    }
    const ended = TERMINAL.has(thread.status) && thread.latestRunId && thread.latestRunId !== known.runId;
    if (ended) digest.ended.push({ ...summary, afterPosition: known.position });
    else if (isQuiet(thread) && (thread.itemCount ?? 0) > (known.itemCount ?? 0)) digest.changed.push({ ...summary, afterPosition: known.position });
  }

  for (const [threadId, known] of Object.entries(ledger.threads)) {
    if (!live.has(threadId)) digest.left.push({ threadId, title: known.title });
  }

  for (const [workId, entry] of Object.entries(ledger.pending)) {
    const match = threads.find((thread) => thread.title.includes(`[${workId}]`));
    if (match) digest.launched.push({ workId, threadId: match.threadId, link: match.link });
    else if (now - Date.parse(entry.createdAt) > STALE_PENDING_MS) digest.stalePending.push({ workId, ...entry });
  }
  return digest;
}

export function members(project, ledger, all) {
  const others = all.filter((thread) => thread.threadId !== project.chiefThreadId);
  if (groupsVisible(all)) return others.filter((thread) => thread.group?.id === project.groupId);
  return others.filter((thread) => thread.threadId in ledger.threads || WORK_ID.test(thread.title));
}

export function lintMemory(memoryDir) {
  const indexPath = join(memoryDir, "index.md");
  if (!existsSync(indexPath)) return [`${indexPath}: missing`];
  const problems = [];
  const index = readFileSync(indexPath, "utf8");
  const linked = new Set(markdownLinks(index).map((link) => basename(link)));
  for (const link of markdownLinks(index)) {
    if (!existsSync(join(memoryDir, link))) problems.push(`index.md: broken link ${link}`);
  }
  for (const page of readdirSync(memoryDir).filter((name) => name.endsWith(".md") && name !== "index.md")) {
    if (!linked.has(page)) problems.push(`${page}: not listed in index.md`);
    problems.push(...lintEntries(page, readFileSync(join(memoryDir, page), "utf8")));
  }
  return problems;
}

function lintEntries(page, text) {
  const problems = [];
  text.split("\n").forEach((line, i) => {
    const entry = line.match(/^- (\d{4}-\d{2}-\d{2}) ([a-z-]+):/);
    if (!entry) return;
    const where = `${page}:${i + 1}`;
    const kind = entry[2];
    const source = line.match(/\(source: ([^)]+)\)\s*$/);
    if (!ENTRY_KINDS.includes(kind)) problems.push(`${where}: unknown kind "${kind}"`);
    if (Number.isNaN(Date.parse(entry[1]))) problems.push(`${where}: invalid date ${entry[1]}`);
    if (!source) problems.push(`${where}: no (source: ...) at the end`);
    else if (USER_ONLY_KINDS.includes(kind) && !/\buser\b/.test(source[1])) problems.push(`${where}: a ${kind} must cite the user's own words`);
  });
  return problems;
}


function groupsVisible(all) {
  return all.length === 0 || all.some((thread) => "group" in thread);
}

function loadThreads(project, flags) {
  return flags.threads ? readJson(one(flags.threads)) : project.t3Projects.flatMap(listThreads);
}

function listThreads(t3Project) {
  const out = execFileSync(process.env.T3_BIN ?? "t3", ["thread", "list", "--project", t3Project, "--json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(out);
}

function summarize(thread) {
  return {
    threadId: thread.threadId,
    title: thread.title,
    link: thread.link,
    status: thread.status,
    runId: thread.latestRunId ?? null,
    updatedAt: thread.updatedAt,
  };
}

function isQuiet(thread) {
  return thread.status === "idle" || TERMINAL.has(thread.status);
}

function isEmpty(digest) {
  return ["ended", "needsYou", "changed", "joined", "left", "launched", "stalePending"].every((key) => digest[key].length === 0);
}

function loadProject(dir) {
  if (!dir) throw new Error("missing project home");
  const path = join(dir, "project.json");
  if (!existsSync(path)) throw new Error(`${path} not found`);
  const project = readJson(path);
  if (!project.groupId) throw new Error(`${path} has no groupId`);
  return { t3Projects: [], ...project };
}

function loadLedger(dir) {
  const path = join(dir, "state", "ledger.json");
  return existsSync(path) ? { threads: {}, pending: {}, ...readJson(path) } : { version: 1, threads: {}, pending: {} };
}

function saveLedger(dir, ledger) {
  mkdirSync(join(dir, "state"), { recursive: true });
  writeJson(join(dir, "state", "ledger.json"), { version: 1, ...ledger });
}

function commit(dir, message) {
  try {
    if (!existsSync(join(dir, ".git"))) git(dir, "init", "-q");
    git(dir, "add", "-A");
    if (git(dir, "status", "--porcelain").trim() === "") return;
    git(dir, "commit", "-q", "-m", message);
  } catch (error) {
    console.error(`git: ${error.message.split("\n")[0]}`);
  }
}

function git(dir, ...args) {
  return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function chiefRoot() {
  return process.env.T3_CHIEF_HOME ?? join(homedir(), ".t3-chief");
}

function projectTemplate(slug) {
  return `# ${slug}\n\n## Purpose\n\n## Repositories\n\n## Policies\n\nStanding authorization: the Chief and this project's threads may start new top-level threads in this group for work the user asked for.\n\nAuto-settle finished threads: yes\n`;
}

function markdownLinks(text) {
  return [...text.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)].map((m) => m[1]).filter((link) => !/^[a-z]+:/i.test(link));
}

function parseArgs(args) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    const next = args[i + 1];
    const value = next === undefined || next.startsWith("--") ? true : (i++, next);
    flags[key] = value === true ? true : [...(flags[key] ?? []), value];
  }
  return { positional, flags };
}

function one(value) {
  return Array.isArray(value) ? value.at(-1) : value === true ? undefined : value;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function writeIfMissing(path, text) {
  if (!existsSync(path)) writeFileSync(path, text);
}
