"use client";

import { updateNotificationReadState } from "./notification-read-state";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/cn";
import type { NotificationListItem } from "@/lib/notifications/read-service";
import { SceIcon } from "@/components/design-system/icons/SceIcon";
import { notificationListIcon } from "@/lib/notifications/notification-presentation";
import { Button } from "@/components/ui/Button";

type Props = {
  items: NotificationListItem[];
  filter: "ALL" | "UNREAD";
  page: number;
  pageCount: number;
  totalCount: number;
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
}: Props) {
  const router = useRouter();

  const [pending, setPending] = useState(false);
  const updating = useRef(false);
  const [error, setError] = useState(false);

  async function update(change?: { id: string; read: boolean }) {
    if (updating.current) return;
    updating.current = true;
    setPending(true);
    setError(false);
    let failed = false;
    try {
      await updateNotificationReadState(change);
      if (filter === "UNREAD" && page > 1 && (!change || items.length === 1)) {
        const destination = change ? page - 1 : 1;
        router.replace(`/dashboard/notifications?view=unread&page=${destination}`);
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

  const emptyMessage =
    filter === "UNREAD"
      ? "Alles erledigt – keine ungelesenen Benachrichtigungen."
      : "Keine Benachrichtigungen vorhanden";

  return (
    <div className="space-y-4">
      {items.length > 0 && <a href="#notification-list" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:rounded-md focus:bg-[var(--surface)] focus:px-3 focus:py-2 focus:text-sm focus:shadow-md">
        Zur Benachrichtigungsliste
      </a>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Benachrichtigungen filtern" className="inline-flex max-w-full flex-wrap rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-1">
          <Link
            href="/dashboard/notifications?view=all" aria-current={filter === "ALL" ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]",
              filter === "ALL"
                ? "bg-[var(--surface)] font-semibold shadow-sm text-[var(--sce-primary)]"
                : "text-[var(--muted)] hover:text-[var(--foreground)]",
            )}
          >
            Alle
          </Link>
          <Link
            href="/dashboard/notifications?view=unread" aria-current={filter === "UNREAD" ? "page" : undefined}
            className={cn(
              "inline-flex min-h-11 items-center rounded-lg px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]",
              filter === "UNREAD"
                ? "bg-[var(--surface)] font-semibold shadow-sm text-[var(--sce-primary)]"
                : "text-[var(--muted)] hover:text-[var(--foreground)]",
            )}
          >
            Ungelesen
          </Link>
        </nav>
        <Button type="button" variant="secondary" size="sm" className="min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere] text-center" disabled={pending || totalCount === 0} onClick={() => update()}>
          Alle als gelesen markieren
        </Button>
      </div>

      {error && <p role="alert" className="text-sm text-[var(--destructive)]">Lesestatus konnte nicht gespeichert werden. Bitte erneut versuchen.</p>}
      {items.length === 0 ? (
        <p className="rounded-2xl bg-[var(--surface)] border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-[var(--muted)]">
          {emptyMessage}
        </p>
      ) : (
        <ul id="notification-list" aria-busy={pending} tabIndex={-1} className="scroll-mt-24 divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          {items.map((item) => {
            const { sceIcon, className, utilityIcon: UtilityIcon } = notificationListIcon({
              category: item.category,
              type: item.type,
            });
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
                    <SceIcon artwork="tulip" name={sceIcon} size={16} />
                  )}
                </span>
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Link href={item.href} className="rounded-md text-base font-semibold leading-snug text-[var(--foreground)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]">
                      {item.title}
                    </Link>
                    {item.unread ? (
                      <span className="rounded-full bg-[var(--sce-primary)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--sce-primary)]">
                        Ungelesen
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1 whitespace-pre-line text-sm text-[var(--text-2)]">{item.body}</p>
                  <time dateTime={item.createdAt} className="mt-1 block text-xs tabular-nums text-[var(--text-2)]">{formatTimestamp(item.createdAt)}</time>
                </div>
              </div>
              <div className="flex max-w-full shrink-0 justify-end gap-2 lg:pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere]"
                  disabled={pending}
                  aria-label={(item.unread ? "Als gelesen" : "Als ungelesen") + " · " + item.title}
                  onClick={() => update({ id: item.id, read: !item.unread })}
                >
                  {item.unread ? "Als gelesen" : "Als ungelesen"}
                </Button>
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
                href={`/dashboard/notifications?view=${filter === "UNREAD" ? "unread" : "all"}&page=${page - 1}`}
                className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] px-3 font-semibold text-[var(--sce-primary)] hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
              >
                Zurück
              </Link>
            ) : null}
            {page < pageCount ? (
              <Link
                href={`/dashboard/notifications?view=${filter === "UNREAD" ? "unread" : "all"}&page=${page + 1}`}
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
