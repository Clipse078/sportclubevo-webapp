import { NOTIFICATIONS_CHANGED } from "./notification-read-state";

/** Refresh on return even if the browser cannot share invalidations across tabs. */
export function watchNotificationSummary(refresh: () => Promise<void>, periodic: boolean) {
  let timer: number | undefined;
  let timerKind: "poll" | "invalidate" | undefined;
  let channel: BroadcastChannel | undefined;
  let stopped = false;
  let running = false;
  let dirty = false;

  const visible = () => !stopped && !document.hidden && navigator.onLine !== false;
  const pause = () => {
    window.clearTimeout(timer);
    timer = undefined;
    timerKind = undefined;
  };
  const schedule = (delay: number, poll = false) => {
    if (!visible()) { pause(); return; }
    // Keep the first invalidation's deadline even during a continuous burst.
    // It also takes precedence over the optional periodic badge refresh.
    if (timerKind === "invalidate") return;
    pause();
    timerKind = poll ? "poll" : "invalidate";
    timer = window.setTimeout(() => {
      timer = undefined;
      timerKind = undefined;
      if (!poll || document.hasFocus()) void run();
    }, delay);
  };
  const run = async () => {
    if (!visible()) return;
    if (running) { dirty = true; return; }
    running = true;
    try { await refresh(); }
    catch { /* A failed fetch must not break future refreshes. The consumer owns error presentation. */ }
    finally {
      running = false;
      if (dirty) { dirty = false; schedule(100); }
      else if (periodic && document.hasFocus()) schedule(30_000, true);
    }
  };
  const invalidate = () => {
    if (!visible()) { pause(); return; }
    if (running) { dirty = true; return; }
    schedule(100);
  };
  const onMessage = (event: MessageEvent) => {
    if (event.data === "invalidate") invalidate();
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
