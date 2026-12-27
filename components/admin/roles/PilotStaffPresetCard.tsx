"use client";

import { ArrowRight, ShieldCheck } from "lucide-react";
import { ProductDomainSceIcon } from "@/components/icons/ProductDomainSceIcon";
import type { previewPilotStaffPreset } from "@/lib/roles/pilot-staff-preset";

type Props = {
  preview: ReturnType<typeof previewPilotStaffPreset>;
  onUsePreset: () => void;
};

export default function PilotStaffPresetCard({ preview, onUsePreset }: Props) {
  const available = preview.selectedKeys.length;
  const total = available + preview.unavailableKeys.length;
  return (
    <section aria-labelledby="pilot-staff-heading" className="sce-premium-surface min-w-0 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--card)] p-3 sm:p-5">
      <div className="flex min-w-0 items-start gap-3">
        <span className="sce-premium-icon-tile flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2,var(--background))] text-[var(--foreground)]">
          <ProductDomainSceIcon name="people" size={20} />
        </span>
        <div className="min-w-0">
          <h3 id="pilot-staff-heading" className="text-base font-semibold text-[var(--foreground)]">Club Staff</h3>
          <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">Eine gemeinsame Rolle für die tägliche Vereinsarbeit.</p>
        </div>
      </div>

      <ul className="mt-3 grid min-w-0 grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2" aria-label="Verfügbare Bereiche">
        {preview.groups.map(group => (
          <li key={group.label} className="flex min-w-0 items-start justify-between gap-2 border-b border-[var(--border)] py-2 text-sm">
            <span className="min-w-0 [overflow-wrap:anywhere]">{group.label}</span>
            <span className="shrink-0 tabular-nums text-[var(--muted)]">{group.availableCount}/{group.totalCount}</span>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex items-start gap-2 rounded-lg border border-[var(--border)] p-3">
        <ShieldCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-[var(--muted)]" />
        <p className="text-xs leading-relaxed text-[var(--muted)]">
          Admin- und Fachrechte bleiben separat: Finanzen, Einwilligungen, sensible Personendaten, Publizieren, Senden und dauerhaftes Löschen.
        </p>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 text-sm" role="status">
          <span className="font-semibold tabular-nums">{available} von {total} Rechten</span>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {available === total ? "Verfügbar für Ihre Delegation." : "Nur vorhandene und delegierbare Rechte werden übernommen."}
          </p>
        </div>
        <button
          type="button"
          onClick={onUsePreset}
          disabled={available === 0}
          className="fca-button-primary min-h-11 max-w-full whitespace-normal disabled:opacity-50"
        >
          Vorlage prüfen <ArrowRight aria-hidden className="h-4 w-4 shrink-0" />
        </button>
      </div>
    </section>
  );
}
