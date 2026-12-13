#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const TERMINAL = new Set(["completed", "failed", "cancelled", "interrupted", "rolled_back"]);
export const STALE_PENDING_MS = 10 * 60 * 1000;
export const T3_TIMEOUT_MS = 60 * 1000;
export const ENTRY_KINDS = ["preference", "instruction", "decision", "finding", "experiment", "code-fact", "hypothesis", "reference"];
export const USER_ONLY_KINDS = ["preference", "instruction", "decision"];
export const USER_SOURCES = ["web", "mobile"];
export const GROUP_ID = /^[a-zA-Z0-9_-]{1,64}$/;

export const FRICTION_TEMPLATE = "# Friction log\n\nOne entry per real problem: date, kind, what was asked, what Chief did, what was expected, why it mattered, the thread link.\n";

const USAGE = `usage:
  chief.mjs init <slug> [--group <id>] [--chief <thread id>] [--t3-project <path or id>]...
  chief.mjs home <group id>
  chief.mjs sync <home> [--threads <file>] [--quiet]
  chief.mjs ack <home> (<thread id> [--run <run id> [--ordinal <n>]] [--position <n>] [--items <n>] [--question <mark>] | --baseline) [--threads <file>]
  chief.mjs pending <home> (add <title> | drop <work id> | told <work id>)
  chief.mjs classify [<t3_thread_read result file>]
  chief.mjs lint <home>`;

const COMMANDS = { init, home, sync, ack, pending, classify: classifyCommand, lint };

