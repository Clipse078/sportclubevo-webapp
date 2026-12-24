"use client";

import { useState } from "react";
import type { ReactNode } from "react";

export const squadButton = "min-h-11 max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--foreground)] focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] disabled:opacity-50";
export const squadPageSize = 12;

export function SquadPages<T>({ rows, label, children }: {
  rows: T[];
  label: string;
  children: (page: T[]) => ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const last = Math.max(0, Math.ceil(rows.length / squadPageSize) - 1);
  const page = Math.min(index, last);
  const start = page * squadPageSize;
  const visible = rows.slice(start, start + squadPageSize);
  return (
    <>
      {last > 0 && (
        <div role="group" aria-label={label + " · Seiten"} className="flex min-w-0 flex-wrap items-center gap-2 py-2">
          <span role="status" className="mr-auto text-xs text-[var(--muted)]">
            {start + 1}–{start + visible.length} von {rows.length}
          </span>
          <button type="button" className={squadButton} disabled={!page} onClick={() => setIndex(page - 1)}>Vorherige</button>
          <button type="button" className={squadButton} disabled={page === last} onClick={() => setIndex(page + 1)}>Nächste</button>
        </div>
      )}
      {children(visible)}
    </>
  );
}
