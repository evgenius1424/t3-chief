#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";

export const TERMINAL = new Set(["completed", "failed", "cancelled", "interrupted", "rolled_back"]);
export const STALE_PENDING_MS = 10 * 60 * 1000;
export const STALE_PENDING_NEWS_MS = 30 * 60 * 1000;
export const LOCK_ABANDONED_MS = 10 * 60 * 1000;
export const ENTRY_KINDS = ["preference", "instruction", "decision", "finding", "experiment", "code-fact", "hypothesis", "reference"];
export const USER_ONLY_KINDS = ["preference", "instruction", "decision"];
export const USER_SOURCES = ["web", "mobile"];
export const GROUP_ID = /^[a-zA-Z0-9_-]{1,64}$/;

export const FRICTION_TEMPLATE = "# Friction log\n\nOne entry per real problem: date, kind, what was asked, what Chief did, what was expected, why it mattered, the thread link.\n";

const USAGE = `usage:
  chief.mjs init <slug> [--group <id>] [--chief <thread id>] [--t3-project <path or id>]...
  chief.mjs home <group id>
  chief.mjs sync <home> [--threads <file>] [--quiet]
  chief.mjs ack <home> (<thread id> [--run <run id> [--ordinal <n>]] [--position <n>] [--items <n>] | --baseline) [--threads <file>]
  chief.mjs pending <home> (add <title> | drop <work id>)
  chief.mjs classify [<t3_thread_read result file>]
  chief.mjs lint <home>`;

const COMMANDS = { init, home, sync, ack, pending, classify: classifyCommand, lint };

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
  withLock(join(root, "lock"), () => {
    const configPath = join(dir, "project.json");
    const config = existsSync(configPath) ? readJson(configPath) : { slug, groupId: null, chiefThreadId: null, t3Projects: [] };
    const groupId = flags.group ? one(flags.group) : config.groupId;
    if (groupId && !GROUP_ID.test(groupId)) throw new Error(`group id ${groupId} is not a T3 group id: use a new UUID`);
    const owner = groupId && ownersOf(root, groupId).find((other) => other !== slug);
    if (owner) throw new Error(`group ${groupId} already belongs to project ${owner}`);

    mkdirSync(join(dir, "memory"), { recursive: true });
    mkdirSync(join(dir, "state"), { recursive: true });
    config.groupId = groupId;
    if (flags.chief) config.chiefThreadId = one(flags.chief);
    for (const project of flags["t3-project"] ?? []) {
      if (!config.t3Projects.includes(project)) config.t3Projects.push(project);
    }
    writeJson(configPath, config);
    writeIfMissing(join(dir, ".gitignore"), "state/\n");
    writeIfMissing(join(dir, "PROJECT.md"), projectTemplate(slug));
    writeIfMissing(join(dir, "memory", "index.md"), "# Memory index\n");
    mkdirSync(join(dir, "retros"), { recursive: true });
    writeIfMissing(join(dir, "retros", "friction.md"), FRICTION_TEMPLATE);
    writeJson(join(root, "index.json"), { groups: scanGroups(root) });
  });
  commit(dir, `Update project ${slug}`);
  console.log(dir);
}

export function home({ positional: [groupId] }) {
  if (!groupId) throw new Error("missing group id");
  const root = chiefRoot();
  const cached = readJsonOr(join(root, "index.json"), {}).groups?.[groupId];
  const owners = cached && readJsonOr(join(root, "projects", cached, "project.json"), {}).groupId === groupId ? [cached] : ownersOf(root, groupId);
  if (owners.length > 1) throw new Error(`group ${groupId} is claimed by projects ${owners.join(", ")}; fix their project.json by hand`);
  if (owners.length === 0) {
    console.error(`no T3 Chief project for group ${groupId}`);
    return 1;
  }
  console.log(join(root, "projects", owners[0]));
}

