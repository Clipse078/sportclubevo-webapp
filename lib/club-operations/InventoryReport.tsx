import { InventoryReportDownload } from "./InventoryReportDownload";
import { reportStatuses, type ReportFilter, type StockReportResult } from "./inventory-report";
import type { ComponentProps } from "react";

const path = "/vereinsleitung/material";
const button = "fca-button-secondary min-h-11";
const field = "min-h-11 min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3";
const number = new Intl.NumberFormat("de-CH");
const n = (value: number) => number.format(value);
const day = (value: string) => value.split("-").reverse().join(".");
const pageSize = 25;
function url(filter: ReportFilter, page: number) {
  return path + "?" + new URLSearchParams({ sicht: "bericht", status: filter.status, q: filter.query, seite: String(page) });
}
export function InventoryReport({ report, filter, page = 1, load }: {
  report: StockReportResult; filter: ReportFilter; page?: number;
  load: ComponentProps<typeof InventoryReportDownload>["load"];
}) {
  if (!report.ok) return <section role="alert" className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
    <h2 className="font-semibold">Bestandsbericht nicht verfügbar</h2>
    <p>{report.reason === "limit" ? "Der Bestand überschreitet die Berichtsgrenze. Unvollständige Zahlen werden nicht angezeigt." :
      "Der Artikelbestand enthält widersprüchliche Daten. Bitte den Bestand prüfen."}</p>
    <a className={button + " mt-3"} href={path}>Zum Artikelbestand</a>
  </section>;
  const totals = report.totals;
  const pages = Math.max(1, Math.ceil(report.rows.length / pageSize));
  const current = Math.max(1, Math.min(pages, page));
  const offset = (current - 1) * pageSize;
  return <section aria-label="Bestandsbericht" className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div><h2 className="text-lg font-semibold">Bestandsbericht</h2><p className="text-sm text-[var(--text-2)]">Aktueller Stand · {day(report.day)} · Export enthält alle Treffer, keine Empfängerdaten.</p></div>
      <InventoryReportDownload load={load} disabled={!report.rows.length}/>
    </div>
    <form method="get" action={path} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="sicht" value="bericht"/>
      <label className="grid w-full min-w-0 gap-1 sm:w-auto"><span className="text-xs font-medium">Bestandsstatus</span>
        <select name="status" defaultValue={filter.status} className={field}>{Object.entries(reportStatuses).map(([key,label]) =>
          <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="grid w-full min-w-0 flex-1 gap-1 sm:min-w-44"><span className="text-xs font-medium">Artikel, Kategorie oder Standort</span>
        <input type="search" name="q" defaultValue={filter.query} maxLength={100} className={field} placeholder="Suchen …"/></label>
      <button className={button}>Anzeigen</button>
      {(filter.query || filter.status !== "active") && <a className={button} href={path + "?sicht=bericht"}>Zurücksetzen</a>}
    </form>
    <dl aria-label="Bestand der Treffer" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-4 xl:grid-cols-8">
      {[
        ["Artikel",totals.articles],["Gesamt",totals.total],["Verfügbar",totals.free],["Ausgegeben",totals.issued],["Reserviert",totals.reserved],
        ["Reparatur",totals.repair],["Minimum erreicht",totals.low],["Nie gezählt",totals.uncounted],
      ].map(([label,value]) => <div key={label} className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
        <dt className="text-xs text-[var(--text-2)]">{label}</dt><dd className="text-xl font-semibold tabular-nums">{n(Number(value))}</dd>
      </div>)}
    </dl>
    {!!totals.late && <p data-sce-status-tone="waiting" className="rounded-xl px-3 py-2" role="status">{n(totals.late)} Stück überfällig</p>}
    <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]">
      {!report.rows.length && <p className="p-4 text-sm">Keine Artikel für diese Auswahl.</p>}
      {report.rows.slice(offset, offset+pageSize).map(row => <article key={row.id} className="grid min-w-0 gap-3 border-b border-[var(--border)] p-3 last:border-b-0 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.8fr)_minmax(0,1fr)]">
        <div className="min-w-0"><h3 className="font-semibold">{row.title}{row.variant && " · " + row.variant}</h3>
          <p className="text-xs text-[var(--text-2)]">{[row.sample && "Testartikel",row.category,row.location].filter(Boolean).join(" · ")}</p>
          {!row.archived && row.free <= row.minimum && <span className="mt-1 inline-block rounded-md px-2 py-1 text-xs" data-sce-status-tone="waiting">Minimum {n(row.minimum)}</span>}
          {row.late > 0 && <span className="mt-1 inline-block rounded-md px-2 py-1 text-xs" data-sce-status-tone="danger">{n(row.late)} überfällig</span>}
        </div>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
          {([["Gesamt",row.total],["Verfügbar",row.free],["Ausgegeben",row.issued],["Reserviert",row.reserved],["Reparatur",row.repair]] as const).map(([label,value]) =>
            <div key={label}><dt className="text-xs text-[var(--text-2)]">{label}</dt><dd className="font-semibold tabular-nums">{n(value)}</dd></div>)}
        </dl>
        <div className="min-w-0"><p className="text-xs">Letzte Inventur · {row.lastCount ? day(row.lastCount) : "Noch nie gezählt"}</p>
          <a href={path + "?" + new URLSearchParams({ item: row.id }) + (row.archived ? "" : "#bestand-aendern")}
            className="inline-flex min-h-11 items-center font-medium text-[var(--sce-primary)] underline">{row.archived ? "Archivartikel öffnen" : "Bestand prüfen / zählen"}</a></div>
      </article>)}
    </div>
    {pages > 1 && <nav aria-label="Berichtsseiten" className="flex flex-wrap items-center justify-between gap-2">
      {current > 1 ? <a className={button} href={url(filter,current-1)}>Zurück</a> : <span/>}
      <span>{n(offset+1)}–{n(Math.min(offset+pageSize,report.rows.length))} von {n(report.rows.length)}</span>
      {current < pages ? <a className={button} href={url(filter,current+1)}>Weiter</a> : <span/>}
    </nav>}
  </section>;
}
