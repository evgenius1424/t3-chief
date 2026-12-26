#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ago, board, ears, news, sections } from "./brief.mjs";
import { isIdleChief, mayBeNews, openThreadStream } from "./events.mjs";
import { commit, readJson, readJsonOr, shellQuote, withLock, writeIfMissing, writeJson } from "./files.mjs";
import { lintHome } from "./memory.mjs";
import { dropNight, finishNight, readNight, startNight, undoNight } from "./night.mjs";

export { withLock } from "./files.mjs";
export { lintMemory } from "./memory.mjs";

export const TERMINAL = new Set(["completed", "failed", "cancelled", "interrupted", "rolled_back"]);
export const BUSY = new Set(["preparing", "queued", "starting", "running"]);
export const STALE_PENDING_MS = 10 * 60 * 1000;
export const T3_TIMEOUT_MS = 60 * 1000;
export const LISTEN_SECONDS = 55;
export const LISTEN_T3_TIMEOUT_MS = 7 * 1000;
export const SETTLE_MS = 250;
export const NIGHT_OVERDUE_MS = 3 * 24 * 60 * 60 * 1000;
export const USER_SOURCES = ["web", "mobile"];
export const HEARD_MESSAGES = 20;
export const HEARD_CHARS = 500;
export const GROUP_ID = /^[a-zA-Z0-9_-]{1,64}$/;

export const FRICTION_TEMPLATE = "# Friction log\n\nOne entry per real problem: date, kind, what was asked, what Chief did, what was expected, why it mattered, the thread link.\n";
export const PLAYBOOK_TEMPLATE = "# Playbook\n\nWhat this Chief learned about working well here. A lesson starts on trial and is kept or retired on evidence.\n";
export const NOW_TEMPLATE = "# Now\n\nOpen loops: what was promised, what is waited on and on whom, what comes next.\n";

const USAGE = `usage:
  chief.mjs init <slug> [--group <id>] [--chief <thread id>] [--t3-project <path or id>]...
  chief.mjs home <group id>
  chief.mjs sync <home> [--threads <file>] [--quiet]
  chief.mjs wake <home> [--news]
  chief.mjs listen <home> [--for <seconds>]
  chief.mjs gate <home>
  chief.mjs ack <home> (<thread id> [--run <run id> [--ordinal <n>]] [--position <n>] [--items <n>] [--question <mark>] | --baseline) [--threads <file>]
  chief.mjs pending <home> (add <title> | drop <work id> | told <work id>)
  chief.mjs remind <home> (add <ISO time> <text> | done <id> | list)
  chief.mjs night <home> (start | finish --note <text> | drop | undo)
  chief.mjs classify [<t3_thread_read result file>]
  chief.mjs lint <home>`;

const COMMANDS = { init, home, wake, sync, listen, gate, ack, pending, remind, night, classify: classifyCommand, lint };

if (isEntryPoint(process.argv[1])) {
  process.exitCode = await main(process.argv.slice(2));
}