export function sync({ positional: [dir], flags }) {
  const project = loadProject(dir);
  const ledger = loadLedger(dir);
  const all = loadThreads(project, flags);
  const threads = withRunCounts(members(project, ledger, all), ledger, flags);
  const digest = { ...diff(project, ledger, threads, Date.now(), all), groupsVisible: groupsVisible(all) };
  if (!flags.quiet) console.log(JSON.stringify(digest, null, 2));
  return hasNews(digest) ? 0 : 1;
}

export function ack({ positional: [dir, threadId], flags }) {
  const project = loadProject(dir);
  if (flags.all) throw new Error("--all is gone: ack each thread after processing it, or use --baseline at setup");
  if (!threadId && !flags.baseline) throw new Error("missing thread id or --baseline");
  const all = loadThreads(project, flags);
  const runId = one(flags.run) ?? null;
  const mark = {
    runId,
    ordinal: count(flags, "ordinal") ?? ordinalOf(runId),
    position: count(flags, "position"),
    items: count(flags, "items"),
  };
  if (runId && mark.ordinal === null) throw new Error("--run needs --ordinal, from t3_thread_read recentRuns");
  withLock(lockPath(dir), () => {
    const ledger = loadLedger(dir);
    if (flags.baseline) {
      for (const thread of withRunCounts(members(project, ledger, all), ledger, flags, true)) {
        const ended = isQuiet(thread);
        const ordinal = Math.max(0, (thread.runCount ?? 0) - (ended ? 0 : 1));
        record(ledger, thread, { runId: ended ? thread.latestRunId ?? null : null, ordinal, position: null, items: thread.itemCount ?? 0 }, project.groupId);
      }
    } else {
      const thread = all.find((candidate) => candidate.threadId === threadId);
      if (!thread || (thread.group && thread.group.id !== project.groupId)) {
        if (thread) console.error(`${threadId} is in another group: not tracked by this project`);
        delete ledger.threads[threadId];
      } else {
        checkMark(thread, ledger.threads[threadId], mark);
        record(ledger, thread, mark, project.groupId);
      }
    }
    saveLedger(dir, ledger);
  });
}

export function pending({ positional: [dir, action, ...rest] }) {
  if (!["add", "drop"].includes(action) || rest.length === 0) throw new Error("usage: pending <home> (add <title> | drop <work id>)");
  loadProject(dir);
  withLock(lockPath(dir), () => {
    const ledger = loadLedger(dir);
    if (action === "drop") {
      if (!(rest[0] in ledger.pending)) throw new Error(`no pending launch ${rest[0]}`);
      delete ledger.pending[rest[0]];
    } else {
      const workId = mintWorkId(ledger);
      ledger.pending[workId] = { title: rest.join(" "), createdAt: new Date().toISOString() };
      console.log(workId);
    }
    saveLedger(dir, ledger);
  });
}

export function lint({ positional: [dir] }) {
  loadProject(dir);
  const problems = lintMemory(join(dir, "memory"));
  for (const problem of problems) console.error(problem);
  if (problems.length === 0) console.log("Memory is consistent.");
  return problems.length === 0 ? 0 : 1;
}

export function classify(read) {
  const items = Array.isArray(read) ? read : read.items ?? [];
  return items
    .filter((item) => item.type === "user_message" || item.type === "assistant_message")
    .map((item) => {
      const from = provenance(item);
      return { position: item.position, sourceThreadId: item.sourceThreadId, runId: item.runId, messageId: item.messageId, from, authoritative: from === "user" };
    });
}

