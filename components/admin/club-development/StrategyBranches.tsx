"use client";

import { ChevronDown } from "lucide-react";
import { useId, type ReactNode } from "react";

type Branch = { id: string; title: string; goals: readonly unknown[] };

export default function StrategyBranches({ branches, active, destination, onSelect, disabled, children }: {
  branches: readonly Branch[];
  active: string;
  destination?: (id: string) => ((transfer: DataTransfer) => void) | undefined;
  onSelect: (id: string) => void;
  disabled: boolean;
  children: ReactNode;
}) {
  const uid = useId();
  return (
    <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-white">
      {branches.map(({id,title,goals},index) => {
        const drop = destination?.(id);
        const open = id === active;
        const panel = uid + "-" + index;
        return (
          <div key={id}>
            <button type="button" disabled={disabled} aria-expanded={open} aria-controls={panel}
              onDragOver={drop ? event => { event.preventDefault(); event.dataTransfer.dropEffect = "link"; } : undefined}
              onDrop={drop ? event => { event.preventDefault(); drop(event.dataTransfer); } : undefined}
              onClick={() => onSelect(open ? "" : id)}
              className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left hover:bg-[var(--surface-2)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--sce-primary)] aria-expanded:bg-[var(--surface-2)]">
              <ChevronDown aria-hidden size={18} className={open ? "shrink-0 text-[var(--sce-primary)]" : "shrink-0 -rotate-90"} />
              <span className="min-w-0 flex-1 text-sm font-semibold [overflow-wrap:anywhere]">{title}</span>
              {drop && <span className="rounded-lg bg-orange-50 px-2 py-1 text-xs font-semibold text-[var(--sce-primary)]">+ Verknüpfen</span>}
              <span className="text-xs tabular-nums text-[var(--text-2)]">{goals.length} {goals.length === 1 ? "Ziel" : "Ziele"}</span>
            </button>
            <div id={panel} hidden={!open}>{open ? children : null}</div>
          </div>
        );
      })}
    </div>
  );
}
