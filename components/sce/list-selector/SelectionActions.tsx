"use client";

type Props = {
  total: number;
  selected: number;
  add?: () => void;
  remove?: () => void;
  disabled?: boolean;
  scope?: string;
};

export function SelectionActions({total,selected,add,remove,disabled,scope="geladene Treffer"}:Props) {
  if (!total) return null;
  const button = "min-h-11 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium hover:bg-[var(--surface-2)] disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]";
  return <div role="group" aria-label="Mehrfachauswahl" className="flex flex-wrap items-center gap-2 py-1">
    <span className="mr-auto text-xs text-[var(--muted)]" role="status">
      {selected} von {total} · {scope}
    </span>
    {add && <button className={button} type="button" disabled={disabled || selected===total} onClick={add}>Alle {total} auswählen</button>}
    {remove && <button className={button} type="button" disabled={disabled || !selected} onClick={remove}>{selected} abwählen</button>}
  </div>;
}