if (isEntryPoint(process.argv[1])) {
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
    const config = existsSync(configPath) ? readProject(configPath) : { slug, groupId: null, chiefThreadId: null, t3Projects: [] };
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
  const owners = ownersOf(root, groupId);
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
  if (flags.baseline ? threadId || flags.run || flags.ordinal || flags.question : !threadId) throw new Error("give either one thread id or --baseline");
  if (flags.run === true || flags.question === true) throw new Error("--run and --question need a value");
  const runId = one(flags.run) ?? null;
  const ordinal = count(flags, "ordinal");
  if (ordinal !== null && !runId) throw new Error("--ordinal needs --run");
  const mark = {
    runId,
    ordinal: runId ? runOrdinal(runId, threadId, ordinal) : null,
    position: count(flags, "position"),
    items: count(flags, "items"),
    question: one(flags.question) ?? null,
  };
  const all = loadThreads(project, flags);
  withLock(lockPath(dir), () => {
    const ledger = loadLedger(dir);
    if (flags.baseline) {
      for (const thread of withRunCounts(members(project, ledger, all), ledger, flags, true)) {
        const ended = isQuiet(thread);
        const ordinal = Math.max(0, (thread.runCount ?? 0) - (ended ? 0 : 1));
        const question = thread.waitingForInput ? waitingMark(thread) : null;
        record(ledger, thread, { runId: ended ? thread.latestRunId ?? null : null, ordinal, position: null, items: thread.itemCount ?? 0, question }, project.groupId);
      }
    } else {
      const listed = all.find((candidate) => candidate.threadId === threadId);
      const thread = listed && mark.runId ? withRunCounts([listed], ledger, flags, true)[0] : listed;
      if (!thread && (mark.runId || mark.question)) throw new Error(`${threadId} is not listed: nothing to ack`);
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
  if (!["add", "drop", "told"].includes(action) || rest.length === 0) throw new Error("usage: pending <home> (add <title> | drop <work id> | told <work id>)");
  loadProject(dir);
  withLock(lockPath(dir), () => {
    const ledger = loadLedger(dir);
    if (action === "add") {
      const workId = mintWorkId(ledger);
      ledger.pending[workId] = { title: rest.join(" "), createdAt: new Date().toISOString() };
      console.log(workId);
    } else {
      if (!(rest[0] in ledger.pending)) throw new Error(`no pending launch ${rest[0]}`);
      if (action === "drop") delete ledger.pending[rest[0]];
      else ledger.pending[rest[0]].told = true;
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
    if (thread.waitingForInput) digest.needsYou.push({ ...summary, question: waitingMark(thread), told: known?.waitingSeen === waitingMark(thread) });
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
    else if (now - Date.parse(entry.createdAt) > STALE_PENDING_MS) digest.stalePending.push({ workId, ...entry, told: entry.told === true });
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
    if (Date.now() > deadline) throw new Error(`${path} is held by another chief.mjs; if none is running, delete it and ${path}.break if present`);
    sleep(20);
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
    waitingSeen: thread.waitingForInput && mark.question === waitingMark(thread) ? mark.question : known.waitingSeen,
  };
}

function checkMark(thread, known, mark) {
  if (mark.runId === null) return;
  const latest = ordinalOf(thread.latestRunId) ?? thread.runCount ?? null;
  if (ordinalOf(thread.latestRunId) !== null && mark.runId !== thread.latestRunId.replace(/\d+$/, String(mark.ordinal))) throw new Error(`${mark.runId} is not run ${mark.ordinal} of ${thread.threadId}`);
  if (mark.runId === thread.latestRunId && latest !== null && mark.ordinal !== latest) throw new Error(`--ordinal ${mark.ordinal} disagrees with latest run ${latest}`);
  if (!thread.latestRunId || (latest !== null && mark.ordinal > latest)) throw new Error(`${thread.threadId} has no run ${mark.ordinal} yet`);
  if ((mark.runId === thread.latestRunId || mark.ordinal === latest) && !isQuiet(thread)) throw new Error(`run ${mark.ordinal} of ${thread.threadId} is still running: ack it after it ends`);
  const done = known?.ordinal ?? 0;
  if (mark.ordinal > done + 1) throw new Error(`run ${done + 1} of ${thread.threadId} is not processed yet: process and ack runs in order, starting with ${done + 1}`);
  if (mark.ordinal === done && known.runId && known.runId !== mark.runId) throw new Error(`run ${done} of ${thread.threadId} was acked as ${known.runId}, not ${mark.runId}`);
}

function runOrdinal(runId, threadId, given) {
  const parsed = runId.match(/^run:thread:(.+):ordinal:([1-9]\d*)$/);
  if (runId.startsWith("run:") && !parsed) throw new Error(`malformed run id ${runId}`);
  const ordinal = parsed ? ordinalOf(runId) : given;
  if (ordinal === null) throw new Error("--run needs --ordinal, from t3_thread_read recentRuns");
  if (!Number.isSafeInteger(ordinal) || ordinal < 1) throw new Error("run ordinals start at 1");
  if (parsed && decoded(parsed[1]) !== threadId) throw new Error(`${runId} is not a run of ${threadId}`);
  if (given !== null && given !== ordinal) throw new Error(`--ordinal ${given} disagrees with ${runId}`);
  return ordinal;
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
  if (!runId?.startsWith("run:")) return null;
  const match = runId.match(/^run:thread:(.+):ordinal:([1-9]\d*)$/);
  if (!match || decoded(match[1]) === null || !Number.isSafeInteger(Number(match[2]))) throw new Error(`malformed run id ${runId}`);
  return Number(match[2]);
}

function hasUnprocessedRun(thread, known) {
  if (!thread.latestRunId || thread.latestRunId === known.runId) return false;
  if (TERMINAL.has(thread.status)) return true;
  return thread.runCount != null && thread.runCount - 1 > (known.ordinal ?? 0);
}

function withRunCounts(threads, ledger, flags, everyThread = false) {
  return threads.map((thread) => {
    const latest = ordinalOf(thread.latestRunId);
    if (latest !== null) return { ...thread, runCount: latest };
    const known = ledger.threads[thread.threadId];
    const needed = thread.latestRunId && (everyThread || (known && thread.latestRunId !== known.runId));
    if (!needed || thread.runCount !== undefined || flags.threads) return thread;
    const shown = t3("thread", "show", thread.threadId, "--messages", "0", "--json").thread;
    if (shown?.threadId !== thread.threadId || shown.group?.id !== thread.group?.id || !Number.isSafeInteger(shown.runCount) || shown.runCount < 0 || typeof shown.status !== "string"
      || (shown.runCount === 0 ? shown.latestRunId != null : typeof shown.latestRunId !== "string" || !shown.latestRunId)
      || (ordinalOf(shown.latestRunId) !== null && runOrdinal(shown.latestRunId, thread.threadId, shown.runCount) !== shown.runCount)) throw new Error(`inconsistent thread show for ${thread.threadId}; retry sync`);
    return shown;
  });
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
  const threads = t3("thread", "list", "--project", t3Project, "--json");
  if (!Array.isArray(threads)) throw new Error(`t3 thread list --project ${t3Project} did not return a list`);
  return threads;
}

function t3(...args) {
  let output;
  try {
    output = execFileSync(process.env.T3_BIN ?? "t3", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: Number(process.env.T3_CHIEF_T3_TIMEOUT_MS ?? T3_TIMEOUT_MS), maxBuffer: 256 * 1024 * 1024 });
  } catch (error) {
    throw new Error(`t3 ${args.join(" ")}: ${error.code === "ETIMEDOUT" ? "timed out" : String(error.stderr ?? "").trim() || error.message}`);
  }
  try {
    return JSON.parse(output);
  } catch {
    throw new Error(`t3 ${args.join(" ")} did not return JSON`);
  }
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
  return fresh || digest.needsYou.some((item) => !item.told) || digest.stalePending.some((item) => !item.told);
}

function waitingMark(thread) {
  return thread.updatedAt ?? "unknown";
}

function loadProject(dir) {
  if (!dir) throw new Error("missing project home");
  const path = join(dir, "project.json");
  if (!existsSync(path)) throw new Error(`${path} not found`);
  const project = readProject(path);
  if (!project.groupId) throw new Error(`${path} has no groupId`);
  return project;
}

function loadLedger(dir) {
  const path = join(dir, "state", "ledger.json");
  if (!existsSync(path)) return { version: 1, threads: {}, pending: {} };
  const hint = `Restore ${path}.bak, or move the file aside: every thread is then reported again and pending launches must be checked by hand.`;
  const ledger = readJson(path, hint);
  if (!isLedger(ledger)) throw new Error(`${path} is not a T3 Chief ledger. ${hint}`);
  for (const known of Object.values(ledger.threads)) {
    if (known.ordinal == null) {
      known.ordinal = ordinalOf(known.runId) ?? 0;
      if (known.ordinal === 0) known.runId = null;
    }
  }
  return ledger;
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
    breakIfDead(path);
    return false;
  }
}

function breakIfDead(path) {
  const holder = readJsonOr(path, null);
  if (!Number.isInteger(holder?.pid) || isAlive(holder.pid)) return;
  const breaker = `${path}.break`;
  try {
    closeSync(openSync(breaker, "wx"));
  } catch (error) {
    if (error.code === "EEXIST") return;
    throw error;
  }
  try {
    const current = readJsonOr(path, null);
    if (current && ["pid", "at", "token"].every((key) => current[key] === holder[key])) rmSync(path, { force: true });
  } finally {
    rmSync(breaker, { force: true });
  }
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
    const path = join(dir, slug, "project.json");
    if (existsSync(path)) projects[slug] = readProject(path);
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
  const raw = flags[name];
  const value = Array.isArray(raw) && raw.length === 1 && /^-?\d+$/.test(raw[0]) ? Number(raw[0]) : NaN;
  if (!Number.isSafeInteger(value) || value < (name === "position" ? -1 : 0)) throw new Error(`--${name} must be a whole number`);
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

function isEntryPoint(path) {
  try {
    return Boolean(path) && realpathSync(path) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

function isLedger(ledger) {
  try {
    return isRecord(ledger) && (ledger.version === undefined || ledger.version === 1) && isRecord(ledger.threads) && isRecord(ledger.pending)
      && Object.entries(ledger.threads).every(([id, known]) => isRecord(known)
        && ["ordinal", "position", "itemCount"].every((key) => known[key] == null || (Number.isSafeInteger(known[key]) && known[key] >= (key === "position" ? -1 : 0)))
        && (known.runId == null || (typeof known.runId === "string" && known.runId.length > 0
          && (!known.runId.startsWith("run:") || runOrdinal(known.runId, id, known.ordinal ?? null) > 0)))
        && ["title", "workId", "waitingSeen"].every((key) => known[key] == null || typeof known[key] === "string"))
      && Object.values(ledger.pending).every((entry) => isRecord(entry) && typeof entry.title === "string"
        && typeof entry.createdAt === "string" && Number.isFinite(Date.parse(entry.createdAt))
        && (entry.told === undefined || typeof entry.told === "boolean"));
  } catch {
    return false;
  }
}

function readProject(path) {
  const project = readJson(path);
  if (!isRecord(project) || !(project.groupId === null || (typeof project.groupId === "string" && GROUP_ID.test(project.groupId)))
    || (project.chiefThreadId != null && typeof project.chiefThreadId !== "string")
    || (project.t3Projects !== undefined && (!Array.isArray(project.t3Projects) || !project.t3Projects.every((item) => typeof item === "string")))) throw new Error(`${path} is not a T3 Chief project; restore it from git`);
  return { t3Projects: [], ...project };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function decoded(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
