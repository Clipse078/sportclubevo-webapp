"use client";

import { updateNotificationReadState, updateNotificationSnooze, notifyInboxChanged } from "./notification-read-state";
import { NOTIFICATION_FILTERS, notificationFilterHref, type NotificationFilter } from "@/lib/notifications/inbox-filter";
import { useEffect, useRef, useState } from "react";
import { watchInboxInvalidation } from "./notification-refresh";
import { setNotificationTaskFollowingAction } from "@/app/(admin)/dashboard/notifications/actions";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import type { NotificationListItem } from "@/lib/notifications/read-service";
import { CopperGlyph } from "@/components/design-system/icons/CopperGlyph";
import { requestAccessRefresh } from "@/components/admin/layout/AccessRefresh";
import { notificationListIcon } from "@/lib/notifications/notification-presentation";
import { Button } from "@/components/ui/Button";

type ReadConfirmation = { readAt: string | null; updatedAt: string };

type Props = {
  items: NotificationListItem[];
  filter: NotificationFilter;
  page: number;
  pageCount: number;
  totalCount: number;
  unreadCount?: number;
};

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString("de-CH", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function NotificationCenterClient({
  items,
  filter,
  page,
  pageCount,
  totalCount,
  unreadCount,
}: Props) {
  const router = useRouter();
  useEffect(() => watchInboxInvalidation(() => {
    if (!requestAccessRefresh()) router.refresh();
  }), [router]);

  const [pending, setPending] = useState(false);
  const updating = useRef(false);
  const [error, setError] = useState(false);
  const [snoozeError, setSnoozeError] = useState(false);
  const [followError, setFollowError] = useState(false);
  const [followUpdate, setFollowUpdate] = useState<{ items: NotificationListItem[]; rows: Record<string, boolean> } | null>(null);
  const viewKey = `${filter}:${page}`;
  const [confirmed, setConfirmed] = useState<{ viewKey: string; rows: Record<string, ReadConfirmation> } | null>(null);
  const confirmations = confirmed?.viewKey === viewKey ? confirmed.rows : {};
  const projectedItems = items.map(item => {
    const change = confirmations[item.id];
    // A newer authoritative row always wins. A delayed RSC refresh must not
    // revert a write that the server has already confirmed.
    if (!change || (item.updatedAt && item.updatedAt >= change.updatedAt)) return item;
    return { ...item, readAt: change.readAt, updatedAt: change.updatedAt, unread: change.readAt === null };
  });
  const visibleItems = filter === "UNREAD" ? projectedItems.filter(item => item.unread) : projectedItems;
  const readDelta = projectedItems.reduce((total, item, index) => total + Number(item.unread) - Number(items[index].unread), 0);
  const visibleUnreadCount = unreadCount === undefined ? undefined : Math.max(0, unreadCount + readDelta);

  async function update(change?: { id: string; read: boolean }) {
    if (updating.current) return;
    updating.current = true;
    setPending(true);
    setError(false);
    let failed = false;
    try {
      const confirmation = await updateNotificationReadState(change);
      if (change && confirmation) {
        setConfirmed(previous => {
          const rows = Object.fromEntries(items.flatMap(item => {
            const old = previous?.viewKey === viewKey ? previous.rows[item.id] : undefined;
            return old ? [[item.id, old] as const] : [];
          }));
          rows[change.id] = confirmation;
          return { viewKey, rows };
        });
      }
      if (filter === "UNREAD" && page > 1 && (!change || items.length === 1)) {
        const destination = change ? page - 1 : 1;
        router.replace(notificationFilterHref("UNREAD", destination));
      }
      router.refresh();
    } catch {
      failed = true;
    } finally {
      updating.current = false;
      setPending(false);
      setError(failed);
    }
  }

  async function snooze(id: string, duration: "hour" | "day" | "clear") {
    if (updating.current) return;
    updating.current = true;
    setPending(true);
    setSnoozeError(false);
    try {
      await updateNotificationSnooze(id, duration);
      if (page > 1 && items.length === 1) router.replace(notificationFilterHref(filter, page - 1));
      router.refresh();
    } catch { setSnoozeError(true); }
    finally { updating.current = false; setPending(false); }
  }

  async function toggleFollow(item: NotificationListItem, following: boolean) {
    if (updating.current) return;
    updating.current = true;
    setPending(true);
    setFollowError(false);
    try {
      const result = await setNotificationTaskFollowingAction(item.id, following);
      if (!result.ok) throw new Error("Follow not saved");
      setFollowUpdate(previous => ({ items, rows: { ...(previous?.items === items ? previous.rows : {}), [result.taskId]: result.isFollowing } }));
      notifyInboxChanged("inbox");
    } catch { setFollowError(true); }
    finally { updating.current = false; setPending(false); }
  }

  const emptyMessage: Record<NotificationFilter, string> = {
    ALL: "Keine Benachrichtigungen vorhanden",
    UNREAD: "Alles erledigt – keine ungelesenen Benachrichtigungen.",
    ASSIGNED: "Keine Zuweisungsbenachrichtigungen vorhanden.",
    MENTIONS: "Keine Erwähnungen vorhanden.",
    LATER: "Keine zurückgestellten Benachrichtigungen.",
  };

  return (
    <div className="space-y-4">
      {visibleItems.length > 0 && <a href="#notification-list" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:rounded-md focus:bg-[var(--surface)] focus:px-3 focus:py-2 focus:text-sm focus:shadow-md">
        Zur Benachrichtigungsliste
      </a>}
      {visibleUnreadCount !== undefined && <p role="status" className="text-sm font-semibold tabular-nums text-[var(--text-2)]">
        {visibleUnreadCount} ungelesen{filter === "ALL" || filter === "UNREAD" ? "" : " in dieser Ansicht"}
      </p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Benachrichtigungen filtern" className="inline-flex max-w-full flex-wrap rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-1">
          {NOTIFICATION_FILTERS.map(tab => (
            <Link
              key={tab.value}
              href={notificationFilterHref(tab.value)}
              prefetch={false}
              aria-current={filter === tab.value ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]",
                filter === tab.value
                  ? "bg-[var(--surface)] font-semibold shadow-sm text-[var(--sce-primary)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]",
              )}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
        <Button type="button" variant="secondary" size="sm" className="min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere] text-center" disabled={pending} onClick={() => update()}>
          Alle als gelesen markieren
        </Button>
      </div>

      {error && <p role="alert" className="text-sm text-[var(--destructive)]">Lesestatus konnte nicht gespeichert werden. Bitte erneut versuchen.</p>}
      {snoozeError && <p role="alert" className="text-sm text-[var(--destructive)]">Zurückstellung konnte nicht gespeichert werden. Bitte erneut versuchen.</p>}
      {followError && <p role="alert" className="text-sm text-[var(--destructive)]">Aufgabenabo konnte nicht gespeichert werden. Bitte erneut versuchen.</p>}
      {visibleItems.length === 0 ? (
        <p className="rounded-2xl bg-[var(--surface)] border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-[var(--muted)]">
          {emptyMessage[filter]}
        </p>
      ) : (
        <ul id="notification-list" aria-busy={pending} tabIndex={-1} className="scroll-mt-24 divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          {visibleItems.map((item) => {
            const { sceIcon, className, utilityIcon: UtilityIcon } = notificationListIcon({
              category: item.category,
              type: item.type,
            });
            const following = item.taskFollowing !== undefined && item.entityId && followUpdate?.items === items
              ? followUpdate.rows[item.entityId] ?? item.taskFollowing : item.taskFollowing;
            return (
            <li key={item.id} className={cn("flex flex-col gap-2 px-4 py-4 first:rounded-t-2xl last:rounded-b-2xl lg:flex-row lg:items-start lg:justify-between", item.unread && "sce-gradient-paper")}>
              <div className="flex min-w-0 gap-3">
                <span
                  className={cn(
                    "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[var(--surface-2)]",
                    className,
                  )}
                >
                  {UtilityIcon ? (
                    <UtilityIcon className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <CopperGlyph name={sceIcon} size={16} />
                  )}
                </span>
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link href={item.href} onClick={event => {
                      // Preserve normal anchor navigation (including modifier clicks).
                      // An ordinary open marks the notice read, never the underlying record.
                      if (item.unread && event.button === 0 && !event.defaultPrevented &&
                        !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                        void updateNotificationReadState({ id: item.id, read: true }).catch(() => setError(true));
                      }
                    }} className="rounded-md text-base font-semibold leading-snug text-[var(--foreground)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
                      {item.title}
                    </Link>
                    {item.unread ? (
                      <span className="rounded-full bg-[var(--sce-primary)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--sce-primary)]">
                        Ungelesen
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 whitespace-pre-line text-sm text-[var(--text-2)]">{item.body}</p>
                  {filter === "LATER" && item.snoozedUntil && <p className="mt-1 text-xs text-[var(--text-2)]">Zurückgestellt bis <time dateTime={item.snoozedUntil}>{formatTimestamp(item.snoozedUntil)}</time></p>}
                  <time dateTime={item.createdAt} className="mt-1 block text-xs tabular-nums text-[var(--text-2)]">{formatTimestamp(item.createdAt)}</time>
                </div>
              </div>
              <div className="flex max-w-full shrink-0 flex-wrap justify-end gap-2 lg:pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere]"
                  disabled={pending}
                  aria-label={(item.unread ? "Als gelesen" : "Als ungelesen") + " · " + item.title}
                  onClick={() => update({ id: item.id, read: item.unread })}
                >
                  {item.unread ? "Als gelesen" : "Als ungelesen"}
                </Button>
                {following !== undefined && <Button type="button" variant="ghost" size="sm"
                  className="min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere]" disabled={pending}
                  aria-pressed={following} aria-label={(following ? "Aufgabe nicht mehr folgen" : "Aufgabe folgen") + " · " + item.title}
                  onClick={() => toggleFollow(item, !following)}>
                  {following ? "Nicht mehr folgen" : "Aufgabe folgen"}
                </Button>}
                {filter === "LATER" ? (
                  <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={pending} aria-label={"Jetzt anzeigen · " + item.title} onClick={() => snooze(item.id, "clear")}>Jetzt anzeigen</Button>
                ) : (
                  <details className="relative">
                    <summary className="flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm font-medium text-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">Später</summary>
                    <div className="flex flex-wrap gap-1">
                      <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={pending} aria-label={"1 Stunde · " + item.title} onClick={() => snooze(item.id, "hour")}>1 Stunde</Button>
                      <Button type="button" variant="ghost" size="sm" className="min-h-11" disabled={pending} aria-label={"24 Stunden · " + item.title} onClick={() => snooze(item.id, "day")}>24 Stunden</Button>
                    </div>
                  </details>
                )}
              </div>
            </li>
          );
          })}
        </ul>
      )}

      {pageCount > 1 ? (
        <nav aria-label="Benachrichtigungsseiten" className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums text-[var(--text-2)]">
          <span>
            Seite {page} von {pageCount} ({totalCount} gesamt)
          </span>
          <div className="flex max-w-full flex-wrap gap-2 [overflow-wrap:anywhere]">
            {page > 1 ? (
              <Link
                href={notificationFilterHref(filter, page - 1)}
                prefetch={false}
                className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-3 font-semibold text-[var(--sce-primary)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
              >
                Zurück
              </Link>
            ) : null}
            {page < pageCount ? (
              <Link
                href={notificationFilterHref(filter, page + 1)}
                prefetch={false}
                className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-3 font-semibold text-[var(--sce-primary)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
              >
                Weiter
              </Link>
            ) : null}
          </div>
        </nav>
      ) : null}
    </div>
  );
}
