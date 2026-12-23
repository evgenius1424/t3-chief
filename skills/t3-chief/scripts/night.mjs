import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { sections } from "./brief.mjs";
import { git, readJsonOr, withLock, writeJson } from "./files.mjs";
import { MAX_INDEX_LINES, lessonsIn, lintHome, userEntries } from "./memory.mjs";

export const BRANCH = "night";
export const NOTE_PREFIX = "Night: ";
export const TRIAL_DAYS = 14;
export const STALE_FACT_DAYS = 30;
export const NIGHT_PATHS = [/^memory\/.+\.md$/, /^playbook\.md$/, /^retros\/.+\.md$/];
const DAY_MS = 24 * 60 * 60 * 1000;

export function startNight(home, threads, now) {
  return withLock(lockPath(home), () => {
    const last = readNight(home);
    const seen = last.items ?? {};
    const review = threads.filter((thread) => (thread.itemCount ?? 0) > (seen[thread.threadId] ?? 0));
    const changes = git(home, "log", "--no-merges", "--invert-grep", `--grep=^${NOTE_PREFIX}`, "--format=%h %ad %s", "--date=short", ...(last.at ? [`--since=${last.at}`] : ["-30"])).trim();
    if (last.at && review.length === 0 && !changes) return null;
    if (git(home, "status", "--porcelain", "--", "memory", "playbook.md", "retros").trim()) throw new Error("memory has uncommitted changes: commit them first");
    clear(home);
    git(home, "worktree", "add", "-q", "-B", BRANCH, treePath(home), "HEAD");
    writeJson(nightPath(home), { ...last, open: { at: new Date(now).toISOString(), items: Object.fromEntries(threads.map((thread) => [thread.threadId, thread.itemCount ?? 0])) } });
    return packet(home, review, changes, last.at, now);
  });
}

export function finishNight(home, note) {
  return withLock(lockPath(home), () => {
    const state = readNight(home);
    const tree = treePath(home);
    if (!state.open || !existsSync(tree)) throw new Error("no night is open: run night start first");
    git(tree, "add", "-A");
    if (git(tree, "status", "--porcelain").trim()) git(tree, "commit", "-q", "-m", `${NOTE_PREFIX}${note}`);
    const base = git(home, "merge-base", "HEAD", BRANCH).trim();
    const changed = git(home, "diff", "--name-only", "--no-renames", base, BRANCH).split("\n").filter(Boolean);
    const problems = checkNight({ changed, before: pagesAt(home, base), after: pagesAt(home, BRANCH), lint: newProblems(lintHome(home), lintHome(tree)) });
    if (problems.length > 0) return { problems };
    let merge = null;
    if (changed.length > 0) {
      mergeNight(home, note);
      merge = git(home, "rev-parse", "HEAD").trim();
    }
    clear(home);
    writeJson(nightPath(home), { at: state.open.at, items: state.open.items, merge, note });
    return { problems: [], merge, changed };
  });
}

export function dropNight(home) {
  withLock(lockPath(home), () => {
    clear(home);
    const { open, ...kept } = readNight(home);
    writeJson(nightPath(home), kept);
  });
}

export function undoNight(home) {
  return withLock(lockPath(home), () => {
    const { merge, ...state } = readNight(home);
    if (!merge) throw new Error("the last night changed nothing, or was already undone");
    try {
      git(home, "revert", "--no-edit", "-m", "1", merge);
    } catch (error) {
      attempt(() => git(home, "revert", "--abort"));
      throw new Error(`cannot undo ${merge.slice(0, 7)} cleanly, later edits touch the same lines: ${firstLine(error)}`);
    }
    writeJson(nightPath(home), { ...state, merge: null });
    return merge;
  });
}

export function checkNight({ changed, before, after, lint }) {
  const problems = [...lint];
  for (const path of changed) {
    if (!NIGHT_PATHS.some((allowed) => allowed.test(path))) problems.push(`${path}: the night shift may change only memory/, playbook.md and retros/`);
  }
  const had = Object.values(before).flatMap(userEntries);
  const has = Object.values(after).flatMap(userEntries);
  for (const entry of missing(had, has)) problems.push(`lost the user's own entry: ${entry}`);
  for (const entry of missing(has, had)) problems.push(`added or reworded an entry only the user can make: ${entry}`);
  const indexLines = (after["memory/index.md"] ?? "").split("\n").filter((line) => line.trim()).length;
  if (indexLines > MAX_INDEX_LINES) problems.push(`memory/index.md: ${indexLines} lines, max ${MAX_INDEX_LINES}; merge pages or shorten`);
  return problems;
}

