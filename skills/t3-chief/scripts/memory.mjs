import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";

export const ENTRY_KINDS = ["preference", "instruction", "decision", "finding", "experiment", "code-fact", "hypothesis", "reference"];
export const USER_ONLY_KINDS = ["preference", "instruction", "decision"];
export const LESSON_STATES = ["trial", "kept"];
export const MAX_LESSONS = 15;
export const MAX_INDEX_LINES = 60;
export const MAX_NOW_LINES = 40;

export function lintHome(home) {
  return [...lintMemory(join(home, "memory")), ...lintPlaybook(readOr(join(home, "playbook.md"))), ...lintNow(readOr(join(home, "now.md")))];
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

export function lintPlaybook(text) {
  const problems = [];
  const lessons = lessonsIn(text);
  for (const [i, line] of text.split("\n").entries()) {
    if (!line.startsWith("- ")) continue;
    const lesson = parseLesson(line);
    const where = `playbook.md:${i + 1}`;
    if (!lesson) problems.push(`${where}: a lesson is "- <date> trial|kept: <rule> (because: <evidence>)"`);
    else if (!LESSON_STATES.includes(lesson.state)) problems.push(`${where}: unknown state "${lesson.state}"`);
    else if (Number.isNaN(Date.parse(lesson.date))) problems.push(`${where}: invalid date ${lesson.date}`);
  }
  if (lessons.length > MAX_LESSONS) problems.push(`playbook.md: ${lessons.length} lessons, max ${MAX_LESSONS}; retire the weakest`);
  return problems;
}

export function lessonsIn(text) {
  return text.split("\n").map(parseLesson).filter(Boolean);
}

export function userEntries(text) {
  return text.split("\n").map(normal).filter((line) => USER_ONLY_KINDS.includes(line.match(/^- \d{4}-\d{2}-\d{2} ([a-z-]+):/)?.[1]));
}

function lintNow(text) {
  const lines = text.split("\n").filter((line) => line.trim()).length;
  return lines > MAX_NOW_LINES ? [`now.md: ${lines} lines, max ${MAX_NOW_LINES}; move what is settled into memory pages`] : [];
}

function parseLesson(line) {
  const match = line.match(/^- (\d{4}-\d{2}-\d{2}) ([a-z]+): (.+) \(because: (.+)\)\s*$/);
  return match ? { date: match[1], state: match[2], rule: match[3], because: match[4] } : null;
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
    const key = normal(line);
    if (seen.has(key)) problems.push(`${where}: duplicate of line ${seen.get(key)}`);
    else seen.set(key, i + 1);
    for (const [, target] of line.matchAll(/Supersedes (\d{4}-\d{2}-\d{2})/g)) {
      if (!(target < date && dates.includes(target))) problems.push(`${where}: supersedes ${target}, but no earlier entry on this page has that date`);
    }
    dates.push(date);
  });
  return problems;
}

function markdownLinks(text) {
  return [...text.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g)].map((m) => m[1]).filter((link) => !/^[a-z]+:/i.test(link));
}

function normal(line) {
  return line.trim().replace(/\s+/g, " ");
}

function readOr(path, fallback = "") {
  return existsSync(path) ? readFileSync(path, "utf8") : fallback;
}
