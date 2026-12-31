"use client";

import Link from "@/components/sce/navigation/IntentLink";
import { useId } from "react";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { CheckCheck } from "lucide-react";
import { CopperGlyph } from "@/components/design-system/icons/CopperGlyph";
import { cn } from "@/lib/cn";
import type { NotificationListItem } from "@/lib/notifications/read-service";
import { notificationListIcon } from "@/lib/notifications/notification-presentation";

export type NotificationSummary = { unreadCount: number; latest: NotificationListItem[] };
export type NotificationBellPanelProps = {
  summary: NotificationSummary;
  autoRefresh: boolean;
  loading: boolean;
  loadFailed: boolean;
  saving: boolean;
  saveFailed: boolean;
  onSetAutoRefresh: (enabled: boolean) => void;
  onMarkAllRead: () => void;
  onDismissSaveError: () => void;
  onRefresh: () => void;
  onOpenNotification: (item: NotificationListItem) => void;
  onClose: () => void;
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

export function NotificationBellPanel({
  summary, autoRefresh, loading, loadFailed, saving, saveFailed, onSetAutoRefresh,
  onMarkAllRead, onDismissSaveError, onRefresh, onOpenNotification, onClose,
}: NotificationBellPanelProps) {
  const refreshId = useId();
  return <>
        <div className="border-b border-[var(--border)] px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Benachrichtigungen</h2>
            {summary.unreadCount > 0 ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => onMarkAllRead()}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg text-sm font-medium focus-visible:outline-2 text-[var(--sce-primary)] hover:underline"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Alle als gelesen markieren
              </button>
            ) : null}
          </div>
          <label htmlFor={refreshId} className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-[var(--text-2)]">
            <SwitchThumb id={refreshId} checked={autoRefresh} onChange={onSetAutoRefresh} />
            In diesem Tab alle 30 Sekunden aktualisieren
          </label>
        </div>

        <div className="max-h-[min(24rem,60vh)] overflow-y-auto">
          {saveFailed && <p role="alert" className="px-4 py-2 text-sm text-[var(--destructive)]">Lesestatus konnte nicht gespeichert werden. <button type="button" className="min-h-11 underline" onClick={() => onDismissSaveError()}>Schließen</button></p>}
          {loadFailed && <div role="alert" className="px-4 py-3 text-sm">
            Aktualisierung fehlgeschlagen. <button className="sce-link-primary min-h-11" disabled={loading} type="button" onClick={() => onRefresh()}>Erneut versuchen</button>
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
                    onClick={() => onOpenNotification(item)}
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
            onClick={onClose}
          >
            Alle Benachrichtigungen
          </Link>
        </div>
  </>;
}
