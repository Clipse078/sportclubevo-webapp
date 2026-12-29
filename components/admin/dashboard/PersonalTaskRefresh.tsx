"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PERSONAL_TASK_CHANGE_CHANNEL } from "@/lib/tasks/notify-personal-task-change";

/** Listen only while the personal task section is mounted. No polling, storage,
 * duplicate subscription on unrelated routes, or trust in received data.
 * The existing AccessRefresh handles hidden/offline tabs on resume.
 */
export function PersonalTaskRefresh() {
  const router = useRouter();

  useEffect(() => {
    let listener: BroadcastChannel | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const visible = () => document.visibilityState === "visible" && navigator.onLine !== false;
    function onChange(event: MessageEvent) {
      if (event.data !== "changed" || !visible() || timer !== undefined) return;
      timer = setTimeout(() => {
        timer = undefined;
        if (visible()) router.refresh();
      }, 150);
    }
    try {
      listener = new BroadcastChannel(PERSONAL_TASK_CHANGE_CHANNEL);
      listener.addEventListener("message", onChange);
    } catch {
      // No browser channel; the server remains authoritative on navigation.
    }
    return () => {
      clearTimeout(timer);
      listener?.close();
    };
  }, [router]);

  return null;
}
