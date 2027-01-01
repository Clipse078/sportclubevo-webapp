import type { OwnTeamBudgetOption } from "@/lib/finance/budget/own-team-budget-authority";
import type { OwnTeamBudgetSnapshot } from "@/lib/finance/budget/own-team-budget";

type Props = { options: OwnTeamBudgetOption[]; selected: string | null; snapshot: OwnTeamBudgetSnapshot | null; view: "liste" | "kalender" };
export function OwnTeamBudgetOverview({ options, selected, snapshot, view }: Props) {
  if (!options.length) return null;
  const active = options.find(option => option.id === selected);
  const money = (minor: number, currency: string) => new Intl.NumberFormat("de-CH", { style: "currency", currency }).format(minor / 100);
  const ready = snapshot?.kind === "ready" && active ? snapshot : null;
  return <section aria-labelledby="own-team-budget-title" className="rounded-xl border border-[var(--border)] p-4 space-y-3" data-testid="own-team-budget">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="own-team-budget-title" className="text-base font-semibold">Teambudget</h2>
      <form action="/dashboard/mein-programm" method="get" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="ansicht" value={view} />
        <label className="grid gap-1 text-sm">Team und Saison
          <select name="teambudget" defaultValue={active?.id ?? options[0].id} className="min-w-0 max-w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5">
            {options.map(option => <option key={option.id} value={option.id}>{option.name} · {option.seasonName}</option>)}
          </select>
        </label>
        <button className="fca-button-secondary" type="submit">Anzeigen</button>
      </form>
    </div>
    {snapshot?.kind === "unallocated" && active ? <p role="status" className="text-sm">Noch kein geprüftes Budget zugewiesen.</p> : null}
    {snapshot?.kind === "unavailable" ? <p role="status" className="text-sm">Budget aktuell nicht verfügbar. Bitte Berechtigung und Abstimmung durch Finance prüfen lassen.</p> : null}
    {ready ? <>
      <p className="text-sm font-medium break-words">{active?.name} · {active?.seasonName}</p>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Saisonbudget", ready.approvedMinor],
          ["Gebucht", ready.bookedMinor],
          ["Offen gebunden", ready.committedMinor],
          ["Saisonrest", ready.remainderMinor],
        ].map(([label, amount]) => <div className="min-w-0 space-y-1" key={label}>
          <dt className="text-xs text-[var(--text-2)]">{label}</dt>
          <dd className="font-semibold tabular-nums break-words">{money(Number(amount), ready.currency)}</dd>
        </div>)}
      </dl>
      <div className="border-t border-[var(--border)] pt-3 space-y-1">
        <p className="text-sm font-medium">Heute budgetseitig verfügbar: {ready.currentSpendability === "FUNDED" && ready.currentRemainderMinor !== null ? money(ready.currentRemainderMinor, ready.currency) : ready.currentSpendability === "REVIEW" ? "Abstimmung ausstehend" : "Kein aktueller Finanzierungszeitraum"}</p>
        <p className="text-xs text-[var(--text-2)]">Geprüfte saisonale Zuteilungen aus {ready.sliceCount} Finanzierungsteil(en). Keine Einkaufs- oder Zahlungsfreigabe.</p>
      </div>
    </> : null}
  </section>;
}
