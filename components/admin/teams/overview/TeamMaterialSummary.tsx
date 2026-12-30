import { Package, ChevronRight } from "lucide-react";
import type { TeamInventoryGroup } from "@/lib/club-operations/team-inventory";

const number = new Intl.NumberFormat("de-CH");
const dateLabel = (value: string) => value ? value.split("-").reverse().join(".") : "Ohne Frist";

export default function TeamMaterialSummary({ teamId, material }: {
  teamId: string;
  material: { ok: true; group: TeamInventoryGroup | null } | { ok: false };
}) {
  const group = material.ok ? material.group : null;
  const href = "/vereinsleitung/material?" + new URLSearchParams({ sicht: "teams", team: teamId });
  return (
    <section aria-label="Team-Material" className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><Package size={18} aria-hidden="true"/>Material</h2>
        <a className="fca-button-secondary inline-flex min-h-11 items-center gap-1" href={href}>Gesamte Übersicht<ChevronRight size={16} aria-hidden="true"/></a>
      </div>
      {!material.ok ? <p role="status" className="mt-3 text-sm text-[var(--text-2)]">Materialbestand aktuell nicht verfügbar. Bitte Artikelbestand prüfen.</p> :
        <>
          <p className="mt-2 text-sm text-[var(--text-2)]">Offene Team-Ausgaben · saisonübergreifend</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: "Artikel", count: group?.items.length ?? 0 },
              { label: "Ausgegeben", count: group?.quantity ?? 0 },
              { label: "Überfällig", count: group?.late ?? 0 },
              { label: "Bald fällig", count: group?.soon ?? 0 },
            ].map(entry => <div key={entry.label} className="rounded-xl border border-[var(--border)] p-3">
              <div className="text-xs text-[var(--text-2)]">{entry.label}</div>
              <div className="text-lg font-semibold tabular-nums">{number.format(entry.count)}</div>
            </div>)}
          </div>
          {!group?.items.length ? <p className="mt-3 text-sm text-[var(--text-2)]">Aktuell ist kein Material an dieses Team ausgegeben.</p> :
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {group.items.slice(0, 5).map(item => <li key={item.id} className="flex min-h-12 flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0 break-words"><strong className="text-sm">{item.title}{item.sample && " · Testartikel"}</strong>
                  <p className="text-xs text-[var(--text-2)]">{item.dates.slice(0, 2).map(([date, quantity]) => `${number.format(quantity)} · ${dateLabel(date)}`).join(" / ")}</p>
                </div>
                <span className="text-sm font-semibold tabular-nums">{number.format(item.quantity)} Stk.</span>
              </li>)}
            </ul>}
          {group && group.items.length > 5 && <p className="mt-2 text-xs text-[var(--text-2)]">5 von {number.format(group.items.length)} Artikeln</p>}
        </>}
    </section>
  );
}