export function main(argv) {
  const [name, ...rest] = argv;
  const command = COMMANDS[name];
  if (!command) {
    console.error(USAGE);
    return 2;
  }
  const failed = (error) => {
    console.error(`chief.mjs ${name}: ${error.message}`);
    return 2;
  };
  try {
    const result = command(parseArgs(rest)) ?? 0;
    return result instanceof Promise ? result.catch(failed) : result;
  } catch (error) {
    return failed(error);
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
    writeIfMissing(join(dir, "now.md"), NOW_TEMPLATE);
    writeIfMissing(join(dir, "playbook.md"), PLAYBOOK_TEMPLATE);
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

export function wake({ positional: [dir], flags }) {
  const { project, ledger, all, digest } = observe(dir, flags);
  const now = Date.now();
  const heartbeat = readJsonOr(earsPath(dir), null);
  const { at: nightAt, note } = readNight(dir);
  const status = [`Chief: ${project.chiefThreadId}`, `Ears: ${ears(heartbeat, now)}`, `Last night shift: ${nightAt ? `${ago(now - Date.parse(nightAt))}: ${note}` : "never"}`];
  if (nightAt && now - Date.parse(nightAt) > NIGHT_OVERDUE_MS) status.push("The night shift is overdue: check its schedule.");
  const page = (...path) => readText(join(dir, ...path));
  const standing = flags.news ? [] : [
    ["Now", page("now.md")],
    ["Playbook", page("playbook.md")],
    ["Project", page("PROJECT.md")],
    ["User", readText(join(chiefRoot(), "me.md"))],
    ["Memory", page("memory", "index.md")],
  ];
  console.log(sections([
    ["Status", status.join("\n")],
    ["News", hasNews(digest) || digest.needsYou.length > 0 ? news(flags.threads ? digest : withUserWords(digest)) : "None."],
    ["Threads", board(members(project, ledger, all), ledger, isQuiet)],
    ...standing,
  ]));
}

export async function listen({ positional: [dir], flags }) {
  process.env.T3_CHIEF_T3_TIMEOUT_MS ??= String(LISTEN_T3_TIMEOUT_MS);
  const project = loadProject(dir);
  const deadline = Date.now() + 1000 * (count(flags, "for") ?? LISTEN_SECONDS);
  let changed = null;
  let held = false;
  let streamEnd = null;
  const signal = () => changed?.();
  const beat = (mode, reason) => writeJson(earsPath(dir), { at: new Date().toISOString(), mode, reason });
  const stream = await openThreadStream(
    join(dir, "state"),
    (item) => ((held && isIdleChief(item, project)) || mayBeNews(item, project, loadLedger(dir))) && signal(),
    (reason) => {
      streamEnd = reason;
      signal();
    },
  ).catch((error) => {
    streamEnd = error.message;
    return null;
  });
  beat(stream ? "events" : "poll", streamEnd);
  try {
    for (;;) {
      const next = new Promise((resolve) => (changed = resolve));
      const { all, digest } = observe(dir, flags);
      held = needsTurn(digest);
      if (held && chiefIsFree(project, all)) return 0;
      const left = deadline - Date.now();
      if (streamEnd || left <= 0) return 1;
      const timer = setTimeout(signal, Math.min(left, nextReminder(loadLedger(dir)) - Date.now()));
      await next;
      clearTimeout(timer);
      if (Date.now() >= deadline) return 1;
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    }
  } catch (error) {
    beat("broken", error.message);
    throw error;
  } finally {
    stream?.close();
  }
}

export function sync({ positional: [dir], flags }) {
  const { digest } = observe(dir, flags);
  if (!flags.quiet) {
    console.log(JSON.stringify(digest, null, 2));
    return 0;
  }
  return needsTurn(digest) ? 0 : 1;
}

export function gate({ positional: [dir] }) {
  loadThreads(loadProject(dir), {});
  const script = fileURLToPath(import.meta.url);
  const words = [process.execPath, script, "listen", realpathSync(dir)];
  const env = ["PATH", "T3CODE_HOME", "T3_BIN"].filter((name) => process.env[name]).map((name) => `${name}=${shellQuote(process.env[name])}`);
  console.log([...env, ...words.map(shellQuote)].join(" "));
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
    const launches = matchLaunches(project, ledger, all);
    if (flags.baseline) {
      for (const thread of withRunCounts(members(project, ledger, all), ledger, flags, true)) {
        const ended = isQuiet(thread);
        const ordinal = Math.max(0, (thread.runCount ?? 0) - (ended ? 0 : 1));
        const question = thread.waitingForInput ? waitingMark(thread) : null;
        record(ledger, thread, { runId: ended ? thread.latestRunId ?? null : null, ordinal, position: null, items: thread.itemCount ?? 0, question }, launches);
      }
    } else {
      const thread = all.find((candidate) => candidate.threadId === threadId);
      if (!thread && (mark.runId || mark.question)) throw new Error(`${threadId} is not listed: nothing to ack`);
      if (!thread || (thread.group && thread.group.id !== project.groupId)) {
        if (thread) console.error(`${threadId} is in another group: not tracked by this project`);
        delete ledger.threads[threadId];
      } else {
        checkMark(thread, ledger.threads[threadId], mark);
        record(ledger, thread, mark, launches);
        const seen = ledger.threads[threadId].itemCount;
        if (isQuiet(thread) && (thread.itemCount ?? 0) > seen) console.error(`${threadId} has ${thread.itemCount} items and ${seen} are acked: read the rest and pass --items, or it is reported again`);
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

export function remind({ positional: [dir, action, ...rest] }) {
  loadProject(dir);
  if (action === "list") {
    console.log(JSON.stringify(loadLedger(dir).reminders, null, 2));
    return;
  }
  if (!["add", "done"].includes(action) || rest.length === 0) throw new Error("usage: remind <home> (add <ISO time> <text> | done <id> | list)");
  withLock(lockPath(dir), () => {
    const ledger = loadLedger(dir);
    if (action === "add") {
      const [at, ...words] = rest;
      if (!/^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(at) || Number.isNaN(Date.parse(at))) throw new Error(`"${at}" is not an ISO time with a time zone, such as 2026-12-28T09:00:00+01:00`);
      if (words.length === 0) throw new Error("a reminder needs a text");
      ledger.lastReminder = (ledger.lastReminder ?? 0) + 1;
      const id = `r${ledger.lastReminder}`;
      ledger.reminders[id] = { at: new Date(at).toISOString(), text: words.join(" ") };
      console.log(id);
    } else {
      if (!(rest[0] in ledger.reminders)) throw new Error(`no reminder ${rest[0]}`);
      delete ledger.reminders[rest[0]];
    }
    saveLedger(dir, ledger);
  });
}

export function night({ positional: [dir, action], flags }) {
  const project = loadProject(dir);
  if (action === "start") {
    const all = loadThreads(project, flags);
    const chief = all.filter((thread) => thread.threadId === project.chiefThreadId);
    const packet = startNight(dir, [...chief, ...members(project, loadLedger(dir), all)], Date.now());
    console.log(packet ?? "Quiet night: nothing new since the last one. End the turn.");
  } else if (action === "finish") {
    if (typeof one(flags.note) !== "string") throw new Error("--note needs one line on what changed");
    const { problems, merge, changed } = finishNight(dir, one(flags.note));
    if (problems.length > 0) {
      console.error(`Not merged:\n${problems.join("\n")}`);
      return 1;
    }
    console.log(merge ? `Merged ${changed.length} file(s) as ${merge.slice(0, 7)}. chief.mjs night <home> undo reverts it.` : "Nothing changed.");
  } else if (action === "drop") dropNight(dir);
  else if (action === "undo") console.log(`Reverted ${undoNight(dir).slice(0, 7)}.`);
  else throw new Error("usage: night <home> (start | finish --note <text> | drop | undo)");
}

export function lint({ positional: [dir] }) {
  loadProject(dir);
  const problems = lintHome(dir);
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
  const digest = { chiefThreadId: project.chiefThreadId, ended: [], needsYou: [], changed: [], joined: [], left: [], launched: [], stalePending: [], due: dueReminders(ledger, now) };
  const live = new Set();

  for (const thread of threads) {
    live.add(thread.threadId);
    const known = ledger.threads[thread.threadId];
    const summary = { ...summarize(thread), ref: known?.ref ?? null };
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

  const launches = matchLaunches(project, ledger, all);
  for (const [workId, entry] of Object.entries(ledger.pending)) {
    const match = launches.get(workId);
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

function observe(dir, flags) {
  const project = loadProject(dir);
  const ledger = loadLedger(dir);
  const all = loadThreads(project, flags);
  const threads = withRunCounts(members(project, ledger, all), ledger, flags);
  const digest = { ...diff(project, ledger, threads, Date.now(), all), groupsVisible: groupsVisible(all), plainTitles: chiefIsGrouped(project, all) };
  return { project, ledger, all, digest };
}

function withUserWords(digest) {
  const heard = (item) => {
    const words = userWords(item.threadId, item.runs?.map(({ runId }) => runId));
    return words.length > 0 ? { ...item, userSaid: words } : item;
  };
  return { ...digest, ended: digest.ended.map(heard), joined: digest.joined.map(heard) };
}

function userWords(threadId, runIds) {
  try {
    return t3("thread", "show", threadId, "--messages", String(HEARD_MESSAGES), "--json").messages
      .filter((message) => message.role === "user" && provenance(message) === "user" && (!runIds || runIds.includes(message.runId)))
      .map(({ text }) => (text.length > HEARD_CHARS ? `${text.slice(0, HEARD_CHARS)}…` : text));
  } catch {
    return [];
  }
}

function dueReminders(ledger, now) {
  return Object.entries(ledger.reminders ?? {}).filter(([, { at }]) => Date.parse(at) <= now).map(([id, reminder]) => ({ id, ...reminder }));
}

function nextReminder(ledger) {
  return Math.min(...Object.values(ledger.reminders).map(({ at }) => Date.parse(at)).filter((at) => at > Date.now()), Infinity);
}

function chiefIsFree(project, all) {
  const chief = all.find((thread) => thread.threadId === project.chiefThreadId);
  return !chief || (!chief.waitingForInput && !BUSY.has(chief.status));
}

function matchLaunches(project, ledger, all) {
  const launches = new Map();
  const claimed = new Set([project.chiefThreadId, ...Object.keys(ledger.threads)]);
  const claim = (workId, thread) => {
    if (!thread) return;
    launches.set(workId, thread);
    claimed.add(thread.threadId);
  };
  const entries = Object.entries(ledger.pending);
  for (const [workId] of entries) {
    claim(workId, all.find((thread) => thread.title.includes(`[${workId}]`) && (!thread.group || thread.group.id === project.groupId)));
  }
  for (const [workId, entry] of entries) {
    if (launches.has(workId)) continue;
    claim(workId, all.find((thread) => !claimed.has(thread.threadId)
      && thread.group?.id === project.groupId
      && plain(thread.title) === plain(entry.title)
      && Date.parse(thread.createdAt) >= Date.parse(entry.createdAt)));
  }
  return launches;
}

function plain(title) {
  return title.trim().replace(/\s+/g, " ");
}

function record(ledger, thread, mark, launches) {
  const known = ledger.threads[thread.threadId] ?? {};
  const launched = [...launches].find(([, match]) => match.threadId === thread.threadId)?.[0];
  const workId = known.workId ?? launched ?? null;
  if (workId) delete ledger.pending[workId];
  const newer = mark.ordinal !== null && mark.ordinal >= (known.ordinal ?? 0);
  ledger.threads[thread.threadId] = {
    title: thread.title,
    ref: known.ref ?? nextRef(ledger),
    workId,
    runId: newer ? mark.runId : known.runId ?? null,
    ordinal: newer ? mark.ordinal : known.ordinal ?? 0,
    position: highest(known.position, mark.position),
    itemCount: highest(known.itemCount, mark.items) ?? 0,
    waitingSeen: mark.question ?? known.waitingSeen,
  };
}

function checkMark(thread, known, mark) {
  if (mark.runId === null) return;
  const latest = ordinalOf(thread.latestRunId) ?? thread.runCount ?? null;
  if (!thread.latestRunId || (latest !== null && mark.ordinal > latest)) throw new Error(`${thread.threadId} has no run ${mark.ordinal} yet`);
  if ((mark.runId === thread.latestRunId || mark.ordinal === latest) && !isQuiet(thread)) throw new Error(`run ${mark.ordinal} of ${thread.threadId} is still running: ack it after it ends`);
  const done = known?.ordinal ?? 0;
  if (mark.ordinal > done + 1) throw new Error(`run ${done + 1} of ${thread.threadId} is not processed yet: process and ack runs in order, starting with ${done + 1}`);
  if (mark.ordinal === done && known.runId && known.runId !== mark.runId) throw new Error(`run ${done} of ${thread.threadId} was acked as ${known.runId}, not ${mark.runId}`);
}

function runOrdinal(runId, threadId, given) {
  const parsed = runId.match(/^run:thread:(.+):ordinal:(\d+)$/);
  const ordinal = parsed ? Number(parsed[2]) : given;
  if (ordinal === null) throw new Error("--run needs --ordinal, from t3_thread_read recentRuns");
  if (ordinal < 1) throw new Error("run ordinals start at 1");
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
    const latest = ordinalOf(thread.latestRunId);
    if (latest !== null) return { ...thread, runCount: latest };
    const known = ledger.threads[thread.threadId];
    const needed = thread.latestRunId && (everyThread || (known && thread.latestRunId !== known.runId));
    if (!needed || thread.runCount !== undefined || flags.threads) return thread;
    const shown = t3("thread", "show", thread.threadId, "--messages", "0", "--json").thread;
    return { ...thread, status: shown.status ?? thread.status, latestRunId: shown.latestRunId ?? thread.latestRunId, runCount: shown.runCount };
  });
}

function highest(...values) {
  const numbers = values.filter((value) => typeof value === "number" && !Number.isNaN(value));
  return numbers.length === 0 ? null : Math.max(...numbers);
}

function nextRef(ledger) {
  ledger.lastRef = (ledger.lastRef ?? 0) + 1;
  return ledger.lastRef;
}

function mintWorkId(ledger) {
  const taken = new Set([...Object.keys(ledger.pending), ...Object.values(ledger.threads).map((known) => known.workId)]);
  for (;;) {
    const id = `w-${[...randomBytes(6)].map((byte) => "abcdefghijklmnopqrstuvwxyz0123456789"[byte % 36]).join("")}`;
    if (!taken.has(id)) return id;
  }
}

function chiefIsGrouped(project, all) {
  return all.some((thread) => thread.threadId === project.chiefThreadId && thread.group != null && thread.group.id === project.groupId);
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
    ...(thread.movedTo ? { movedTo: thread.movedTo } : {}),
  };
}

function blockers(thread) {
  const found = [];
  if (!TERMINAL.has(thread.status) && thread.status !== "idle") found.push("run not ended");
  if (thread.waitingForInput) found.push("waiting for input");
  if ((thread.pendingBackgroundTasks?.length ?? 0) > 0) found.push("background tasks");
  if ((thread.openPullRequestCount ?? 0) > 0) found.push("open pull requests");
  if (thread.movedTo) found.push("moved to another machine");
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
  return ["launched", "joined", "left"].some((key) => digest[key].length > 0) || needsTurn(digest);
}

function needsTurn(digest) {
  return ["ended", "changed", "due"].some((key) => digest[key].length > 0)
    || digest.joined.some((item) => !item.blockers.includes("run not ended"))
    || digest.needsYou.some((item) => !item.told)
    || digest.stalePending.some((item) => !item.told);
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
  if (!existsSync(path)) return { version: 1, threads: {}, pending: {}, reminders: {} };
  const hint = `Restore ${path}.bak, or move the file aside: every thread is then reported again and pending launches must be checked by hand.`;
  const saved = readJson(path, hint);
  const ledger = { threads: {}, pending: {}, reminders: {}, ...saved };
  if (!isRecord(saved) || !isLedger(ledger)) throw new Error(`${path} is not a T3 Chief ledger. ${hint}`);
  for (const known of Object.values(ledger.threads)) known.ordinal ??= ordinalOf(known.runId) ?? 0;
  return ledger;
}

function saveLedger(dir, ledger) {
  writeJson(join(dir, "state", "ledger.json"), { version: 1, ...ledger }, { backup: true });
}

function earsPath(dir) {
  return join(dir, "state", "ears.json");
}

function readText(path) {
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

function lockPath(dir) {
  return join(dir, "state", "lock");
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
    if (existsSync(path)) projects[slug] = readJson(path, "Fix or remove it: no project can be trusted to own its group until then.");
  }
  return projects;
}

function chiefRoot() {
  return process.env.T3_CHIEF_HOME ?? join(homedir(), ".t3-chief");
}

function projectTemplate(slug) {
  return `# ${slug}\n\n## Purpose\n\n## Repositories\n\n## Policies\n\nStanding authorization: the Chief may start new top-level threads in this group for work the user asked for, and this project's threads may start subagents.\n\nAuto-settle finished threads: yes\n`;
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

function isEntryPoint(path) {
  try {
    return Boolean(path) && realpathSync(path) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

function isLedger(ledger) {
  const counts = ["ordinal", "position", "itemCount"];
  return isRecord(ledger) && isRecord(ledger.threads) && isRecord(ledger.pending) && isRecord(ledger.reminders)
    && Object.values(ledger.threads).every((known) => isRecord(known) && counts.every((key) => known[key] == null || Number.isInteger(known[key])))
    && Object.values(ledger.pending).every(isRecord);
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