export function frictionTrend(text, now) {
  const counts = {};
  for (const [, date, kind] of text.matchAll(/^- (\d{4}-\d{2}-\d{2}) ([a-z-]+):/gm)) {
    const age = now - Date.parse(date);
    if (Number.isNaN(age) || age >= 2 * TRIAL_DAYS * DAY_MS) continue;
    counts[kind] ??= { recent: 0, before: 0 };
    counts[kind][age < TRIAL_DAYS * DAY_MS ? "recent" : "before"]++;
  }
  return counts;
}

export function readNight(home) {
  return readJsonOr(nightPath(home), {});
}

function packet(home, review, changes, since, now) {
  const trend = Object.entries(frictionTrend(readText(home, "retros/friction.md"), now));
  const trials = lessonsIn(readText(home, "playbook.md")).filter((lesson) => lesson.state === "trial");
  const pages = pagesAt(home, "HEAD");
  const facts = Object.entries(pages).flatMap(([path, text]) => [...text.matchAll(/^- (\d{4}-\d{2}-\d{2}) code-fact:.*$/gm)].filter(([, date]) => now - Date.parse(date) > STALE_FACT_DAYS * DAY_MS).map(([line]) => `${path}: ${line}`));
  return sections([
    ["Work here", `${treePath(home)}\nEdit only memory/, playbook.md and retros/ in that folder.`],
    ["Since", since ?? "the beginning: this is the first night"],
    ["Threads with new items", review.map((thread) => `- [${thread.title}](${thread.link}) · ${thread.status} · ${thread.threadId}`).join("\n")],
    ["Memory commits", changes],
    [`Friction, last ${TRIAL_DAYS} days and the ${TRIAL_DAYS} before`, trend.map(([kind, { recent, before }]) => `- ${kind}: ${recent} (was ${before})`).join("\n")],
    ["Lessons on trial", trials.map((lesson) => `- ${lesson.date}${now - Date.parse(lesson.date) > TRIAL_DAYS * DAY_MS ? " DECIDE NOW" : ""}: ${lesson.rule} (because: ${lesson.because})`).join("\n")],
    [`Code facts older than ${STALE_FACT_DAYS} days`, facts.join("\n")],
    ["Lint", lintHome(home).join("\n")],
  ]);
}

function mergeNight(home, note) {
  try {
    git(home, "merge", "-q", "--no-ff", "-m", `Night shift: ${note}`, BRANCH);
  } catch (error) {
    attempt(() => git(home, "merge", "--abort"));
    throw new Error(`memory changed during the night and does not merge: ${firstLine(error)}. Run night drop and leave it for the next night`);
  }
}

function newProblems(before, after) {
  const known = new Set(before.map(unnumbered));
  return after.filter((problem) => !known.has(unnumbered(problem)));
}

function unnumbered(problem) {
  return problem.replace(/^(\S+?):\d+:/, "$1:");
}

function missing(from, to) {
  const counts = new Map();
  for (const entry of to) counts.set(entry, (counts.get(entry) ?? 0) + 1);
  return [...new Set(from)].filter((entry) => !counts.has(entry));
}

function pagesAt(home, ref) {
  const paths = git(home, "ls-tree", "-r", "--name-only", ref, "memory/").split("\n").filter((path) => path.endsWith(".md"));
  return Object.fromEntries(paths.map((path) => [path, git(home, "show", `${ref}:${path}`)]));
}

function clear(home) {
  attempt(() => git(home, "worktree", "remove", "--force", treePath(home)));
  rmSync(treePath(home), { recursive: true, force: true });
  git(home, "worktree", "prune");
  attempt(() => git(home, "branch", "-q", "-D", BRANCH));
}

function attempt(action) {
  try {
    action();
  } catch {}
}

function firstLine(error) {
  return String(error.stderr || error.message).trim().split("\n")[0];
}

function readText(home, path) {
  return existsSync(join(home, path)) ? readFileSync(join(home, path), "utf8") : "";
}

function lockPath(home) {
  return join(home, "state", "night.lock");
}

function nightPath(home) {
  return join(home, "state", "night.json");
}

function treePath(home) {
  return join(home, "state", "night");
}
