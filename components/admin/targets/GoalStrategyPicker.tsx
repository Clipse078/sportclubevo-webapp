"use client";

import { useId, useState, useTransition } from "react";
import { Flag } from "lucide-react";
import Link from "next/link";
import Shell from "@/components/sce/club-development/SceClubDevelopmentContextualCreateCollapsibleShell";
import { assignGoalStrategy } from "./assign-goal-strategy";

type Choice = { id: string; title: string; publicReference?: string | null; assigned?: boolean };

export default function GoalStrategyPicker({ goalId, choices, editable, compact = false }: {
  goalId: string; choices: Choice[]; editable: boolean; compact?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, search] = useState("");
  const [error, fail] = useState(false);
  const [pending, start] = useTransition();
  const assigned = choices.filter(c => c.assigned);
  const action = assigned.length ? "Zuordnung ändern" : "Strategie zuordnen";
  const matches = choices.filter(c =>
    [c.title, c.publicReference].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  function change(choice: Choice) {
    fail(false);
    start(async () => {
      try {
        if (await assignGoalStrategy(goalId, choice.id, !choice.assigned)) {
          setOpen(false);
          search("");
          return;
        }
      } catch { /* Keep the current selection visible on network failure. */ }
      fail(true);
    });
  }
  return <div className="min-w-0 text-sm font-normal [overflow-wrap:anywhere]">
    {!compact && assigned.map(c => <Link key={c.id} data-testid="target-linked-strategie"
      className="block py-1 font-medium text-[var(--sce-primary)] hover:underline"
      href={"/vereinsleitung/club-entwicklung?strategyId=" + encodeURIComponent(c.id)}>
      {c.title} <span className="text-xs text-[var(--muted)]">{c.publicReference}</span>
    </Link>)}
    {!assigned.length && !editable && "Noch nicht zugeordnet"}
    {editable && <>
      <button type="button" aria-expanded={open} aria-controls={open ? id : undefined}
        className="inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-[var(--sce-primary)] hover:underline"
        disabled={pending} onClick={() => {setOpen(!open); search(""); fail(false);}}>
        <Flag size={14} aria-hidden/>{open ? "Schliessen" : action}
      </button>
      <Shell hideToggle expanded={open} onExpandedChange={setOpen} panelDomId={id}
        cardTestId="goal-strategy-picker" collapseToggleTestId="goal-strategy-toggle" actionLabel={action}>
        {!choices.length ? <Link className="underline" href="/vereinsleitung/club-entwicklung">
          Noch keine Strategie vorhanden. Zur Vereinsentwicklung
        </Link> : <>
          {choices.length > 4 && <input type="search" className="fca-input mb-2 w-full min-w-0"
            aria-label="Strategie suchen" placeholder="Titel oder Ticketnummer" value={query}
            onChange={e => search(e.target.value)}/>}
          {!matches.length && <p>Keine Treffer</p>}
          <div className="max-h-64 overflow-y-auto">
            {matches.map(c => <button key={c.id} type="button" disabled={pending}
              className="flex min-h-11 w-full flex-wrap items-center justify-between gap-1 border-b border-[var(--border)] py-2 text-left last:border-b-0 hover:bg-[var(--surface-2)]"
              onClick={() => change(c)}>
              <span className="min-w-0">{c.title}<small className="block text-[var(--text-2)]">{c.publicReference}</small></span>
              <span className="text-xs font-semibold text-[var(--sce-primary)]">{c.assigned ? "Zuordnung lösen" : "Zuordnen"}</span>
            </button>)}
          </div>
        </>}
        {pending && <span role="status">Wird gespeichert …</span>}
        {error && <p role="alert">Zuordnung konnte nicht gespeichert werden. Bitte neu laden.</p>}
      </Shell>
    </>}
  </div>;
}
