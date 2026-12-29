"use client";

import { watchNotificationSummary } from "./notification-refresh";
import { updateNotificationReadState } from "./notification-read-state";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { CheckCheck } from "lucide-react";
import { CopperGlyph } from "@/components/design-system/icons/CopperGlyph";
import { HeaderPopover, warmPopover } from "@/components/admin/layout/HeaderPopover";
import { cn } from "@/lib/cn";
import type { NotificationListItem } from "@/lib/notifications/read-service";
import { notificationListIcon } from "@/lib/notifications/notification-presentation";

type SummaryResponse = {
  unreadCount: number;
  latest: NotificationListItem[];
};

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "Gerade eben";
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  return date.toLocaleDateString("de-CH", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function NotificationIcon({ item }: { item: NotificationListItem }) {
  const { sceIcon, className, utilityIcon: UtilityIcon } = notificationListIcon({
    category: item.category,
    type: item.type,
  });
  return (
    <span
      className={cn(
        "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--surface-2)]",
        className,
      )}
    >
      {UtilityIcon ? (
        <UtilityIcon className="h-4 w-4" aria-hidden="true" />
      ) : (
        <CopperGlyph name={sceIcon} size={16} />
      )}
      <span className="sr-only">{item.type}</span>
    </span>
  );
}

export default function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const refreshId = useId();
  const [autoRefresh, setAutoRefresh] = useState(process.env.NEXT_PUBLIC_SCE_NOTIFICATION_REFRESH === "1");
  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState<SummaryResponse>({ unreadCount: 0, latest: [] });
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
      const data = (await res.json()) as SummaryResponse;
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
        onClick={() => setOpen((value) => !value)}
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
        <div className="border-b border-[var(--border)] px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Benachrichtigungen</h2>
            {summary.unreadCount > 0 ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void markAllRead()}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium focus-visible:outline-2 text-[var(--sce-primary)] hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Alle als gelesen markieren
              </button>
            ) : null}
          </div>
          <label htmlFor={refreshId} className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-[var(--text-2)]">
            <SwitchThumb id={refreshId} checked={autoRefresh} onChange={setAutoRefresh} />
            In diesem Tab alle 30 Sekunden aktualisieren
          </label>
        </div>

        <div className="max-h-[min(24rem,60vh)] overflow-y-auto">
          {saveFailed && <p role="alert" className="px-4 py-2 text-sm text-[var(--destructive)]">Lesestatus konnte nicht gespeichert werden. <button type="button" className="min-h-11 underline" onClick={() => setSaveFailed(false)}>Schließen</button></p>}
          {loadFailed && <div role="alert" className="px-4 py-3 text-sm">
            Aktualisierung fehlgeschlagen. <button className="sce-link-primary min-h-11" disabled={loading} type="button" onClick={() => void refresh()}>Erneut versuchen</button>
          </div>}
          {loadFailed && summary.latest.length === 0 ? null : loading && summary.latest.length === 0 ? (
            <p className="px-4 py-6 text-sm text-[var(--muted)]">Laden…</p>
          ) : summary.latest.length === 0 ? (
            <p className="px-4 py-6 text-sm text-[var(--muted)]">Keine neuen Benachrichtigungen</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {summary.latest.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => void openNotification(item)}
                    className={cn(
                      "flex w-full gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-2)]",
                      item.unread && "bg-[var(--surface-1)]",
                    )}
                  >
                    <NotificationIcon item={item} />
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                      <span className="flex items-start justify-between gap-2">
                        <span className="text-sm font-semibold text-[var(--foreground)]">{item.title}</span>
                        {item.unread ? (
                          <span
                            className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--sce-primary)]"
                            aria-label="Ungelesen"
                          />
                        ) : null}
                      </span>
                      <span className="mt-0.5 block whitespace-pre-line text-xs text-[var(--text-2)] line-clamp-2">
                        {item.body}
                      </span>
                      <span className="mt-1 block text-[11px] text-[var(--muted)]">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-t border-[var(--border)] px-4 py-1">
          <Link
            href="/dashboard/notifications"
            className="inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-[var(--sce-primary)] hover:underline focus-visible:outline-2"
            onClick={() => setOpen(false)}
          >
            Alle Benachrichtigungen
          </Link>
        </div>
      </HeaderPopover>}
    </>
  );
}
