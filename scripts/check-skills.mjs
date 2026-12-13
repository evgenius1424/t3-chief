import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKILLS_DIR = join(ROOT, "skills");
const REQUIRED_KEYS = ["name", "description"];
const MAX_DESCRIPTION = 1024;

const failures = [...skillFiles(SKILLS_DIR)].flatMap(checkSkill);

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error(`\n${failures.length} skill error(s).`);
  process.exit(1);
}
console.log("All skills are valid.");

function checkSkill(file) {
  const where = relative(ROOT, file);
  const text = readFileSync(file, "utf8");
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return [`${where}: no frontmatter block`];

  const doc = parseDocument(match[1], { strict: true, uniqueKeys: true });
  if (doc.errors.length > 0) return [`${where}: ${doc.errors[0].message.split("\n")[0]}`];

  const data = doc.toJS() ?? {};
  return [
    ...missingKeys(data).map((key) => `${where}: missing \`${key}\``),
    ...nameMismatch(data, file).map((msg) => `${where}: ${msg}`),
    ...descriptionTooLong(data).map((msg) => `${where}: ${msg}`),
    ...brokenLinks(text, file).map((link) => `${where}: broken link \`${link}\``),
  ];
}

function* skillFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* skillFiles(path);
    else if (entry.name === "SKILL.md") yield path;
  }
}

function missingKeys(data) {
  return REQUIRED_KEYS.filter((key) => typeof data[key] !== "string" || data[key].trim() === "");
}

function nameMismatch(data, file) {
  const folder = basename(dirname(file));
  return data.name && data.name !== folder ? [`name \`${data.name}\` differs from folder \`${folder}\``] : [];
}

function descriptionTooLong(data) {
  const length = data.description?.length ?? 0;
  return length > MAX_DESCRIPTION ? [`description is ${length} chars, max ${MAX_DESCRIPTION}`] : [];
}

function brokenLinks(text, file) {
  const links = [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1].split("#")[0]).filter(Boolean);
  return links.filter((link) => !/^[a-z]+:/i.test(link) && !existsSync(join(dirname(file), link)));
}
