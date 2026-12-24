import { sceStatusTone } from "@/lib/design-system/status-tone";
import { VEREINSLEITUNG_PANEL_CLASS, VEREINSLEITUNG_SECONDARY_CHROME_LINK } from "./vereinsleitungSurfaceStyles";

﻿/**
 * TODO: Initiative contribution scoring
 * Each initiative may carry a contributionWeight toward a parent Target.
 * Aggregate on the Target detail page as a secondary progress signal.
 *
 * TODO: Cross-Module Linking — Initiative ↔ Target FK
 * Replace Target.linkedInitiativeRefs JSONB with TargetInitiative junction table.
 */

import Link from "@/components/sce/navigation/IntentLink";
import { TrendingUp } from "lucide-react";
import type { InitiativeListItem } from "@/lib/initiatives/queries";

type VereinsleitungInitiativesCardProps = {
  initiatives?: InitiativeListItem[];
};

const DB_STATUS_CLASSES: Record<string, string> = {
  IN_PROGRESS: "border-blue-200 bg-blue-50 text-blue-700",
  ON_TRACK: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PLANNED: "border-slate-200 bg-slate-50 text-[var(--text-2)]",
  ON_HOLD: "border-amber-200 bg-amber-50 text-amber-700",
  COMPLETED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  CANCELLED: "border-rose-200 bg-rose-50 text-rose-700",
};

const DB_STATUS_LABELS: Record<string, string> = {
  IN_PROGRESS: "In Arbeit", ON_TRACK: "On Track", PLANNED: "Geplant",
  ON_HOLD: "Pausiert", COMPLETED: "Abgeschlossen", CANCELLED: "Abgesagt",
};


function getStatusClass(status: string): string {
  return DB_STATUS_CLASSES[status] ?? "border-slate-200 bg-slate-50 text-[var(--text-2)]";
}

export default function VereinsleitungInitiativesCard({ initiatives }: VereinsleitungInitiativesCardProps) {
  const hasRealData = initiatives && initiatives.length > 0;

  return (
    <section className={VEREINSLEITUNG_PANEL_CLASS}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">Vorhaben</h2>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/vereinsleitung/initiativen" className={VEREINSLEITUNG_SECONDARY_CHROME_LINK}>Alle Vorhaben</Link>
        </div>
      </div>

      <div className="mt-6 space-y-5">
        {hasRealData
          ? initiatives.map((ini) => (
              <Link key={ini.id} href={`/vereinsleitung/initiativen/${ini.slug}`} className="block min-h-11 space-y-2.5 rounded-xl p-2 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] bg-[var(--sce-primary)]/10">
                      <TrendingUp className="h-4 w-4 text-[var(--sce-primary)]" />
                    </div>
                    <div className="min-w-0">
                      <p className="[overflow-wrap:anywhere] text-[14px] font-semibold text-[var(--foreground)]">{ini.title}</p>
                      {ini.owner ? <p className="mt-0.5 text-xs text-[var(--text-2)]">{ini.owner}</p> : null}
                    </div>
                  </div>
                  <span data-sce-status-tone={sceStatusTone(DB_STATUS_LABELS[ini.status] ?? ini.status)} className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${getStatusClass(ini.status)}`}>
                    {DB_STATUS_LABELS[ini.status] ?? ini.status}
                  </span>
                </div>
                {ini.progress !== null ? (
                  <div className="pl-11">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="h-1.5 flex-1 rounded-full bg-slate-100">
                        <div className="h-1.5 rounded-full bg-[var(--sce-primary)]" style={{ width: `${Math.min(100, ini.progress)}%` }} />
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-[var(--text-2)]">{ini.progress}%</span>
                    </div>
                  </div>
                ) : null}
              </Link>
            ))
          : <p className="text-sm text-[var(--text-2)]">Keine sichtbaren Vorhaben.</p>}
      </div>
    </section>
  );
}