export function diff(project, ledger, threads, now, all = threads) {
  const digest = { chiefThreadId: project.chiefThreadId, ended: [], needsYou: [], changed: [], joined: [], left: [], launched: [], stalePending: [] };
  const live = new Set();

  for (const thread of threads) {
    live.add(thread.threadId);
    const summary = summarize(thread);
    const known = ledger.threads[thread.threadId];
    if (thread.waitingForInput) digest.needsYou.push({ ...summary, told: known?.waitingSeen === waitingMark(thread) });
    if (!known) {
      digest.joined.push(summary);
      continue;
    }
    if (hasUnprocessedRun(thread, known)) {
      digest.ended.push({ ...summary, afterOrdinal: known.ordinal ?? 0, latestOrdinal: thread.runCount ?? null, runs: endedRuns(thread, known), afterPosition: known.position ?? null });
    } else if (isQuiet(thread) && (thread.itemCount ?? 0) > (known.itemCount ?? 0)) digest.changed.push({ ...summary, afterPosition: known.position });
  }

  for (const [threadId, known] of Object.entries(ledger.threads)) {
    if (!live.has(threadId)) digest.left.push({ threadId, title: known.title });
  }

  for (const [workId, entry] of Object.entries(ledger.pending)) {
    const match = all.find((thread) => thread.title.includes(`[${workId}]`) && (!thread.group || thread.group.id === project.groupId));
    if (match) digest.launched.push({ workId, threadId: match.threadId, link: match.link });
    else if (now - Date.parse(entry.createdAt) > STALE_PENDING_MS) digest.stalePending.push({ workId, ...entry, new: now - Date.parse(entry.createdAt) <= STALE_PENDING_NEWS_MS });
  }
  return digest;
}

export function members(project, ledger, all) {
  const others = all.filter((thread) => thread.threadId !== project.chiefThreadId);
  const workIds = Object.keys(ledger.pending);
  const registered = (thread) => thread.threadId in ledger.threads || workIds.some((id) => thread.title.includes(`[${id}]`));
  if (!groupsVisible(all)) return others.filter(registered);
  return others.filter((thread) => thread.group?.id === project.groupId || (!thread.group && registered(thread)));
}

