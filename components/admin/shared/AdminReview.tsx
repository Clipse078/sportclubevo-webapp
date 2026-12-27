"use client";

import { useState, type ReactNode } from "react";
import { SceSearchField } from "@/components/sce/forms/SceSearchField";
import SceToolbarSelect from "@/components/ui/SceToolbarSelect";
import { matchesText } from "@/lib/admin/review";

type Option = [string, string, number];

export function ReviewBar({ label, query, setQuery, filter, setFilter, options, count, children, defaultFilter = "all" }: {
  label: string;
  query: string;
  setQuery: (value: string) => void;
  filter: string;
  setFilter: (value: string) => void;
  options: Option[];
  count: number;
  children?: ReactNode;
  defaultFilter?: string;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 py-2">
      <SceSearchField shellClassName="min-w-0 flex-[1_0_100%] sm:flex-[1_1_18rem]" className="min-h-11" ariaLabel={label}
        value={query} onChange={setQuery} placeholder={label} clearable />
      <SceToolbarSelect aria-label={label + " · Auswahl"} value={filter}
        wrapperClassName="max-w-full" className="min-h-11 max-w-full" onChange={e => setFilter(e.target.value)}>
        {options.map(([id, name, amount]) =>
          <option key={id} value={id}>{name} ({amount})</option>)}
      </SceToolbarSelect>
      {children}
      <span role="status" aria-atomic="true" className="text-sm text-[var(--text-2)] sm:ml-auto">
        {count ? count + " von " + options[0][2] : "Keine Treffer"}
      </span>
      {(filter !== defaultFilter || query) && (
        <button type="button" className="fca-button-secondary" onClick={() => {
          setFilter(defaultFilter); setQuery("");
        }}>Filter zurücksetzen</button>
      )}
    </div>
  );
}

export function SeasonReview({ rows }: {
  rows: { id: string; text: string; status: string; card: ReactNode }[];
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const counts = (key: string) => rows.filter(row => row.status === key).length;
  const current = rows.filter(row => row.status === "AKTUELL");
  const visible = new Set(rows.filter(row => (filter === "all" || row.status === filter)
    && matchesText(row.text, query)).map(row => row.id));
  return (
    <>
      <p className="text-sm font-medium" role="status">
        {current.length === 1 ? "Aktuelle Saison · " + current[0].text :
          current.length ? "Mehrere Saisons sind als aktuell markiert. Bitte prüfe die Auswahl." :
          "Noch keine aktuelle Saison ausgewählt."}
      </p>
      <ReviewBar label="Saison suchen" query={query} setQuery={setQuery} filter={filter}
        setFilter={setFilter} count={visible.size} options={[
          ["all", "Alle Saisons", rows.length], ["AKTUELL", "Aktuell", current.length],
          ["ZUKUENFTIG", "Zukünftig", counts("ZUKUENFTIG")],
          ["VERGANGEN", "Vergangen", counts("VERGANGEN")],
        ]} />
      {rows.map(row => <div key={row.id} hidden={!visible.has(row.id)}>{row.card}</div>)}
    </>
  );
}
