export const BUCKETS = ["Waiting on you", "Ready for review", "Working", "Idle", "Snoozed"];
export const EARS_STALE_MS = 5 * 60 * 1000;

export function bucketOf(thread, isQuiet) {
  if (thread.waitingForInput) return "Waiting on you";
  if (thread.settled) return "Settled";
  if (!isQuiet(thread) || (thread.pendingBackgroundTasks?.length ?? 0) > 0) return "Working";
  if (["failed", "interrupted"].includes(thread.status)) return "Waiting on you";
  if ((thread.openPullRequestCount ?? 0) > 0) return "Ready for review";
  return thread.snoozed ? "Snoozed" : "Idle";
}

export function board(threads, ledger, isQuiet) {
  const groups = Map.groupBy(threads, (thread) => bucketOf(thread, isQuiet));
  const lines = BUCKETS.filter((name) => groups.has(name)).flatMap((name) => [`**${name}**`, ...groups.get(name).map((thread) => row(thread, ledger))]);
  const settled = groups.get("Settled")?.length ?? 0;
  if (settled > 0) lines.push(`Settled: ${settled}`);
  return lines.length > 0 ? lines.join("\n") : "No threads.";
}

export function ears(heartbeat, now) {
  if (!heartbeat) return "OFF: the gated schedule has never run";
  const age = now - Date.parse(heartbeat.at);
  if (age > EARS_STALE_MS) return `OFF: the gated schedule last ran ${ago(age)}`;
  if (heartbeat.mode === "broken") return `OFF: the listener fails: ${heartbeat.reason}`;
  return heartbeat.mode === "events" ? "on, live events" : `on, but only once a minute: ${heartbeat.reason}`;
}

export function news(digest) {
  const kept = Object.entries(digest).filter(([key, value]) => key !== "chiefThreadId" && (!Array.isArray(value) || value.length > 0));
  return JSON.stringify(Object.fromEntries(kept));
}

export function sections(parts) {
  return parts.filter(([, body]) => body?.trim()).map(([title, body]) => `## ${title}\n${body.trim()}`).join("\n\n");
}

export function ago(ms) {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 90) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

function row(thread, ledger) {
  const ref = ledger.threads[thread.threadId]?.ref;
  return `- ${ref ? `#${ref} ` : ""}[${thread.title}](${thread.link}) · ${thread.status}`;
}