export function withLock(path, body) {
  const deadline = Date.now() + Number(process.env.T3_CHIEF_LOCK_WAIT_MS ?? 10_000);
  const token = `${process.pid}-${randomBytes(6).toString("hex")}`;
  mkdirSync(dirname(path), { recursive: true });
  while (!tryLock(path, token)) {
    if (Date.now() > deadline) throw new Error(`${path} is held by another chief.mjs; if none is running, delete the file`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
  }
  try {
    return body();
  } finally {
    if (readJsonOr(path, {}).token === token) rmSync(path, { force: true });
  }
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
  const seen = new Map();
  const dates = [];
  text.split("\n").forEach((line, i) => {
    const entry = line.match(/^- (\d{4}-\d{2}-\d{2}) ([a-z-]+):/);
    if (!entry) return;
    const where = `${page}:${i + 1}`;
    const [, date, kind] = entry;
    const source = line.match(/\(source: (.+)\)\s*$/);
    if (!ENTRY_KINDS.includes(kind)) problems.push(`${where}: unknown kind "${kind}"`);
    if (Number.isNaN(Date.parse(date))) problems.push(`${where}: invalid date ${date}`);
    if (!source) problems.push(`${where}: no (source: ...) at the end`);
    else if (USER_ONLY_KINDS.includes(kind) && !/#\d+\)*, user$/.test(source[1])) problems.push(`${where}: a ${kind} must cite the user's own message: (source: <thread> #<position>, user)`);
    const key = line.trim().replace(/\s+/g, " ");
    if (seen.has(key)) problems.push(`${where}: duplicate of line ${seen.get(key)}`);
    else seen.set(key, i + 1);
    for (const [, target] of line.matchAll(/Supersedes (\d{4}-\d{2}-\d{2})/g)) {
      if (!(target < date && dates.includes(target))) problems.push(`${where}: supersedes ${target}, but no earlier entry on this page has that date`);
    }
    dates.push(date);
  });
  return problems;
}


function record(ledger, thread, mark, groupId) {
  const known = ledger.threads[thread.threadId] ?? {};
  const ours = !thread.group || thread.group.id === groupId;
  const workId = known.workId ?? (ours ? Object.keys(ledger.pending).find((id) => thread.title.includes(`[${id}]`)) : null) ?? null;
  if (workId) delete ledger.pending[workId];
  const newer = mark.ordinal !== null && mark.ordinal >= (known.ordinal ?? 0);
  ledger.threads[thread.threadId] = {
    title: thread.title,
    workId,
    runId: newer ? mark.runId : known.runId ?? null,
    ordinal: newer ? mark.ordinal : known.ordinal ?? 0,
    position: highest(known.position, mark.position),
    itemCount: highest(known.itemCount, mark.items) ?? 0,
    waitingSeen: thread.waitingForInput ? waitingMark(thread) : undefined,
  };
}

function checkMark(thread, known, mark) {
  if (mark.runId && mark.runId === thread.latestRunId && !isQuiet(thread)) throw new Error(`run ${mark.ordinal} of ${thread.threadId} is still running: ack it after it ends`);
  const next = (known?.ordinal ?? 0) + 1;
  if (known && mark.ordinal !== null && mark.ordinal > next) throw new Error(`run ${next} of ${thread.threadId} is not processed yet: process and ack runs in order, starting with ${next}`);
}

function endedRuns(thread, known) {
  const latest = ordinalOf(thread.latestRunId);
  if (latest === null || latest !== thread.runCount) return null;
  const last = TERMINAL.has(thread.status) ? latest : latest - 1;
  const runs = [];
  for (let ordinal = (known.ordinal ?? 0) + 1; ordinal <= last; ordinal++) runs.push({ ordinal, runId: thread.latestRunId.replace(/\d+$/, String(ordinal)) });
  return runs;
}

function ordinalOf(runId) {
  const match = runId?.match(/:ordinal:(\d+)$/);
  return match ? Number(match[1]) : null;
}

function hasUnprocessedRun(thread, known) {
  if (!thread.latestRunId || thread.latestRunId === known.runId) return false;
  if (TERMINAL.has(thread.status)) return true;
  return thread.runCount != null && thread.runCount - 1 > (known.ordinal ?? 0);
}

function withRunCounts(threads, ledger, flags, everyThread = false) {
  return threads.map((thread) => {
    const known = ledger.threads[thread.threadId];
    const needed = thread.latestRunId && (everyThread || (known && thread.latestRunId !== known.runId));
    if (!needed || thread.runCount !== undefined || flags.threads) return thread;
    return { ...thread, runCount: showThread(thread.threadId).thread.runCount };
  });
}

function showThread(threadId) {
  return JSON.parse(t3("thread", "show", threadId, "--messages", "0", "--json"));
}

function highest(...values) {
  const numbers = values.filter((value) => typeof value === "number" && !Number.isNaN(value));
  return numbers.length === 0 ? null : Math.max(...numbers);
}

function mintWorkId(ledger) {
  const taken = new Set([...Object.keys(ledger.pending), ...Object.values(ledger.threads).map((known) => known.workId)]);
  for (;;) {
    const id = `w-${[...randomBytes(6)].map((byte) => "abcdefghijklmnopqrstuvwxyz0123456789"[byte % 36]).join("")}`;
    if (!taken.has(id)) return id;
  }
}

function groupsVisible(all) {
  return all.length === 0 || all.some((thread) => "group" in thread);
}

function loadThreads(project, flags) {
  return flags.threads ? readJson(one(flags.threads)) : project.t3Projects.flatMap(listThreads);
}

function listThreads(t3Project) {
  return JSON.parse(t3("thread", "list", "--project", t3Project, "--json"));
}

function t3(...args) {
  return execFileSync(process.env.T3_BIN ?? "t3", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function summarize(thread) {
  return {
    threadId: thread.threadId,
    title: thread.title,
    link: thread.link,
    status: thread.status,
    runId: thread.latestRunId ?? null,
    updatedAt: thread.updatedAt,
    blockers: blockers(thread),
  };
}

function blockers(thread) {
  const found = [];
  if (!TERMINAL.has(thread.status) && thread.status !== "idle") found.push("run not ended");
  if (thread.waitingForInput) found.push("waiting for input");
  if ((thread.pendingBackgroundTasks?.length ?? 0) > 0) found.push("background tasks");
  if ((thread.openPullRequestCount ?? 0) > 0) found.push("open pull requests");
  return found;
}

function classifyCommand({ positional: [file] }) {
  const text = readFileSync(file && file !== "-" ? file : 0, "utf8");
  console.log(JSON.stringify(classify(JSON.parse(text)), null, 2));
}

function provenance(item) {
  if (item.type === "assistant_message") return "thread-agent";
  if (item.createdBy === "user" && String(item.messageId ?? "").startsWith("approval-feedback:")) return "user";
  if (String(item.messageId ?? "").startsWith("scheduled-task-message:")) return "scheduled";
  if (item.creationSource === "server" && item.createdBy !== "system") return "server";
  if (item.createdBy === "system") return "system";
  if (item.createdBy === "agent") return "agent";
  if (item.createdBy === "user" && USER_SOURCES.includes(item.creationSource)) return "user";
  return "unconfirmed";
}

function isQuiet(thread) {
  return thread.status === "idle" || TERMINAL.has(thread.status);
}

function hasNews(digest) {
  const fresh = ["ended", "changed", "joined", "left", "launched"].some((key) => digest[key].length > 0);
  return fresh || digest.needsYou.some((item) => !item.told) || digest.stalePending.some((item) => item.new);
}

function waitingMark(thread) {
  return thread.updatedAt ?? "unknown";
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
  if (!existsSync(path)) return { version: 1, threads: {}, pending: {} };
  return { threads: {}, pending: {}, ...readJson(path, `Restore ${path}.bak, or move the file aside: every thread is then reported again and pending launches must be checked by hand.`) };
}

function saveLedger(dir, ledger) {
  writeJson(join(dir, "state", "ledger.json"), { version: 1, ...ledger }, { backup: true });
}

function lockPath(dir) {
  return join(dir, "state", "lock");
}

function tryLock(path, token) {
  try {
    const fd = openSync(path, "wx");
    writeSync(fd, JSON.stringify({ pid: process.pid, at: Date.now(), token }));
    closeSync(fd);
    return true;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    return releaseIfStale(path) && false;
  }
}

function releaseIfStale(path) {
  let holder;
  try {
    holder = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return true;
    holder = { pid: null, at: statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? 0 };
  }
  const age = Date.now() - holder.at;
  const stale = holder.pid === null ? age > 1000 : !isAlive(holder.pid) || age > LOCK_ABANDONED_MS;
  if (!stale) return false;
  const aside = `${path}.stale-${process.pid}-${Date.now()}`;
  try {
    renameSync(path, aside);
    rmSync(aside, { force: true });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return true;
}

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

function ownersOf(root, groupId) {
  return Object.entries(scanProjects(root)).filter(([, config]) => config.groupId === groupId).map(([slug]) => slug);
}

function scanGroups(root) {
  const groups = {};
  for (const [slug, config] of Object.entries(scanProjects(root))) if (config.groupId) groups[config.groupId] = slug;
  return groups;
}

function scanProjects(root) {
  const dir = join(root, "projects");
  if (!existsSync(dir)) return {};
  const projects = {};
  for (const slug of readdirSync(dir)) {
    const config = readJsonOr(join(dir, slug, "project.json"), null);
    if (config) projects[slug] = config;
  }
  return projects;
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
  return `# ${slug}\n\n## Purpose\n\n## Repositories\n\n## Policies\n\nStanding authorization: the Chief may start new top-level threads in this group for work the user asked for, and this project's threads may start subagents.\n\nAuto-settle finished threads: yes\n`;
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

function count(flags, name) {
  if (!flags[name]) return null;
  const value = Number(one(flags[name]));
  if (!Number.isInteger(value) || value < -1) throw new Error(`--${name} must be a whole number`);
  return value;
}

function one(value) {
  return Array.isArray(value) ? value.at(-1) : value === true ? undefined : value;
}

function readJson(path, hint = "") {
  const text = readFileSync(path, "utf8");
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON (${error.message}). ${hint}`.trim());
  }
}

function readJsonOr(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(path, value, { backup = false } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  const fd = openSync(temp, "w");
  try {
    writeSync(fd, `${JSON.stringify(value, null, 2)}\n`);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  if (backup && existsSync(path)) copyFileSync(path, `${path}.bak`);
  renameSync(temp, path);
}

function writeIfMissing(path, text) {
  if (!existsSync(path)) writeFileSync(path, text);
}
