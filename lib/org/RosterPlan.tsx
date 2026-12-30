"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import {
  isPlannedRosterStatus, PLANNED_ROSTER_STATUSES, PLANNED_ROSTER_STATUS_LABELS, placementStatus, projectRoster, proposalConflict, ROSTER_PUBLISH_BATCH, type PlannedRosterStatus, type PublishRosterDraftResult, type PlanningRow, type PlanningTeam, type RosterDraft,
  type RosterProposal, type SaveRosterDraftResult,
} from "./roster-planning";

const field = "min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const secondary = "fca-button-secondary min-h-11";
const pageSize = 20;

type Props = {
  rows: PlanningRow[];
  currentTeams: PlanningTeam[];
  upcomingTeams: PlanningTeam[];
  currentName: string;
  upcomingName?: string;
  initialTeamId?: string;
  draft?: RosterDraft;
  saveDraftAction?: (revision: number, proposals: RosterProposal[]) => Promise<SaveRosterDraftResult>;
  publishDraftAction?: (revision: number, proposals: RosterProposal[], confirmed: boolean) => Promise<PublishRosterDraftResult>;
};

export function RosterPlan({ rows: sourceRows, currentTeams, upcomingTeams, currentName, upcomingName, initialTeamId, draft, saveDraftAction, publishDraftAction }: Props) {
  const [published, setPublished] = useState<ReadonlyMap<string, RosterProposal>>(() => new Map());
  useEffect(() => { setPublished(new Map()); }, [sourceRows]);
  const rows = useMemo(() => sourceRows.map(row => {
    const target = published.get(row.id);
    return target && !row.upcoming.length ? {...row, upcoming:[target.teamSeasonId, ...(target.secondaryTeamSeasonId ? [target.secondaryTeamSeasonId] : [])], upcomingPrimary:target.teamSeasonId} : row;
  }), [sourceRows, published]);
  const busy = useRef(false);
  const [reviewing, setReviewing] = useState(false);
  const [query, search] = useState("");
  const [teamFilter, setTeamFilter] = useState(initialTeamId ?? "");
  const [filter, setFilter] = useState<"all" | "open" | "conflicts">("all");
  const [offset, move] = useState(0);
  const [selected, select] = useState<ReadonlySet<string>>(() => new Set());
  const [saved, setSaved] = useState(() => ({
    revision: draft?.revision ?? 0,
    proposals: new Map(draft?.proposals.map(entry => [entry.personId, entry.teamSeasonId])),
    additional: new Map(draft?.proposals.flatMap(entry => entry.secondaryTeamSeasonId ? [[entry.personId, entry.secondaryTeamSeasonId] as const] : [])),
    statuses: new Map<string, PlannedRosterStatus>(draft?.proposals.flatMap(entry => entry.status && entry.status !== "ACTIVE" ? [[entry.personId, entry.status] as const] : [])),
    hiddenCount: draft?.hiddenCount ?? 0,
  }));
  const [proposals, propose] = useState<ReadonlyMap<string, string>>(() => new Map(saved.proposals));
  const [additional, proposeAdditional] = useState<ReadonlyMap<string, string>>(() => new Map(saved.additional));
  const [statuses, proposeStatus] = useState<ReadonlyMap<string, PlannedRosterStatus>>(() => new Map(saved.statuses));
  const [saving, runSave] = useTransition();
  const [saveError, setSaveError] = useState("");
  const [targetId, chooseTarget] = useState("");
  const [message, announce] = useState("");
  const current = useMemo(() => new Map(currentTeams.map(team => [team.id, team.name])), [currentTeams]);
  const targets = useMemo(() => new Map(upcomingTeams.map(team => [team.id, team])), [upcomingTeams]);
  const totals = useMemo(() => projectRoster(rows, upcomingTeams, proposals, additional), [rows, upcomingTeams, proposals, additional]);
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
  const proposalConflicts = useMemo(() => {
    const conflicts = new Map<string, string>();
    if (!proposals.size) return conflicts;
    const people = new Map(rows.map(row => [row.id, row]));
    for (const [id, teamId] of proposals) {
      const row = people.get(id);
      const target = targets.get(teamId);
      const conflict = row?.current.length && target ? proposalConflict(row, target) : "Zuordnung prüfen";
      const extraId = additional.get(id);
      const extra = extraId ? targets.get(extraId) : undefined;
      const extraConflict = extraId && (!row || !extra || extraId === teamId ? "Zusatzteam prüfen" : proposalConflict(row, extra));
      if (conflict || extraConflict) conflicts.set(id, conflict || extraConflict || "Zusatzteam prüfen");
    }
    return conflicts;
  }, [rows, targets, proposals, additional]);
  const assignmentConflicts = useMemo(() => new Set(rows.filter(row =>
    placementStatus(row.current, row.currentPrimary).needsReview ||
    placementStatus(row.upcoming, row.upcomingPrimary).needsReview).map(row => row.id)), [rows]);
  const term = query.trim().toLocaleLowerCase("de-CH");
  const inTeam = (row: PlanningRow) => !teamFilter || row.current.includes(teamFilter);
  const scopedConflictCount = rows.filter(row => inTeam(row) && (assignmentConflicts.has(row.id) || proposalConflicts.has(row.id))).length;
  const openCount = rows.filter(row => inTeam(row) && row.current.length && !row.upcoming.length && !proposals.has(row.id)).length;
  const matches = index.filter(({ row, text }) => text.includes(term) && inTeam(row) &&
    (filter !== "open" || row.current.length > 0 && !row.upcoming.length && !proposals.has(row.id)) &&
    (filter !== "conflicts" || (proposalConflicts.has(row.id) || assignmentConflicts.has(row.id)))).map(({ row }) => row);
  const start = offset < matches.length ? offset : 0;
  const visible = matches.slice(start, start + pageSize);
  const choice = targets.get(targetId);
  const batch = rows.filter(row => selected.has(row.id));
  const blocked = choice ? batch.filter(row => proposalConflict(row, choice)) : [];
  const visibleOptions = visible.filter(row => row.current.length && !row.upcoming.length);
  const allVisible = visibleOptions.length > 0 && visibleOptions.every(row => selected.has(row.id));
  const canSave = Boolean(saveDraftAction);
  const dirty = saved.hiddenCount > 0 || proposals.size !== saved.proposals.size ||
    Array.from(proposals).some(([id, team]) => saved.proposals.get(id) !== team) ||
    additional.size !== saved.additional.size || Array.from(additional).some(([id, team]) => saved.additional.get(id) !== team) ||
    statuses.size !== saved.statuses.size || Array.from(statuses).some(([id, status]) => saved.statuses.get(id) !== status);
  const conflicts = proposalConflicts.size;
  const entries = useMemo(() => Array.from(proposals, ([personId, teamSeasonId]) => ({
    personId, teamSeasonId, ...(additional.has(personId) ? { secondaryTeamSeasonId: additional.get(personId)! } : {}),
    ...(statuses.has(personId) ? { status: statuses.get(personId)! } : {}),
  })), [proposals, additional, statuses]);
  const reviewItems = entries.slice(0, ROSTER_PUBLISH_BATCH);
  const canPublish = Boolean(publishDraftAction && !dirty && !conflicts && saved.revision && reviewItems.length);
  const names = useMemo(() => new Map(rows.map(row => [row.id, row.name])), [rows]);

  async function publish() {
    if (!publishDraftAction || !canPublish || !reviewing || busy.current) return;
    busy.current = true;
    setSaveError("");
    runSave(async () => {
      try {
        const result = await publishDraftAction(saved.revision, reviewItems, true);
        if (!result.ok) { setSaveError(result.message); return; }
        const next = new Map(proposals);
        const ids = new Set(result.published.map(entry => entry.personId));
        const nextAdditional = new Map(additional);
        const nextStatuses = new Map(statuses);
        for (const id of ids) { next.delete(id); nextAdditional.delete(id); nextStatuses.delete(id); }
        setSaved({ revision:result.revision, proposals:next, additional:nextAdditional, statuses:nextStatuses, hiddenCount:0 });
        propose(next);
        proposeAdditional(nextAdditional);
        proposeStatus(nextStatuses);
        select(previous => new Set([...previous].filter(id => !ids.has(id))));
        setPublished(previous => new Map([...previous, ...result.published.map(entry => [entry.personId,entry] as const)]));
        setReviewing(false);
        announce(result.published.length + " Zuweisungen intern übernommen.");
      } catch {
        setSaveError("Kader konnte nicht übernommen werden. Bitte den Stand neu laden.");
      } finally { busy.current = false; }
    });
  }

  function saveDraft() {
    if (!saveDraftAction || !dirty || conflicts || busy.current || reviewing) return;
    busy.current = true;
    setSaveError("");
    const snapshot = new Map(proposals);
    const extraSnapshot = new Map(additional);
    const statusSnapshot = new Map(statuses);
    runSave(async () => {
      try {
        const result = await saveDraftAction(saved.revision, entries);
        if (!result.ok) { setSaveError(result.message); return; }
        setSaved({ revision: result.revision, proposals: snapshot, additional: extraSnapshot, statuses: statusSnapshot, hiddenCount: 0 });
      } catch {
        setSaveError("Der Entwurf konnte gerade nicht gespeichert werden.");
      } finally { busy.current = false; }
    });
  }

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
    if (!choice || !batch.length || blocked.length || busy.current || reviewing) return;
    propose(previous => {
      const next = new Map(previous);
      for (const row of batch) next.set(row.id, choice.id);
      return next;
    });
    proposeAdditional(previous => {
      const next = new Map(previous);
      for (const row of batch) if (next.get(row.id) === choice.id) next.delete(row.id);
      return next;
    });
    select(new Set());
    announce(batch.length === 1 ? "Ein Vorschlag in der Vorschau." : batch.length + " Vorschläge in der Vorschau.");
  }

  function changeProposal(row: PlanningRow, teamId: string) {
    if (busy.current || reviewing) return;
    const team = targets.get(teamId);
    if (team && proposalConflict(row, team)) return;
    proposeAdditional(previous => {
      const next = new Map(previous);
      if (!team || next.get(row.id) === team.id) next.delete(row.id);
      return next;
    });
    if (!team) proposeStatus(previous => { const next = new Map(previous); next.delete(row.id); return next; });
    propose(previous => {
      const next = new Map(previous);
      if (!team) next.delete(row.id);
      else if (!proposalConflict(row, team)) next.set(row.id, team.id);
      return next;
    });
    announce("");
  }

  function changeAdditional(row: PlanningRow, teamId: string) {
    if (busy.current || reviewing || !proposals.has(row.id)) return;
    const team = targets.get(teamId);
    if (team && (team.id === proposals.get(row.id) || proposalConflict(row, team))) return;
    proposeAdditional(previous => {
      const next = new Map(previous);
      if (team) next.set(row.id, team.id);
      else next.delete(row.id);
      return next;
    });
  }

  function changeStatus(row: PlanningRow, status: string) {
    if (busy.current || reviewing || !proposals.has(row.id) || !isPlannedRosterStatus(status)) return;
    proposeStatus(previous => {
      const next = new Map(previous);
      if (status === "ACTIVE") next.delete(row.id); else next.set(row.id, status);
      return next;
    });
  }

  return <section className="space-y-4 text-sm [overflow-wrap:anywhere]" aria-label="Saisonvergleich">
    {canSave ? <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
      <div className="min-w-0 flex-1">
        <strong>Privater Entwurf</strong>
        <p role="status">{dirty ? "Ungespeicherte Änderungen" : saved.revision ? "Entwurf gespeichert" : "Noch kein Entwurf gespeichert"}</p>
        <p className="text-xs text-[color:var(--text-2)]">Nur für Sie sichtbar. Vorschläge werden nicht als Zuweisungen übernommen.</p>
      </div>
      <button type="button" className="fca-button-primary min-h-11" disabled={saving || reviewing || !dirty || conflicts > 0}
        onClick={saveDraft}>{saving ? "Speichert …" : "Entwurf speichern"}</button>
      {publishDraftAction && <button type="button" className={secondary}
        disabled={saving || reviewing || !canPublish}
        onClick={() => { setReviewing(true); setSaveError(""); }}>Kader übernehmen</button>}
      {reviewing && <div className="basis-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-3 space-y-2" role="region" aria-label="Kaderübernahme bestätigen">
        <strong>{reviewItems.length} {reviewItems.length === 1 ? "Person" : "Personen"} in die Saison {upcomingName} übernehmen</strong>
        <p className="text-xs">Diese Vorschläge werden als interne Haupt- und gewählte Zusatzteam-Zuweisungen gespeichert. Bestehende Zuweisungen und Website-Sichtbarkeit bleiben unverändert.</p>
        {proposals.size > reviewItems.length && <p className="text-xs">{proposals.size - reviewItems.length} weitere Vorschläge bleiben im Entwurf.</p>}
        <ul className="max-h-60 overflow-y-auto divide-y divide-[var(--border)]">{reviewItems.map(entry => <li key={entry.personId} className="py-2">
          {names.get(entry.personId)} <span className="text-[var(--text-2)]">→ Hauptteam: {targets.get(entry.teamSeasonId)?.name}{entry.secondaryTeamSeasonId && <> · Zusatzteam: {targets.get(entry.secondaryTeamSeasonId)?.name}</>} · {PLANNED_ROSTER_STATUS_LABELS[entry.status ?? "ACTIVE"]}</span>
        </li>)}</ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="fca-button-primary min-h-11" disabled={saving || !canPublish} onClick={publish}>Jetzt intern übernehmen</button>
          <button type="button" className={secondary} disabled={saving} onClick={() => setReviewing(false)}>Abbrechen</button>
        </div>
      </div>}
      {conflicts > 0 && <p role="alert" className="basis-full">Vor dem Speichern {conflicts} {conflicts === 1 ? "Konflikt" : "Konflikte"} lösen.</p>}
      {saved.hiddenCount > 0 && <p className="basis-full">{saved.hiddenCount} veraltete Vorschläge werden beim Speichern entfernt.</p>}
      {saveError && <p role="alert" className="basis-full text-red-800">{saveError}</p>}
    </div> : <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
      <strong>Ungespeicherte Vorschau.</strong> Vorschläge gehen beim Neuladen oder Verlassen der Ansicht verloren.
    </p>}
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      <label className="min-w-0 w-full sm:w-auto">
        <span className="sr-only">Ausgangsteam filtern</span>
        <select className={field} value={teamFilter} onChange={event => {
          setTeamFilter(event.target.value); move(0); select(new Set()); announce("");
        }}>
          <option value="">Alle Ausgangsteams</option>
          {currentTeams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
      </label>
      <input type="search" aria-label="Kader durchsuchen" placeholder="Name oder Team suchen" value={query}
        autoComplete="off" maxLength={100} className={field + " sm:max-w-xs"}
        onChange={event => { search(event.target.value); move(0); }} />
      {upcomingName && <label className="flex min-h-11 cursor-pointer items-center gap-2">
        <NativeSwitch checked={filter === "open"} onChange={event => { setFilter(event.target.checked ? "open" : "all"); move(0); }} />
        Noch offen · {openCount}
      </label>}
      {(scopedConflictCount > 0 || filter === "conflicts") && <label className="flex min-h-11 cursor-pointer items-center gap-2">
        <NativeSwitch checked={filter === "conflicts"}
          onChange={event => { setFilter(event.target.checked ? "conflicts" : "all"); move(0); }} />
        Prüfen · {scopedConflictCount}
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
        const plannedTeam = targets.get(proposed);
        const conflict = proposalConflicts.get(row.id);

        return <div key={row.id} className="grid grid-cols-2 items-start gap-2 border-t border-[var(--border)] p-3 md:grid-cols-[1.05fr_1fr_1fr] md:gap-3">
          <div className="col-span-2 flex min-w-0 items-center gap-2 md:col-span-1">
            {upcomingName && row.current.length > 0 && !row.upcoming.length && <label className="flex min-h-11 shrink-0 cursor-pointer items-center">
              <NativeSwitch aria-label={row.name + " auswählen"} checked={selected.has(row.id)}
                onChange={event => toggle([row.id], event.target.checked)} />
            </label>}
            <PersonAvatar name={row.name} imageUrl={row.imageUrl} size={28} />
            <strong className="min-w-0">{row.name}</strong>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-[color:var(--text-2)] md:sr-only">{currentName}</p>
            <Placement ids={row.current} primary={row.currentPrimary} name={id => current.get(id)} />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-[color:var(--text-2)] md:sr-only">{upcomingName ?? "Folgesaison"}</p>
            {upcomingName && row.current.length > 0 && !row.upcoming.length ?
              <><select aria-label={"Zielteam für " + row.name} className={field} value={proposed} disabled={saving || reviewing}
                onChange={event => changeProposal(row, event.target.value)}>
                <option value="">Noch offen</option>
                {upcomingTeams.map(team => {
                  const conflict = proposalConflict(row, team);
                  return <option key={team.id} value={team.id} disabled={Boolean(conflict)}>
                    {team.name}{conflict ? " · " + conflict : ""}
                  </option>;
                })}
              </select>{proposed && <select aria-label={"Zusatzteam für " + row.name} className={field} value={additional.get(row.id) ?? ""}
                disabled={saving || reviewing} onChange={event => changeAdditional(row, event.target.value)}>
                <option value="">Kein Zusatzteam</option>
                {upcomingTeams.filter(team => team.id !== proposed).map(team => <option key={team.id} value={team.id} disabled={Boolean(proposalConflict(row, team))}>{team.name}</option>)}
              </select>}{proposed && <label className="block text-xs text-[color:var(--text-2)]">Spielerstatus
                <select aria-label={"Spielerstatus für " + row.name} className={field} value={statuses.get(row.id) ?? "ACTIVE"}
                  disabled={saving || reviewing} onChange={event => changeStatus(row, event.target.value)}>
                  {PLANNED_ROSTER_STATUSES.map(status => <option key={status} value={status}>{PLANNED_ROSTER_STATUS_LABELS[status]}</option>)}
                </select>{additional.has(row.id) && <span className="block">Gilt für beide neuen Zuweisungen.</span>}
              </label>}</> : upcomingName ? <Placement ids={row.upcoming} primary={row.upcomingPrimary}
                name={id => targets.get(id)?.name} future /> : <p>Keine Folgesaison</p>}
            {proposed && (conflict ? <div className="text-amber-950">
              <p>{plannedTeam?.name} · {conflict}</p>
              <button type="button" className="min-h-11 underline" onClick={() => changeProposal(row, "")}>Vorschlag entfernen</button>
            </div> : <p className="text-xs text-[color:var(--text-2)]">Vorschlag</p>)}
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
    <div className="flex flex-wrap gap-2">
      {proposals.size > 0 && <button type="button" className={secondary}
        disabled={saving || reviewing} onClick={() => { propose(new Map()); proposeAdditional(new Map()); proposeStatus(new Map()); announce(""); }}>
        {canSave ? "Vorschläge leeren" : "Vorschläge verwerfen"} · {proposals.size}
      </button>}
      {canSave && dirty && <button type="button" className={secondary}
        disabled={saving || reviewing} onClick={() => { propose(new Map(saved.proposals)); proposeAdditional(new Map(saved.additional)); proposeStatus(new Map(saved.statuses)); setSaveError(""); }}>Änderungen zurücksetzen</button>}
    </div>
  </section>;
}

function Placement({ ids, primary, name, future = false }: {
  ids: string[]; primary: string | null | undefined; name: (id: string) => string | undefined; future?: boolean;
}) {
  const status = placementStatus(ids, primary);
  const names = (values: string[]) => Array.from(new Set(values)).map(name).filter(Boolean).join(" · ");
  if (status.primary) return <>
    <p><span className="font-semibold">Hauptteam</span> · {name(status.primary)}</p>
    {status.additional.length > 0 && <p className="text-xs text-[color:var(--text-2)]">
      {status.additional.length === 1 ? "Zusatzteam" : "Zusatzteams"} · {names(status.additional)}
    </p>}
  </>;
  return <>
    <p>{names(ids) || (future ? "Noch offen" : "Ohne Eintrag")}</p>
    {status.needsReview && <p className="text-xs font-semibold text-amber-900">
      {status.known ? "Hauptteam prüfen" : future ? "Mehrere Zielteams prüfen" : "Mehrere Teams prüfen"}
    </p>}
    {status.known && ids.length === 1 && <p className="text-xs text-[color:var(--text-2)]">Hauptteam nicht festgelegt</p>}
  </>;
}
