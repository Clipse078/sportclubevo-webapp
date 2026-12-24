import { VEREINSLEITUNG_PANEL_CLASS, VEREINSLEITUNG_SECONDARY_CHROME_LINK } from "./vereinsleitungSurfaceStyles";
﻿import Link from "@/components/sce/navigation/IntentLink";

import { TrendingUp } from "lucide-react";
import type { TargetOverviewCard } from "@/lib/targets/queries";

type VereinsleitungGoalsCardProps = {
  targets?: TargetOverviewCard[];
};

const CATEGORY_LABELS: Record<string, string> = {
  SPORTLICHE_ENTWICKLUNG: "Sportliche Entwicklung",
  MITGLIEDERWACHSTUM: "Mitgliederwachstum",
  FINANZEN: "Finanzen & Infrastruktur",
  AUSBILDUNG: "Ausbildung",
  MEDIEN_SOZIALES: "Medien & Soziales",
  GOVERNANCE: "Governance",
};

function computeProgress(metrics: TargetOverviewCard["metrics"]): number {
  if (metrics.length === 0) return 0;
  const first = metrics[0];
  if (!first || first.targetValue === 0) return 0;
  if (first.direction === "DECREASE") {
    const start = first.targetValue * 2;
    const ratio = (start - first.currentValue) / start;
    return Math.max(0, Math.min(100, Math.round(ratio * 100)));
  }
  return Math.max(0, Math.min(100, Math.round((first.currentValue / first.targetValue) * 100)));
}

export default function VereinsleitungGoalsCard({ targets = [] }: VereinsleitungGoalsCardProps) {
  const displayItems = targets.map((t) => ({
        id: t.id,
        title: t.title,
        category: CATEGORY_LABELS[t.category] ?? t.category,
        progress: computeProgress(t.metrics),
        href: `/vereinsleitung/targets/${t.id}`,
      }));

  return (
    <section className={VEREINSLEITUNG_PANEL_CLASS}>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">
            Aktuelle Ziele
          </h2>

        </div>

        <Link
          href="/vereinsleitung/targets"
          className={VEREINSLEITUNG_SECONDARY_CHROME_LINK}
        >
          <span className="inline-flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5" />
            Alle Ziele
          </span>
        </Link>
      </div>

      <div className="mt-7 space-y-6">
        {!displayItems.length && <p className="text-sm text-[var(--text-2)]">Keine sichtbaren Ziele.</p>}
        {displayItems.map((item) => (
          <Link key={item.id} href={item.href} className="block min-h-11 space-y-2.5 rounded-xl p-2 hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="[overflow-wrap:anywhere] text-[15px] font-semibold leading-6 text-[var(--foreground)]">{item.title}</p>
                <p className="mt-0.5 text-xs text-[var(--text-2)]">{item.category}</p>
              </div>
              <span className="shrink-0 text-sm font-semibold text-[var(--sce-primary)]">{item.progress}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-100">
              <div
                className={`h-2 rounded-full motion-safe:transition-colors ${item.progress >= 90 ? "bg-emerald-500" : item.progress >= 60 ? "bg-[var(--sce-primary)]" : item.progress >= 30 ? "bg-amber-500" : "bg-rose-400"}`}
                style={{ width: `${item.progress}%` }}
              />
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
