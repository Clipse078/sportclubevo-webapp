"use client";

import { useId, useState, useTransition } from "react";
import { Link2 } from "lucide-react";
import Shell from "@/components/sce/club-development/SceClubDevelopmentContextualCreateCollapsibleShell";
import { assignGoalStrategy } from "./assign-goal-strategy";

export type GoalOption = { id: string; title: string; publicReference: string | null };

export default function ExistingGoalPicker({ strategyId, goals }: {
  strategyId: string; goals: GoalOption[];
}) {
  const id = useId();
  const [open, toggle] = useState(false);
  const [query, search] = useState("");
  const [pending, start] = useTransition();
  const [error, fail] = useState(false);
  const [message, announce] = useState("");
  const matches = goals.filter(goal =>
    [goal.title, goal.publicReference].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  function add(goal: GoalOption) {
    fail(false);
    announce("");
    start(async () => {
      try {
        if (await assignGoalStrategy(goal.id, strategyId, true)) {
          search("");
          announce("Hinzugefügt: " + goal.title);
          return;
        }
      } catch { /* Keep the search open for retry. */ }
      fail(true);
    });
  }
  return <div className={open ? "w-full min-w-0" : "min-w-0"}>
    <button type="button" className="inline-flex min-h-11 items-center gap-2 text-left text-sm font-medium text-[var(--sce-primary)]"
      aria-expanded={open} aria-controls={open ? id : undefined} disabled={pending}
      onClick={() => {toggle(!open); search(""); fail(false); announce("");}}>
      <Link2 size={16} aria-hidden/>{open ? "Auswahl schliessen" : "Bestehendes Ziel hinzufügen"}
    </button>
    <Shell hideToggle expanded={open} onExpandedChange={toggle} actionLabel="Bestehendes Ziel hinzufügen"
      panelDomId={id} cardTestId="existing-goals" collapseToggleTestId="existing-goals-toggle">
      <div className="space-y-2 text-sm">
        <input type="search" className="fca-input w-full min-w-0" aria-label="Bestehende Ziele suchen"
          placeholder="Titel oder Ticketnummer" value={query} onChange={e => search(e.target.value)}/>
        <div role="status">{pending ? "Wird hinzugefügt …" : message}</div>
        {error && <div role="alert">Ziel konnte nicht hinzugefügt werden. Bitte neu laden.</div>}
        {!matches.length && <div>{goals.length ? "Keine Treffer" : "Keine weiteren Ziele verfügbar"}</div>}
        <div className="max-h-72 divide-y divide-[var(--border)] overflow-y-auto">
          {matches.map(goal => <button key={goal.id} type="button" disabled={pending}
            onClick={() => add(goal)}
            className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 py-2 text-left hover:bg-[var(--surface-2)]">
            <span className="min-w-0 flex-1 basis-44 [overflow-wrap:anywhere]">
              <small className="block text-[var(--text-2)]">{goal.publicReference}</small>{goal.title}
            </span>
            <span className="font-medium text-[var(--sce-primary)]">+ Hinzufügen</span>
          </button>)}
        </div>
      </div>
    </Shell>
  </div>;
}
