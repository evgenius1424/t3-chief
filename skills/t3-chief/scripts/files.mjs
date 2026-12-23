import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { dirname, join } from "node:path";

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

export function readJson(path, hint = "") {
  const text = readFileSync(path, "utf8");
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${path} is not valid JSON (${error.message}). ${hint}`.trim());
  }
}

export function readJsonOr(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

export function writeJson(path, value, { backup = false, mode = 0o666 } = {}) {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.${process.pid}.tmp`;
  const fd = openSync(temp, "w", mode);
  try {
    writeSync(fd, `${JSON.stringify(value, null, 2)}\n`);
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  if (backup && existsSync(path)) copyFileSync(path, `${path}.bak`);
  renameSync(temp, path);
}

export function writeIfMissing(path, text) {
  if (!existsSync(path)) writeFileSync(path, text);
}

export function commit(dir, message) {
  try {
    if (!existsSync(join(dir, ".git"))) git(dir, "init", "-q");
    git(dir, "add", "-A");
    if (git(dir, "status", "--porcelain").trim() === "") return;
    git(dir, "commit", "-q", "-m", message);
  } catch (error) {
    console.error(`git: ${error.message.split("\n")[0]}`);
  }
}

export function git(dir, ...args) {
  return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

export function shellQuote(word) {
  return `'${word.replaceAll("'", `'\\''`)}'`;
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

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}
