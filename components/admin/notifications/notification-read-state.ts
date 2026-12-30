export const NOTIFICATIONS_CHANGED = "sce:notifications-changed";
let tabToken: string | undefined;
export function notificationTabToken() {
  // Ephemeral, non-identifying token; never persisted or used for authorization.
  return tabToken ??= globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
}
export function externalNotificationInvalidation(data: unknown): "summary" | "inbox" | null {
  // Older open tabs sent an invalidation string, so retain compatibility.
  if (data === "invalidate") return "summary";
  if (!data || typeof data !== "object") return null;
  const message = data as { kind?: unknown; source?: unknown };
  if (typeof message.source !== "string" || message.source === notificationTabToken()) return null;
  return message.kind === "summary" || message.kind === "inbox" ? message.kind : null;
}

export async function updateNotificationReadState(change?: { id: string; read: boolean }) {
  const response = change
    ? await fetch(`/api/notifications/${encodeURIComponent(change.id)}/read`, {
        method: "PATCH",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ read: change.read }),
      })
    : await fetch("/api/notifications/mark-all-read", { method: "POST" });
  if (!response.ok || response.redirected) throw new Error("Notification update failed");
  const result = change ? await response.json().catch(() => null) : null;
  notifyInboxChanged();
  return result && typeof result.updatedAt === "string" &&
    (result.readAt === null || typeof result.readAt === "string")
    ? { readAt: result.readAt as string | null, updatedAt: result.updatedAt as string } : null;
}

export async function updateNotificationSnooze(id: string, duration: "hour" | "day" | "clear") {
  const response = await fetch(`/api/notifications/${encodeURIComponent(id)}/snooze`, {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ duration }),
  });
  if (!response.ok || response.redirected) throw new Error("Notification update failed");
  notifyInboxChanged();
}

export function notifyInboxChanged(kind: "summary" | "inbox" = "summary") {
  if (kind === "summary") window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
  // Broadcast invalidation only. Each tab resolves its own authenticated count.
  try {
    const channel = new BroadcastChannel(NOTIFICATIONS_CHANGED);
    try { channel.postMessage({ kind, source: notificationTabToken() }); } finally { channel.close(); }
  } catch { /* unavailable in some embedded browsers */ }
}
