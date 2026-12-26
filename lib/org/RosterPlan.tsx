"use client";

import { useMemo, useState } from "react";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { projectRoster, proposalConflict, type PlanningRow, type PlanningTeam } from "./roster-planning";

const field = "min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const secondary = "fca-button-secondary min-h-11";
const pageSize = 20;

type Props = {
  rows: PlanningRow[];
  currentTeams: PlanningTeam[];
  upcomingTeams: PlanningTeam[];
  currentName: string;
  upcomingName?: string;
};

export function RosterPlan({ rows, currentTeams, upcomingTeams, currentName, upcomingName }: Props) {
  const [query, search] = useState("");
  const [onlyOpen, filterOpen] = useState(false);
  const [offset, move] = useState(0);
  const [selected, select] = useState<ReadonlySet<string>>(() => new Set());
  const [proposals, propose] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [targetId, chooseTarget] = useState("");
  const [message, announce] = useState("");
  const current = useMemo(() => new Map(currentTeams.map(team => [team.id, team.name])), [currentTeams]);
  const targets = useMemo(() => new Map(upcomingTeams.map(team => [team.id, team])), [upcomingTeams]);
  const totals = useMemo(() => projectRoster(rows, upcomingTeams, proposals), [rows, upcomingTeams, proposals]);
  const previousSizes = useMemo(() => {
    const stableIds = new Map(currentTeams.map(team => [team.id, team.teamId]));
    const sizes = new Map<string, { name: string; count: number }>(
      currentTeams.flatMap(team => team.teamId ? [[team.teamId, { name: team.name, count: 0 }] as const] : []),
    );
    for (const row of rows) {
      for (const seasonTeam of new Set(row.current)) {
        const id = stableIds.get(seasonTeam);
        const size = id ? sizes.get(id) : undefined;
        if (size) size.count++;
      }
    }
    return sizes;
  }, [rows, currentTeams]);
  const index = useMemo(() => rows.map(row => ({
    row,
    text: [row.name, ...row.current.map(id => current.get(id)), ...row.upcoming.map(id => targets.get(id)?.name)]
      .join(" ").toLocaleLowerCase("de-CH"),
  })), [rows, current, targets]);
  const term = query.trim().toLocaleLowerCase("de-CH");
  const openCount = rows.filter(row => !row.upcoming.length && !proposals.has(row.id)).length;
  const matches = index.filter(({ row, text }) => text.includes(term) &&
    (!onlyOpen || !row.upcoming.length && !proposals.has(row.id))).map(({ row }) => row);
  const start = offset < matches.length ? offset : 0;
  const visible = matches.slice(start, start + pageSize);
  const choice = targets.get(targetId);
  const batch = rows.filter(row => selected.has(row.id));
  const blocked = choice ? batch.filter(row => proposalConflict(row, choice)) : [];
  const visibleOptions = visible.filter(row => !row.upcoming.length);
  const allVisible = visibleOptions.length > 0 && visibleOptions.every(row => selected.has(row.id));

  function toggle(ids: string[], checked: boolean) {
    select(previous => {
      const next = new Set(previous);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
    announce("");
  }

  function addBatch() {
    if (!choice || !batch.length || blocked.length) return;
    propose(previous => {
      const next = new Map(previous);
      for (const row of batch) next.set(row.id, choice.id);
      return next;
    });
    select(new Set());
    announce(batch.length === 1 ? "Ein Vorschlag in der Vorschau." : batch.length + " Vorschläge in der Vorschau.");
  }

  function changeProposal(row: PlanningRow, teamId: string) {
    const team = targets.get(teamId);
    propose(previous => {
      const next = new Map(previous);
      if (!team) next.delete(row.id);
      else if (!proposalConflict(row, team)) next.set(row.id, team.id);
      return next;
    });
    announce("");
  }

  return <section className="space-y-4 text-sm [overflow-wrap:anywhere]" aria-label="Saisonvergleich">
    <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
      <strong>Ungespeicherte Vorschau.</strong> Vorschläge gehen beim Neuladen oder Verlassen der Ansicht verloren.
    </p>
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <input type="search" aria-label="Kader durchsuchen" placeholder="Name oder Team suchen" value={query}
        autoComplete="off" maxLength={100} className={field + " sm:max-w-xs"}
        onChange={event => { search(event.target.value); move(0); }} />
      {upcomingName && <label className="flex min-h-11 cursor-pointer items-center gap-2">
        <NativeSwitch checked={onlyOpen} onChange={event => { filterOpen(event.target.checked); move(0); }} />
        Noch offen · {openCount}
      </label>}
      <p role="status" className="ml-auto tabular-nums">{matches.length} {matches.length === 1 ? "Person" : "Personen"}</p>
    </div>
    {upcomingName && <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={secondary} disabled={!visibleOptions.length}
        onClick={() => toggle(visibleOptions.map(row => row.id), !allVisible)}>
        {allVisible ? "Seite abwählen" : "Seite auswählen"}
      </button>
      {selected.size > 0 && <>
        <label className="min-w-0 grow sm:max-w-xs">
          <span className="sr-only">Zielteam für Auswahl</span>
          <select className={field} value={targetId} onChange={event => { chooseTarget(event.target.value); announce(""); }}>
            <option value="">Zielteam für {selected.size} auswählen</option>
            {upcomingTeams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </label>
        <button type="button" className={secondary} disabled={!choice || blocked.length > 0}
          onClick={addBatch}>Auswahl vorschlagen</button>
        <button type="button" className="min-h-11 px-2 underline" onClick={() => select(new Set())}>Auswahl löschen</button>
      </>}
      {choice && blocked.length > 0 && <details className="basis-full rounded-xl bg-amber-50 px-3 text-amber-950">
        <summary className="min-h-11 cursor-pointer py-3">{blocked.length} {blocked.length === 1 ? "Konflikt" : "Konflikte"} für {choice.name}</summary>
        <ul className="pl-4 pb-3">{blocked.map(row => <li key={row.id} className="flex items-center gap-2 py-1">
          <PersonAvatar name={row.name} imageUrl={row.imageUrl} size={24} />
          <span>{row.name} · {proposalConflict(row, choice)}</span>
        </li>)}</ul>
      </details>}
      {message && <p role="status" className="basis-full">{message}</p>}
    </div>}
    {upcomingTeams.length > 0 && <details className="rounded-2xl border border-[var(--border)] px-3">
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">Voraussichtliche Kadergrössen · {upcomingName}{proposals.size > 0 && " · " + proposals.size + " vorgeschlagen"}</summary>
      <ul className="max-h-64 divide-y divide-[var(--border)] overflow-y-auto overscroll-contain sm:max-h-80"
        tabIndex={0} aria-label="Kadergrössen pro Team">
        {upcomingTeams.map(team => {
          const count = totals.get(team.id)!;
          const prior = team.teamId ? previousSizes.get(team.teamId) : undefined;
          return <li key={team.id} className="grid grid-cols-2 items-start gap-x-3 gap-y-1 py-2 sm:grid-cols-3">
            <strong className="col-span-2 sm:col-span-1">{team.name}</strong>
            <span className="tabular-nums">{currentName} · {prior ? prior.count + " im Kader" + (prior.name !== team.name ? " · " + prior.name : "") : "Ohne Team"}</span>
            <span className="tabular-nums">{upcomingName} · {count.current} im Kader{count.proposed > 0 &&
              <> + {count.proposed} vorgeschlagen · <strong>{count.current + count.proposed} geplant</strong></>}</span>
          </li>;
        })}
      </ul>
    </details>}
    <div className="overflow-hidden rounded-2xl border border-[var(--border)]">
      <div className="hidden gap-3 bg-[var(--surface-2)] px-3 py-2 font-semibold md:grid md:grid-cols-[1.05fr_1fr_1fr]">
        <span>Spielerinnen und Spieler</span><span>{currentName}</span><span>{upcomingName ?? "Folgesaison"}</span>
      </div>
      {!visible.length && <p className="p-3">{rows.length ? "Keine passenden Personen." : "In diesen Saisons sind keine aktiven Kader erfasst."}</p>}
      {visible.map(row => {
        const proposed = proposals.get(row.id) ?? "";
        const assessment = row.upcoming.length
          ? row.upcoming.map(id => targets.get(id)?.name).filter(Boolean).join(" · ") : "Noch offen";
        return <div key={row.id} className="grid grid-cols-2 items-start gap-2 border-t border-[var(--border)] p-3 md:grid-cols-[1.05fr_1fr_1fr] md:gap-3">
          <div className="col-span-2 flex min-w-0 items-center gap-2 md:col-span-1">
            {upcomingName && !row.upcoming.length && <label className="flex min-h-11 shrink-0 cursor-pointer items-center">
              <NativeSwitch aria-label={row.name + " auswählen"} checked={selected.has(row.id)}
                onChange={event => toggle([row.id], event.target.checked)} />
            </label>}
            <PersonAvatar name={row.name} imageUrl={row.imageUrl} size={28} />
            <strong className="min-w-0">{row.name}</strong>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[color:var(--text-2)] md:sr-only">{currentName}</p>
            <p>{row.current.map(id => current.get(id)).filter(Boolean).join(" · ") || "Ohne Eintrag"}</p>
            {row.current.length > 1 && <p className="text-xs text-amber-900">Mehrere Teams</p>}
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-[color:var(--text-2)] md:sr-only">{upcomingName ?? "Folgesaison"}</p>
            {upcomingName && !row.upcoming.length ?
              <select aria-label={"Zielteam für " + row.name} className={field} value={proposed}
                onChange={event => changeProposal(row, event.target.value)}>
                <option value="">Noch offen</option>
                {upcomingTeams.map(team => {
                  const conflict = proposalConflict(row, team);
                  return <option key={team.id} value={team.id} disabled={Boolean(conflict)}>
                    {team.name}{conflict ? " · " + conflict : ""}
                  </option>;
                })}
              </select> : <p>{upcomingName ? assessment : "Keine Folgesaison"}</p>}
            {proposed && <p className="text-xs text-[color:var(--text-2)]">Vorschlag</p>}
            {row.upcoming.length > 1 && <p className="font-semibold text-amber-900">Mehrere Zielteams prüfen</p>}
          </div>
        </div>;
      })}
      {matches.length > pageSize && <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] px-3 py-2">
        <button type="button" className={secondary} disabled={!start} onClick={() => move(start - pageSize)}>Zurück</button>
        <span>{start + 1}–{Math.min(start + pageSize, matches.length)} von {matches.length}</span>
        <button type="button" className={secondary} disabled={start + pageSize >= matches.length}
          onClick={() => move(start + pageSize)}>Weiter</button>
      </div>}
    </div>
    {proposals.size > 0 && <button type="button" className={secondary}
      onClick={() => { propose(new Map()); announce(""); }}>Vorschläge verwerfen · {proposals.size}</button>}
  </section>;
}
