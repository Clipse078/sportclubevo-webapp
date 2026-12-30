"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const channel = "sce-access-refresh-v1";
const localRefreshEvent = "sce:request-access-refresh";

/** Coalesce an inbox invalidation with the shell\'s existing resume refresh.\n * Returns false when this route has no mounted shell listener. */
export function requestAccessRefresh(): boolean {
  return !window.dispatchEvent(new Event(localRefreshEvent, { cancelable: true }));
}

// Send an invalidation signal only. Never put user IDs, tenant IDs or rights
// in browser storage. The server determines the receiving tab's live access.
export function notifyAccessChange() {
  try {
    const sender = new BroadcastChannel(channel);
    sender.postMessage("changed");
    sender.close();
  } catch {
    // Browser privacy settings may disable cross-tab communication.
  }
}

export default function AccessRefresh({ expiresInMs }: { expiresInMs?: number | null }) {
  const router = useRouter();
  useEffect(() => {
    let queued = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let listener: BroadcastChannel | undefined;
    function schedule() {
      queued = true;
      if (document.visibilityState !== "visible" || timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (document.visibilityState !== "visible") return;
        queued = false;
        router.refresh();
      }, 150);
    }
    function onLocalRefresh(event: Event) {
      event.preventDefault();
      schedule();
    }
    function resume() {
      if (document.visibilityState === "visible") schedule();
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted || queued) schedule();
    }
    try {
      listener = new BroadcastChannel(channel);
      listener.onmessage = event => { if (event.data === "changed") schedule(); };
    } catch {
      // Visibility and history restoration still work without BroadcastChannel.
    }
    // Only wake a tab with a known deadline. Hidden tabs revalidate on resume.
    const expiry = typeof expiresInMs === "number" && Number.isSafeInteger(expiresInMs) &&
      expiresInMs > 0 && expiresInMs <= 2_147_483_647 ? setTimeout(schedule, expiresInMs) : undefined;
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", restore);
    window.addEventListener("online", schedule);
    window.addEventListener("focus", resume);
    window.addEventListener(localRefreshEvent, onLocalRefresh);
    return () => {
      clearTimeout(timer);
      clearTimeout(expiry);
      listener?.close();
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("online", schedule);
      window.removeEventListener("focus", resume);
      window.removeEventListener(localRefreshEvent, onLocalRefresh);
    };
  }, [router, expiresInMs]);
  return null;
}
