import type { ReactNode } from "react";
import { VEREINSLEITUNG_PANEL_CLASS } from "@/components/admin/vereinsleitung/vereinsleitungSurfaceStyles";
import Link from "@/components/sce/navigation/IntentLink";
import { Target, FileText } from "lucide-react";
import type { StaleTargetItem, TemplateDraftItem } from "@/lib/dashboard/governance-overview";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const CATEGORY_LABELS: Record<string, string> = {
  SPORTLICHE_ENTWICKLUNG: "Sport",
  MITGLIEDERWACHSTUM: "Mitglieder",
  FINANZEN: "Finanzen",
  AUSBILDUNG: "Ausbildung",
  MEDIEN_SOZIALES: "Medien",
  GOVERNANCE: "Governance",
};

const TEMPLATE_CATEGORY_LABELS: Record<string, string> = {
  MATCH_INVITATION: "Spieleinladung",
  MEETING_FOLLOWUP: "Meeting",
  INITIATIVE_UPDATE: "Aufgabe",
  TARGET_PROGRESS: "Ziel",
  TOURNAMENT_REMINDER: "Turnier",
  GOVERNANCE_FOLLOWUP: "Governance",
  SPONSOR_OUTREACH: "Sponsor",
  PARENT_COMMUNICATION: "Eltern",
  GENERAL: "Allgemein",
};

function staleDays(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

function EmptyState({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-3 rounded-[18px] border border-dashed border-slate-200 bg-slate-50/60 px-4 py-4 text-sm text-[var(--muted)]">
      <span className="shrink-0 text-slate-300">{icon}</span>
      {text}
    </div>
  );
}

// ---------------------------------------------------------------------------
// GovernanceStaleCard
// ---------------------------------------------------------------------------

type Props = {
  staleTargets: StaleTargetItem[] | null;
  templateDrafts: TemplateDraftItem[];
};

export default function GovernanceStaleCard({ staleTargets, templateDrafts }: Props) {
  return (
    <section className={VEREINSLEITUNG_PANEL_CLASS}>

      {staleTargets !== null ? (
        <>
          {/* ── Stale Targets ── */}
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">
                Stagnierende Ziele
              </h2>
              <p className="mt-0.5 text-xs text-[var(--muted)]">Aktiv, seit &gt;30 Tagen nicht aktualisiert</p>
            </div>
            <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${staleTargets.length > 0 ? "border-amber-200 bg-amber-50 text-amber-700" : "border-slate-200 bg-[var(--surface-2)] text-[var(--text-2)]"}`}>
              {staleTargets.length}
            </span>
          </div>

          <div className="mt-4 space-y-2.5">
            {staleTargets.length === 0 ? (
              <EmptyState
                icon={<Target className="h-4 w-4" />}
                text="Alle Ziele sind aktuell."
              />
            ) : (
              staleTargets.slice(0, 4).map((t) => {
                const days = staleDays(t.updatedAt);
                return (
                  <Link
                    key={t.id}
                    href={`/vereinsleitung/targets/${t.id}`}
                    className="block min-h-11 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-3 motion-safe:transition-colors hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-[var(--foreground)]">
                        {t.title}
                      </p>
                      <span className="shrink-0 text-xs font-semibold text-amber-700">
                        {days} Tage
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[var(--muted)]">
                        {CATEGORY_LABELS[t.category] ?? t.category}
                      </span>
                      {t.progress !== null ? (
                        <div className="flex items-center gap-1.5">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-1.5 rounded-full ${t.progress >= 80 ? "bg-emerald-500" : t.progress >= 50 ? "bg-[var(--sce-primary)]" : "bg-amber-400"}`}
                              style={{ width: `${t.progress}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-[var(--text-2)]">
                            {t.progress}%
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </Link>
                );
              })
            )}
            {staleTargets.length > 4 && (
              <Link
                href="/vereinsleitung/targets"
                className="flex min-h-11 items-center justify-center rounded-xl text-center text-sm font-semibold focus-visible:outline-2 text-[var(--sce-primary)] hover:underline"
              >
                + {staleTargets.length - 4} weitere anzeigen
              </Link>
            )}
          </div>

          {/* ── Divider ── */}
          <div className="my-5 border-t border-slate-100" />
        </>
      ) : null}

      {/* ── Template Drafts ── */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">
            Vorlagen zur Prüfung
          </h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">Kommunikationsvorlagen in Prüfung</p>
        </div>
        <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${templateDrafts.length > 0 ? "border-violet-200 bg-violet-50 text-violet-700" : "border-slate-200 bg-[var(--surface-2)] text-[var(--text-2)]"}`}>
          {templateDrafts.length}
        </span>
      </div>

      <div className="mt-4 space-y-2.5">
        {templateDrafts.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-4 w-4" />}
            text="Keine Vorlagen zur Prüfung."
          />
        ) : (
          templateDrafts.slice(0, 3).map((t) => (
            <Link
              key={t.id}
              href={`/vereinsleitung/templates/${t.id}`}
              className="flex items-center justify-between gap-3 min-h-11 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-3 motion-safe:transition-colors hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
            >
              <p className="min-w-0 [overflow-wrap:anywhere] text-sm font-medium text-[var(--foreground)]">{t.title}</p>
              <span className="shrink-0 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-xs font-semibold text-violet-700">
                {TEMPLATE_CATEGORY_LABELS[t.category] ?? t.category}
              </span>
            </Link>
          ))
        )}
        {templateDrafts.length > 3 && (
          <Link
            href="/vereinsleitung/templates"
            className="block pt-1 text-center text-xs text-[var(--sce-primary)] hover:underline"
          >
            + {templateDrafts.length - 3} weitere anzeigen
          </Link>
        )}
      </div>

    </section>
  );
}
