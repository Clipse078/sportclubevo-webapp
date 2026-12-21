"use client";

import { useState } from "react";
import { Search } from "lucide-react";

type Entry = {
  status: string;
  person: { firstName: string; lastName: string; displayName: string | null };
  roleLabel?: string | null;
  positionLabel?: string | null;
  shirtNumber?: number | null;
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

export function useRosterFilter<T extends Entry>(
  members: T[],
  options: { value: string; label: string }[],
  kind: "Spieler" | "Trainer",
) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const tokens = normalize(query).split(/\s+/);
  const results = members.filter((item) => {
    if (status && item.status !== status) return false;
    const { firstName, lastName, displayName } = item.person;
    const haystack = normalize([firstName, lastName, displayName, item.positionLabel,
      item.roleLabel, item.shirtNumber != null ? "#" + item.shirtNumber : null].join(" "));
    return tokens.every((part) => haystack.includes(part));
  });
  const filtered = Boolean(query || status);
  const statusLabel = (value: string) => options.find((opt) => opt.value === value)?.label ?? value;
  const field = "min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-white px-3 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]";
  const controls = members.length > 4 || filtered ? (
    <div className="mb-2 grid min-w-0 gap-2 grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
      <label className="relative min-w-0">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-3.5 size-4 text-[var(--muted)]" />
        <input type="search" className={field + " pl-10"} aria-label={kind + " suchen"}
          placeholder={kind === "Spieler" ? "Name, Position oder Nummer" : "Name oder Rolle"}
          value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <select aria-label={kind + "status"} className={field} value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="">Alle Status</option>
        {options.map(({ value, label }) => (
          <option key={value} value={value}>{label} ({members.filter((m) => m.status === value).length})</option>
        ))}
      </select>
      {filtered && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 text-sm col-span-full">
          <span role="status">{results.length ? results.length + " von " + members.length : "Keine Treffer"}</span>
          <button type="button" className="min-h-11 rounded-lg font-semibold text-[var(--sce-primary)] hover:underline focus-visible:outline-2"
            onClick={() => { setQuery(""); setStatus(""); }}>Filter zurücksetzen</button>
        </div>
      )}
    </div>
  ) : null;
  return { results, controls, statusLabel };
}
