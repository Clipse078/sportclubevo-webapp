import { sceStatusTone } from "@/lib/design-system/status-tone";
import { VEREINSLEITUNG_PANEL_CLASS } from "./vereinsleitungSurfaceStyles";
import type { ReactNode } from "react";

import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import Link from "@/components/sce/navigation/IntentLink";
import { Clock } from "lucide-react";
import type { PendingApprovalItem, OverdueActionItem } from "@/lib/dashboard/governance-overview";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const MODULE_BADGE: Record<PendingApprovalItem["module"], { label: string; cls: string }> = {
  meeting:   { label: "Meeting",    cls: "border-blue-200   bg-blue-50   text-blue-700" },
  initiative:{ label: "Aufgabe", cls: "border-violet-200 bg-violet-50 text-violet-700" },
  target:    { label: "Ziel",       cls: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  template:  { label: "Vorlage",    cls: "border-amber-200  bg-amber-50  text-amber-700" },
};

function relativeAge(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const diffDays = Math.floor(diffMs / 86_400_000);
  if (diffDays === 0) return "heute";
  if (diffDays === 1) return "gestern";
  if (diffDays < 7) return `vor ${diffDays} Tagen`;
  const weeks = Math.floor(diffDays / 7);
  if (weeks === 1) return "vor 1 Woche";
  return `vor ${weeks} Wochen`;
}

function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("de-CH", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso));
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------

function EmptyState({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-3 rounded-[18px] border border-dashed border-slate-200 bg-slate-50/60 px-4 py-4 text-sm text-[var(--muted)]">
      <span className="shrink-0 text-slate-300">{icon}</span>
      {text}
    </div>
  );
}

// ---------------------------------------------------------------------------
// GovernancePendingCard
// ---------------------------------------------------------------------------

type Props = {
  pendingApprovals: PendingApprovalItem[];
  overdueActions: OverdueActionItem[] | null;
};

export default function GovernancePendingCard({ pendingApprovals, overdueActions }: Props) {
  return (
    <section className={VEREINSLEITUNG_PANEL_CLASS}>

      {/* ── Pending Approvals ── */}
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">
            Ausstehende Genehmigungen
          </h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            Elemente in Stufe &ldquo;Zur Prüfung&rdquo;
          </p>
        </div>
        <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${pendingApprovals.length > 0 ? "border-amber-200 bg-amber-50 text-amber-700" : "border-slate-200 bg-[var(--surface-2)] text-[var(--text-2)]"}`}>
          {pendingApprovals.length}
        </span>
      </div>

      <div className="mt-5 space-y-2.5">
        {pendingApprovals.length === 0 ? (
          <EmptyState
            icon={<ProductDomainSceIcon name="requirements" size={16} />}
            text="Keine ausstehenden Genehmigungen."
          />
        ) : (
          pendingApprovals.slice(0, 6).map((item) => {
            const badge = MODULE_BADGE[item.module];
            return (
              <Link
                key={`${item.module}-${item.id}`}
                href={item.href}
                className="grid min-h-11 min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-3 motion-safe:transition-colors hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
              >
                <span className="col-span-2 min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-[var(--foreground)]">
                  {item.title}
                </span>
                <span
                  data-sce-status-tone={sceStatusTone(badge.label)}
                  className={`w-fit rounded-full border px-2 py-0.5 text-xs font-semibold ${badge.cls}`}
                >
                  {badge.label}
                </span>
                <span className="self-center text-xs text-[var(--muted)]">
                  {relativeAge(item.updatedAt)}
                </span>
              </Link>
            );
          })
        )}
        {pendingApprovals.length > 6 && (
          <p className="pt-1 text-center text-xs text-[var(--muted)]">
            + {pendingApprovals.length - 6} weitere
          </p>
        )}
      </div>

      {overdueActions !== null ? (
        <>
          {/* ── Divider ── */}
          <div className="my-7 border-t border-slate-100" />

          {/* ── Overdue Actions ── */}
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">
                Überfällige Massnahmen
              </h2>
              <p className="mt-0.5 text-xs text-[var(--muted)]">
                Offene Massnahmen aus Sitzungen mit abgelaufenem Datum
              </p>
            </div>
            <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${overdueActions.length > 0 ? "border-rose-200 bg-rose-50 text-rose-700" : "border-slate-200 bg-[var(--surface-2)] text-[var(--text-2)]"}`}>
              {overdueActions.length}
            </span>
          </div>

          <div className="mt-5 space-y-2.5">
            {overdueActions.length === 0 ? (
              <EmptyState
                icon={<Clock className="h-4 w-4" />}
                text="Keine überfälligen Massnahmen."
              />
            ) : (
              overdueActions.slice(0, 5).map((action) => (
                <Link
                  key={action.id}
                  href={`/vereinsleitung/meetings/${action.meetingSlug}`}
                  className="grid min-h-11 min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-3 motion-safe:transition-colors hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
                >
                  <p className="col-span-2 min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-[var(--foreground)]">
                    {action.title}
                  </p>
                  <p className="min-w-0 [overflow-wrap:anywhere] text-xs text-[var(--muted)]">
                    {action.meetingTitle}
                    {action.owner ? ` · ${action.owner}` : ""}
                  </p>
                  <time
                    dateTime={action.dueDate}
                    className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700"
                  >
                    {formatDate(action.dueDate)}
                  </time>
                </Link>
              ))
            )}
            {overdueActions.length > 5 && (
              <p className="pt-1 text-center text-xs text-[var(--muted)]">
                + {overdueActions.length - 5} weitere
              </p>
            )}
          </div>
        </>
      ) : null}


    </section>
  );
}
