"use client";

import { watchNotificationSummary } from "./notification-refresh";
import { updateNotificationReadState } from "./notification-read-state";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CopperGlyph } from "@/components/design-system/icons/CopperGlyph";
import { HeaderPopover, warmPopover } from "@/components/admin/layout/HeaderPopover";
import { cn } from "@/lib/cn";
import type { NotificationListItem } from "@/lib/notifications/read-service";
import type { NotificationBellPanelProps, NotificationSummary } from "./NotificationBellPanel";

// Keep the notification list, icons and preferences out of the initial shell.
type PanelComponent = typeof import("./NotificationBellPanel").NotificationBellPanel;
let loadedPanel: PanelComponent | null = null;
let panelPromise: Promise<PanelComponent> | undefined;
function loadPanel() {
  return panelPromise ??= import("./NotificationBellPanel").then(module => {
    loadedPanel = module.NotificationBellPanel;
    return loadedPanel;
  }).catch(error => {
    panelPromise = undefined;
    throw error;
  });
}

function DeferredPanel(props: NotificationBellPanelProps) {
  const [Panel, setPanel] = useState<PanelComponent | null>(() => loadedPanel);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (Panel) return;
    let cancelled = false;
    void loadPanel().then(component => {
      if (!cancelled) setPanel(() => component);
    }, () => {
      if (!cancelled) setFailed(true);
    });
    return () => { cancelled = true; };
  }, [Panel, retry]);
  if (failed) return <div role="alert" className="p-4 text-sm">
    Benachrichtigungen konnten nicht geladen werden. <button type="button" className="min-h-11 underline" onClick={() => { setFailed(false); setRetry(value => value + 1); }}>Erneut versuchen</button>
  </div>;
  if (!Panel) return <p role="status" className="p-4 text-sm">Benachrichtigungen werden geladen …</p>;
  return <Panel {...props} />;
}

export default function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(process.env.NEXT_PUBLIC_SCE_NOTIFICATION_REFRESH === "1");
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<NotificationSummary>({ unreadCount: 0, latest: [] });
  const triggerRef = useRef<HTMLButtonElement>(null);

  const latest = useRef(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const refresh = useCallback(async (badgeOnly = false) => {
    const request = ++latest.current;
    setLoading(true);
    try {
      const res = await fetch(badgeOnly ? "/api/notifications/summary?view=badge" : "/api/notifications/summary", { cache: "no-store" });
      if (res.status === 401 || res.status === 403 || res.redirected) {
        if (latest.current === request) setSummary({ unreadCount: 0, latest: [] });
        throw new Error("Session unavailable");
      }
      if (!res.ok) throw new Error("Summary unavailable");
      const data = (await res.json()) as NotificationSummary;
      if (latest.current !== request) return;
      setLoadFailed(false);
      setSummary(data);
    } catch {
      if (latest.current === request) setLoadFailed(true);
    } finally {
      if (latest.current === request) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh(true);
  }, [refresh]);

  useEffect(() => {
    if (open) void refresh();
    return watchNotificationSummary(
      () => refresh(!open),
      autoRefresh,
    );
  }, [open, refresh, autoRefresh]);

  async function markAllRead() {
    setSaving(true);
    setSaveFailed(false);
    try {
      await updateNotificationReadState();
      router.refresh();
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  }

  function openNotification(item: NotificationListItem) {
    setOpen(false);
    router.push(item.href);
    setSaveFailed(false);
    if (item.unread) {
      void updateNotificationReadState({ id: item.id, read: true }).catch(() => setSaveFailed(true));
    }
  }

  const badge =
    summary.unreadCount > 0 ? (
      <span
        className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--sce-primary)] px-1 text-[10px] font-semibold text-white"
        aria-hidden="true"
      >
        {summary.unreadCount > 9 ? "9+" : summary.unreadCount}
      </span>
    ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        onPointerEnter={warmPopover}
        onFocus={warmPopover}
        type="button"
        onClick={() => {
          if (!open) void loadPanel().catch(() => undefined);
          setOpen((value) => !value);
        }}
        className={cn(
          "relative flex h-8 w-8 items-center justify-center rounded-md",
          "text-[var(--text-2)] hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
        )}
        aria-label={
          summary.unreadCount > 0
            ? `Benachrichtigungen, ${summary.unreadCount} ungelesen`
            : "Benachrichtigungen"
        }
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <CopperGlyph name="notifications" size={20} className="h-[1.05rem] w-[1.05rem]" />
        {badge}
      </button>

      {open && <HeaderPopover
        open={open}
        onOpenChange={setOpen}
        anchorRef={triggerRef}
        matchAnchorWidth={false}
        role="dialog"
        maxHeight={480}
        className="w-[min(24rem,calc(100vw-1.5rem))] p-0"
      >
        <DeferredPanel
          {...{summary, autoRefresh, loading, loadFailed, saving, saveFailed}}
          onSetAutoRefresh={setAutoRefresh}
          onMarkAllRead={() => void markAllRead()}
          onDismissSaveError={() => setSaveFailed(false)}
          onRefresh={() => void refresh()}
          onOpenNotification={openNotification}
          onClose={() => setOpen(false)}
        />
      </HeaderPopover>}
    </>
  );
}
