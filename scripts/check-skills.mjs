import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKILLS_DIR = join(ROOT, "skills");
const REQUIRED_KEYS = ["name", "description"];
const KNOWN_KEYS = ["name", "description", "license", "allowed-tools", "metadata", "argument-hint", "disable-model-invocation", "user-invocable"];
const MAX_DESCRIPTION = 1024;
const MAX_SKILL_LINES = 120;

const failures = readdirSync(SKILLS_DIR)
  .map((name) => join(SKILLS_DIR, name))
  .filter((path) => statSync(path).isDirectory())
  .flatMap(checkSkillDir);

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${failures.length} skill error(s).`);
  process.exit(1);
}
console.log("All skills are valid.");

function checkSkillDir(dir) {
  const file = join(dir, "SKILL.md");
  if (!existsSync(file)) return [`${relative(ROOT, dir)}: no SKILL.md`];
  return [...checkSkill(file), ...markdownFiles(dir).flatMap(checkLinks)];
}

function checkSkill(file) {
  const where = relative(ROOT, file);
  const text = readFileSync(file, "utf8");
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return [`${where}: no frontmatter block`];

  const doc = parseDocument(match[1], { strict: true, uniqueKeys: true });
  if (doc.errors.length > 0) return [`${where}: ${doc.errors[0].message.split("\n")[0]}`];

  const data = doc.toJS() ?? {};
  return [
    ...REQUIRED_KEYS.filter((key) => typeof data[key] !== "string" || data[key].trim() === "").map((key) => `missing \`${key}\``),
    ...Object.keys(data).filter((key) => !KNOWN_KEYS.includes(key)).map((key) => `unknown frontmatter key \`${key}\``),
    ...nameMismatch(data, file),
    ...descriptionProblems(data),
    ...(text.split("\n").length > MAX_SKILL_LINES ? [`over ${MAX_SKILL_LINES} lines; move reference material behind a link`] : []),
  ].map((problem) => `${where}: ${problem}`);
}

function checkLinks(file) {
  const where = relative(ROOT, file);
  const text = readFileSync(file, "utf8");
  return [...text.matchAll(/\]\(([^)\s]+)\)/g)]
    .map((m) => m[1])
    .filter((link) => !/^[a-z]+:/i.test(link))
    .flatMap((link) => {
      const [path, anchor] = link.split("#");
      const target = path ? join(dirname(file), path) : file;
      if (!existsSync(target)) return [`${where}: broken link \`${link}\``];
      if (anchor && !anchors(target).includes(anchor)) return [`${where}: missing anchor \`${link}\``];
      return [];
    });
}

function nameMismatch(data, file) {
  const folder = basename(dirname(file));
  return data.name && data.name !== folder ? [`name \`${data.name}\` differs from folder \`${folder}\``] : [];
}

function descriptionProblems(data) {
  const description = data.description ?? "";
  return [
    ...(description.length > MAX_DESCRIPTION ? [`description is ${description.length} chars, max ${MAX_DESCRIPTION}`] : []),
    ...(description && !/\bUse when\b/.test(description) ? ["description should say when to use the skill (\"Use when ...\")"] : []),
  ];
}

function markdownFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(path);
    return entry.name.endsWith(".md") ? [path] : [];
  });
}

function anchors(file) {
  if (!file.endsWith(".md") || statSync(file).isDirectory()) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => /^#{1,6} /.test(line))
    .map((line) => line.replace(/^#+ /, "").trim().toLowerCase().replace(/[^\w\- ]/g, "").replace(/ /g, "-"));
}
