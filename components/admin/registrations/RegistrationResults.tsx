"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

const step = 30;

// The parent keys this window by filters, keeping edits on the current page.
export function RegistrationResults<T>({ rows, children }: {
  rows: T[];
  children: (visible: T[]) => ReactNode;
}) {
  const [limit, setLimit] = useState(step);
  const table = useRef<HTMLDivElement>(null);
  const remaining = rows.length - limit;
  const pendingFocus = useRef<number | null>(null);

  useLayoutEffect(() => {
    const index = pendingFocus.current;
    if (index === null) return;
    pendingFocus.current = null;
    const opener = table.current?.querySelector<HTMLButtonElement>(
      `tbody tr:nth-child(${index + 1}) [data-open-applicant]`,
    );
    if (!opener) return;
    opener.focus({ preventScroll: true });
    opener.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [limit]);

  function more() {
    pendingFocus.current = limit;
    setLimit(limit + step);
  }

  return (
    <>
      <div ref={table}>{children(rows.slice(0, limit))}</div>
      {rows.length > step && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-3">
          <span role="status" className="text-xs text-[var(--muted)]">
            {Math.min(limit, rows.length)} von {rows.length} angezeigt
          </span>
          {remaining > 0 && (
            <button type="button" onClick={more}
              className="min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--foreground)] hover:bg-[var(--surface-2)]">
              Weitere anzeigen ({Math.min(remaining, step)})
            </button>
          )}
        </div>
      )}
    </>
  );
}
