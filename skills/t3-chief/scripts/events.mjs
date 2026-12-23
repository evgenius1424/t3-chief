import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { readJsonOr, writeJson } from "./files.mjs";

export const TOKEN_TTL = "24h";
export const CONNECT_TIMEOUT_MS = 5_000;
const PROTOCOL = 2;
const TOKEN_MARGIN_MS = 5 * 60 * 1000;

export async function openThreadStream(stateDir, onThread, onEnd) {
  const { origin } = JSON.parse(readFileSync(join(t3Home(), "userdata", "server-runtime.json"), "utf8"));
  const ticket = await socketTicket(origin, sessionToken(stateDir, origin));
  const url = new URL("/ws", origin.replace(/^http/, "ws"));
  url.searchParams.set("orchestrationProtocol", PROTOCOL);
  url.searchParams.set("wsTicket", ticket);
  const socket = new WebSocket(url);
  return new Promise((resolve, reject) => {
    const fail = (reason) => {
      clearTimeout(timer);
      socket.close();
      reject(new Error(reason));
      onEnd(reason);
    };
    const timer = setTimeout(() => fail("the event stream did not start in time"), CONNECT_TIMEOUT_MS);
    socket.addEventListener("open", () => socket.send(JSON.stringify(subscribeRequest())));
    socket.addEventListener("error", () => fail("the event stream failed"));
    socket.addEventListener("close", ({ code }) => fail(`the event stream closed (${code})`));
    socket.addEventListener("message", ({ data }) => {
      for (const frame of [JSON.parse(data)].flat()) {
        if (frame._tag === "Exit" || frame._tag === "Defect") return fail(`T3 ended the event stream: ${JSON.stringify(frame).slice(0, 200)}`);
        if (frame._tag !== "Chunk") continue;
        socket.send(JSON.stringify({ _tag: "Ack", requestId: frame.requestId }));
        for (const item of frame.values) {
          if (item.kind === "synchronized") {
            clearTimeout(timer);
            resolve({ close: () => socket.close() });
          } else if (item.kind === "thread.updated" || item.kind === "thread.removed") onThread(item);
        }
      }
    });
  });
}

export function mayBeNews(item, project, ledger) {
  if (item.kind === "thread.removed") return item.threadId in ledger.threads;
  const thread = item.thread;
  if (thread.id === project.chiefThreadId || thread.lineage?.relationshipToParent === "subagent") return false;
  const ours = thread.id in ledger.threads || thread.group?.id === project.groupId || Object.keys(ledger.pending).some((id) => thread.title.includes(`[${id}]`));
  return ours && (thread.activeRunId == null || thread.pendingRuntimeRequest != null);
}

export function isIdleChief(item, project) {
  return item.thread?.id === project.chiefThreadId && item.thread.activeRunId == null && item.thread.pendingRuntimeRequest == null;
}

function subscribeRequest() {
  return { _tag: "Request", id: "1", tag: "orchestration.subscribeShell", headers: [], payload: { requestCompletionMarker: true, omitOlderSettled: true, omitIdleSubagents: true } };
}

async function socketTicket(origin, token) {
  const response = await fetch(new URL("/api/auth/websocket-ticket", origin), {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(CONNECT_TIMEOUT_MS),
  });
  if (response.status === 401) throw new Error("T3 refused the listener's session; it was revoked, or T3's data was reset");
  if (!response.ok) throw new Error(`T3 answered ${response.status} to the listener`);
  return (await response.json()).ticket;
}

function sessionToken(stateDir, origin) {
  const path = join(stateDir, "listener.json");
  const saved = readJsonOr(path, null);
  if (saved?.origin === origin && Date.parse(saved.expiresAt) - Date.now() > TOKEN_MARGIN_MS) return saved.token;
  const issued = JSON.parse(execFileSync(
    process.env.T3_BIN ?? "t3",
    ["auth", "session", "issue", "--scope", "orchestration:read", "--ttl", TOKEN_TTL, "--label", "T3 Chief listener", "--json"],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: CONNECT_TIMEOUT_MS },
  ));
  writeJson(path, { origin, token: issued.token, expiresAt: issued.expiresAt }, { mode: 0o600 });
  return issued.token;
}

function t3Home() {
  return process.env.T3CODE_HOME || join(homedir(), ".t3");
}
