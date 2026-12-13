import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readlinkSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const REPO = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const SCRIPT = join(REPO, "scripts", "install.sh");

test("copy install is idempotent and leaves no backups of its own copies", () => {
  const { claude, run } = sandbox();
  run();
  run();
  assert.deepEqual(entries(claude), ["t3-chief", "t3-chief-thread"]);
  assert.ok(existsSync(join(claude, "t3-chief", "scripts", "chief.mjs")));
});

test("a foreign skill or symlink with the same name is backed up, never deleted", () => {
  const { claude, run } = sandbox();
  mkdirSync(join(claude, "t3-chief"), { recursive: true });
  writeFileSync(join(claude, "t3-chief", "SKILL.md"), "mine");
  symlinkSync("/somewhere/else", join(claude, "t3-chief-thread"));
  run();
  const names = entries(claude);
  assert.equal(names.filter((n) => n.startsWith("t3-chief.bak.")).length, 1);
  assert.equal(names.filter((n) => n.startsWith("t3-chief-thread.bak.")).length, 1);
});

test("link mode points into the repo and uninstall removes only owned installs", () => {
  const { claude, agents, run } = sandbox();
  run("--link");
  assert.equal(readlinkSync(join(claude, "t3-chief")), join(REPO, "skills", "t3-chief"));
  mkdirSync(join(agents, "unrelated"));
  run("--uninstall");
  assert.deepEqual(entries(claude), []);
  assert.deepEqual(entries(agents), ["unrelated"]);
  assert.ok(lstatSync(join(agents, "unrelated")).isDirectory());
});

function sandbox() {
  const root = mkdtempSync(join(tmpdir(), "install-"));
  const claude = join(root, "claude");
  const agents = join(root, "agents");
  mkdirSync(claude);
  mkdirSync(agents);
  const env = { ...process.env, CLAUDE_SKILLS_DIR: claude, AGENTS_SKILLS_DIR: agents };
  const run = (...args) => execFileSync("bash", [SCRIPT, ...args], { env, stdio: "pipe" });
  return { claude, agents, run };
}

function entries(dir) {
  return readdirSync(dir).sort();
}
