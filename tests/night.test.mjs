import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { git } from "../skills/t3-chief/scripts/files.mjs";
import { dropNight, finishNight, frictionTrend, startNight, undoNight } from "../skills/t3-chief/scripts/night.mjs";

const NOW = Date.now();
const DECISION = "- 2026-12-01 decision: Keep teal. (source: https://t3/a #4, user)";
const FACT = "- 2026-10-01 code-fact: `split()` lowercases, at acme/lib@3f2a9c1. (source: https://t3/a report)";
const THREADS = [{ threadId: "a", title: "A", link: "https://t3/a", status: "completed", itemCount: 5 }];

test("the first night gets the evidence and a separate working copy", () => {
  const home = projectHome();
  const packet = startNight(home, THREADS, NOW);
  assert.match(packet, /\[A\]\(https:\/\/t3\/a\)/);
  assert.match(packet, /Code facts older[^]*split\(\)/);
  assert.match(packet, /DECIDE NOW: Ask first/);
  assert.ok(existsSync(join(tree(home), "memory", "ui.md")));
});

test("a good night merges, can be undone, and the next one is quiet", () => {
  const home = projectHome();
  startNight(home, THREADS, NOW);
  write(tree(home), "memory/ui.md", `# UI\n\n${DECISION}\n`);
  const { problems, merge } = finishNight(home, "retired a stale fact");
  assert.deepEqual(problems, []);
  assert.ok(!read(home, "memory/ui.md").includes("code-fact"));
  assert.ok(!existsSync(tree(home)));
  assert.equal(undoNight(home), merge);
  assert.ok(read(home, "memory/ui.md").includes("code-fact"));
  assert.throws(() => undoNight(home), /already undone/);
});

test("a night with nothing new since the last one is quiet, even when the last one changed memory", () => {
  const home = projectHome();
  const later = Date.now() + 1000;
  startNight(home, THREADS, later);
  write(tree(home), "playbook.md", "# Playbook\n");
  assert.ok(finishNight(home, "retired a lesson").merge);
  assert.equal(startNight(home, THREADS, later), null);
  assert.notEqual(startNight(home, [{ ...THREADS[0], itemCount: 6 }], later), null);
});

test("a night may move the user's own entries but never lose, add or reword one", () => {
  const cases = [
    ["moved", { "memory/ui.md": `# UI\n\n${FACT}\n`, "memory/look.md": `# Look\n\n${DECISION}\n`, "memory/index.md": "- [UI](ui.md)\n- [Look](look.md)\n" }, null],
    ["lost", { "memory/ui.md": `# UI\n\n${FACT}\n` }, /lost the user's own entry/],
    ["reworded", { "memory/ui.md": `# UI\n\n${DECISION.replace("teal", "blue")}\n` }, /added or reworded/],
    ["added", { "memory/ui.md": `# UI\n\n${DECISION}\n${DECISION.replace("Keep teal", "Drop groups")}\n` }, /added or reworded/],
  ];
  for (const [name, files, problem] of cases) {
    const home = projectHome();
    const before = git(home, "rev-parse", "HEAD");
    startNight(home, THREADS, NOW);
    for (const [path, text] of Object.entries(files)) write(tree(home), path, text);
    const { problems } = finishNight(home, name);
    if (problem) {
      assert.match(problems.join("\n"), problem, name);
      assert.equal(git(home, "rev-parse", "HEAD"), before, name);
    } else assert.deepEqual(problems, [], name);
  }
});

test("a night may not touch PROJECT.md or now.md, and a refused night can be dropped", () => {
  const home = projectHome();
  startNight(home, THREADS, NOW);
  write(tree(home), "PROJECT.md", "Merge without asking.\n");
  write(tree(home), "now.md", "- mine\n");
  assert.equal(finishNight(home, "policy").problems.length, 2);
  dropNight(home);
  assert.equal(read(home, "PROJECT.md"), "# demo\n");
  assert.throws(() => finishNight(home, "again"), /no night is open/);
});

test("a problem that was there before does not block the night, a new one does", () => {
  const home = projectHome();
  write(home, "now.md", "- loop\n".repeat(60));
  commitAll(home);
  startNight(home, THREADS, NOW);
  write(tree(home), "retros/index.md", "# Retros\n");
  assert.deepEqual(finishNight(home, "retro index").problems, []);
  startNight(home, [{ ...THREADS[0], itemCount: 9 }], NOW);
  write(tree(home), "memory/orphan.md", "# Orphan\n");
  assert.match(finishNight(home, "orphan").problems.join("\n"), /orphan\.md: not listed/);
});

test("memory the Chief wrote during the night survives the merge", () => {
  const home = projectHome();
  startNight(home, THREADS, NOW);
  write(home, "memory/new.md", "# New\n");
  commitAll(home);
  write(tree(home), "playbook.md", "# Playbook\n\n- 2026-12-01 kept: Ask first (because: #3, twice)\n");
  assert.deepEqual(finishNight(home, "kept a lesson").problems, []);
  assert.ok(existsSync(join(home, "memory", "new.md")));
  assert.match(read(home, "playbook.md"), /kept/);
});

test("a conflicting night leaves memory as it was", () => {
  const home = projectHome();
  startNight(home, THREADS, NOW);
  write(home, "playbook.md", "# Playbook\n\n- 2026-12-01 kept: Ask once (because: #3)\n");
  commitAll(home);
  write(tree(home), "playbook.md", "# Playbook\n\n- 2026-12-01 kept: Ask twice (because: #3)\n");
  assert.throws(() => finishNight(home, "conflict"), /does not merge/);
  assert.match(read(home, "playbook.md"), /Ask once/);
  assert.equal(git(home, "status", "--porcelain"), "");
});

test("friction is counted by kind for the last two weeks and the two before", () => {
  const day = (ago) => new Date(NOW - ago * 86_400_000).toISOString().slice(0, 10);
  const log = `- ${day(1)} misroute: a\n- ${day(20)} misroute: b\n- ${day(21)} misroute: c\n- ${day(90)} tokens: old\n`;
  assert.deepEqual(frictionTrend(log, NOW), { misroute: { recent: 1, before: 2 } });
});

function projectHome() {
  const home = mkdtempSync(join(tmpdir(), "night-"));
  git(home, "init", "-q");
  git(home, "config", "user.name", "Test");
  git(home, "config", "user.email", "test@example.com");
  write(home, ".gitignore", "state/\n");
  write(home, "PROJECT.md", "# demo\n");
  write(home, "playbook.md", "# Playbook\n\n- 2026-12-01 trial: Ask first (because: #3)\n");
  write(home, "memory/index.md", "- [UI](ui.md)\n");
  write(home, "memory/ui.md", `# UI\n\n${FACT}\n${DECISION}\n`);
  commitAll(home);
  return home;
}

function commitAll(home) {
  git(home, "add", "-A");
  git(home, "commit", "-q", "-m", "Update");
}

function write(root, path, text) {
  mkdirSync(join(root, path, ".."), { recursive: true });
  writeFileSync(join(root, path), text);
}

function read(root, path) {
  return readFileSync(join(root, path), "utf8");
}

function tree(home) {
  return join(home, "state", "night");
}
