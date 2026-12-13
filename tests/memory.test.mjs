import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { lintMemory } from "../skills/t3-chief/scripts/chief.mjs";

test("a user-only entry must cite the user's message by position, not just mention the user", () => {
  assert.deepEqual(lint([
    "- 2026-12-13 decision: Use teal. (source: t3://b #4, user)",
    "- 2026-12-13 decision: Use teal everywhere. (source: t3://b report quoting the user)",
    "- 2026-12-13 preference: Short replies. (source: t3://b, user)",
  ]), [
    "page.md:2: a decision must cite the user's own message: (source: <thread> #<position>, user)",
    "page.md:3: a preference must cite the user's own message: (source: <thread> #<position>, user)",
  ]);
});

test("reprocessing the same message cannot add the same entry twice", () => {
  assert.deepEqual(lint([
    "- 2026-12-13 decision: Use teal. (source: t3://b #4, user)",
    "- 2026-12-13 finding: Contrast passes. (source: t3://b report)",
    "- 2026-12-13 decision: Use teal. (source: t3://b #4, user)",
  ]), ["page.md:3: duplicate of line 1"]);
});

test("a superseding entry must point at an earlier entry on the same page", () => {
  assert.deepEqual(lint([
    "- 2026-12-13 decision: Use teal. (source: t3://b #4, user)",
    "- 2026-12-20 decision: Use red. Supersedes 2026-12-13. (source: t3://b #9, user)",
    "- 2026-12-21 decision: Use blue. Supersedes 2026-12-01. (source: t3://b #12, user)",
    "- 2026-12-10 decision: Use green. Supersedes 2026-12-13. (source: t3://b #2, user)",
  ]), [
    "page.md:3: supersedes 2026-12-01, but no earlier entry on this page has that date",
    "page.md:4: supersedes 2026-12-13, but no earlier entry on this page has that date",
  ]);
});

function lint(lines) {
  const dir = mkdtempSync(join(tmpdir(), "memory-"));
  writeFileSync(join(dir, "index.md"), "- [Page](page.md)\n");
  writeFileSync(join(dir, "page.md"), `${lines.join("\n")}\n`);
  return lintMemory(dir);
}
