"use client";

import { sceStatusTone } from "@/lib/design-system/status-tone";
import Link from "next/link";
import { CLUB_MELDUNG_STATUS_LABELS } from "@/lib/club-meldungen/copy";
import type { ClubMeldungStatus } from "@prisma/client";

export type ClubMeldungListItem = {
  id: string;
  caseNumber: string;
  subject: string;
  status: ClubMeldungStatus;
  urgent: boolean;
  followUpAt: string | null;
  lastActivityAt: string;
  orgUnit?: { id: string; name: string } | null;
  accountableUser?: { id: string; firstName: string; lastName: string } | null;
};

type Props = {
  tenantSlug: string;
  items: ClubMeldungListItem[];
  view: "mine" | "unassigned" | "all";
  baseHref: string;
  emptyLabel: string;
};

export default function ClubMeldungenWorkspace({
  tenantSlug,
  items,
  view,
  baseHref,
  emptyLabel,
}: Props) {
  const views: Array<{ key: Props["view"]; label: string; href: string }> = [
    { key: "mine", label: "Meine Zuständigkeiten", href: `${baseHref}?ansicht=mine` },
    { key: "unassigned", label: "Ohne Zuständigkeit", href: `${baseHref}?ansicht=unassigned` },
    { key: "all", label: "Alle Meldungen", href: `${baseHref}?ansicht=all` },
  ];

  return (
    <div className="flex flex-col gap-4">
      <nav className="flex flex-wrap gap-2" aria-label="Meldungsansichten">
        {views.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={view === tab.key ? "page" : undefined}
            className={`inline-flex min-h-11 max-w-full items-center rounded-xl border px-3 py-2 text-sm font-medium [overflow-wrap:anywhere] ${
              view === tab.key
                ? "border-[var(--sce-primary)] bg-[var(--sce-action-fill)] text-[var(--sce-action-ink)]"
                : "border-[var(--border)] text-slate-700 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
            }`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <p className="rounded-md border border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-8 text-center text-sm text-slate-600">
          {emptyLabel}
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl [overflow-wrap:anywhere] border border-[var(--border)] bg-[var(--surface)]">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={`/tenant/${tenantSlug}/cockpit/meldungen/${item.id}`}
                className="flex min-w-0 flex-col gap-3 p-4 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sce-primary)] sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <span className="font-mono text-xs text-[var(--text-2)]">{item.caseNumber}</span>
                  <p className="font-semibold text-[var(--foreground)]">{item.subject}</p>
                  <p className="text-xs text-[var(--text-2)]">
                    {item.orgUnit?.name ?? "—"} ·{" "}
                    {item.accountableUser
                      ? `${item.accountableUser.firstName} ${item.accountableUser.lastName}`
                      : "Ohne Verantwortliche"}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm sm:max-w-[45%] sm:shrink-0">
                  {item.urgent ? (
                    <span className="rounded-lg bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-950">Dringend</span>
                  ) : null}
                  <span data-sce-status-tone={sceStatusTone(CLUB_MELDUNG_STATUS_LABELS[item.status])} className="rounded-lg bg-[var(--surface-2)] px-2 py-1 text-xs font-medium text-[var(--foreground)]">
                    {CLUB_MELDUNG_STATUS_LABELS[item.status]}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}