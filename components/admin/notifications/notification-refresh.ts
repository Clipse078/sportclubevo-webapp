import { NOTIFICATIONS_CHANGED, externalNotificationInvalidation } from "./notification-read-state";

/** Refresh on return even if the browser cannot share invalidations across tabs. */
export function watchNotificationSummary(refresh: () => Promise<void>, periodic: boolean) {
  let timer: number | undefined;
  let channel: BroadcastChannel | undefined;
  let stopped = false;
  let running = false;
  let dirty = false;

  const visible = () => !stopped && !document.hidden && navigator.onLine !== false;
  const schedule = (delay: number, poll = false) => {
    window.clearTimeout(timer);
    if (visible()) timer = window.setTimeout(() => { if (!poll || document.hasFocus()) void run(); }, delay);
  };
  const run = async () => {
    if (!visible()) return;
    if (running) { dirty = true; return; }
    running = true;
    try { await refresh(); }
    finally {
      running = false;
      if (dirty) { dirty = false; schedule(100); }
      else if (periodic && document.hasFocus()) schedule(30_000, true);
    }
  };
  const invalidate = () => schedule(100);
  const pause = () => window.clearTimeout(timer);
  const onMessage = (event: MessageEvent) => {
    if (externalNotificationInvalidation(event.data) === "summary") invalidate();
  };
  try {
    channel = new BroadcastChannel(NOTIFICATIONS_CHANGED);
    channel.addEventListener("message", onMessage);
  } catch { /* focus and reconnect still work */ }
  document.addEventListener("visibilitychange", invalidate);
  window.addEventListener("focus", invalidate);
  window.addEventListener("online", invalidate);
  window.addEventListener("offline", pause);
  window.addEventListener("blur", pause);
  window.addEventListener(NOTIFICATIONS_CHANGED, invalidate);
  if (periodic && document.hasFocus()) schedule(30_000, true);
  return () => {
    stopped = true;
    pause();
    channel?.close();
    document.removeEventListener("visibilitychange", invalidate);
    window.removeEventListener("focus", invalidate);
    window.removeEventListener("online", invalidate);
    window.removeEventListener("offline", pause);
    window.removeEventListener("blur", pause);
    window.removeEventListener(NOTIFICATIONS_CHANGED, invalidate);
  };
}

/** Full inbox listens only to external tab invalidation, not its own saves.
 * Hidden/offline tabs retain a dirty bit until visible and connected. No poll. */
export function watchInboxInvalidation(refresh: () => void) {
  let channel: BroadcastChannel | undefined;
  let timer: number | undefined;
  let dirty = false;
  let stopped = false;
  const flush = () => {
    window.clearTimeout(timer);
    if (!dirty || stopped || document.hidden || navigator.onLine === false) return;
    timer = window.setTimeout(() => {
      if (stopped || document.hidden || navigator.onLine === false) return;
      dirty = false;
      refresh();
    }, 100);
  };
  const onMessage = (event: MessageEvent) => {
    if (!externalNotificationInvalidation(event.data)) return;
    dirty = true;
    flush();
  };
  try {
    channel = new BroadcastChannel(NOTIFICATIONS_CHANGED);
    channel.addEventListener("message", onMessage);
  } catch { /* no extra requests if cross-tab channel is unavailable */ }
  document.addEventListener("visibilitychange", flush);
  window.addEventListener("focus", flush);
  window.addEventListener("online", flush);
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    channel?.close();
    document.removeEventListener("visibilitychange", flush);
    window.removeEventListener("focus", flush);
    window.removeEventListener("online", flush);
  };
}
