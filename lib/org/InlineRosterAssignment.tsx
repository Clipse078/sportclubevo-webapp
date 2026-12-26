"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { roleKeys, staffRoles } from "@/lib/teams/staff";
import type { RosterPlacement, RosterPreview, RosterRole } from "./roster-assignment";
import type { PlanningPerson } from "./roster-planning";

const label = { player: "Spieler/in", trainer: "Trainer/in", ...staffRoles };
const field = "min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const secondary = "fca-button-secondary min-h-11";

type Props = {
  team: string;
  primaryAvailable?: boolean;
  searchAction: (role: RosterRole, query: string) => Promise<PlanningPerson[]>;
  previewAction: (role: RosterRole, ids: string[], placement?: RosterPlacement) => Promise<RosterPreview | null>;
  saveAction: (role: RosterRole, ids: string[], revision: string, confirmed: boolean, placement?: RosterPlacement) =>
    Promise<{ ok: true; count: number } | { ok: false; message: string }>;
};

export function InlineRosterAssignment({ team, primaryAvailable, searchAction, previewAction, saveAction }: Props) {
  const placementControl = useId();
  const [role, setRole] = useState<RosterRole>("player");
  const [placement, setPlacement] = useState<RosterPlacement | "">("");
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<PlanningPerson[] | null>(null);
  const [picked, setPicked] = useState<PlanningPerson[]>([]);
  const [preview, setPreview] = useState<RosterPreview | null>(null);
  const [confirmed, confirm] = useState(false);
  const [error, fail] = useState("");
  const [message, announce] = useState("");
  const [pending, run] = useTransition();

  function resetPreview() {
    setPreview(null);
    confirm(false);
    fail("");
    announce("");
  }

  function toggle(person: PlanningPerson, checked: boolean) {
    resetPreview();
    setPicked(previous => checked ? [...previous, person] : previous.filter(row => row.id !== person.id));
  }

  function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || query.trim().length < 2) return;
    fail("");
    run(async () => {
      try { setMatches(await searchAction(role, query)); }
      catch { setMatches(null); fail("Suche gerade nicht verfügbar."); }
    });
  }

  function showPreview() {
    if (pending || !picked.length) return;
    resetPreview();
    run(async () => {
      try {
        const ids = picked.map(row => row.id);
        const result = placement ? await previewAction(role, ids, placement) : await previewAction(role, ids);
        if (result) setPreview(result);
        else fail("Vorschau nicht verfügbar. Auswahl und Berechtigungen prüfen.");
      } catch { fail("Vorschau gerade nicht verfügbar."); }
    });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !preview || !confirmed || preview.rows.some(row => row.conflict)) return;
    fail("");
    run(async () => {
      try {
        const ids = picked.map(row => row.id);
        const result = placement ? await saveAction(role, ids, preview.revision, confirmed, placement)
          : await saveAction(role, ids, preview.revision, confirmed);
        if (!result.ok) {
          setPreview(null);
          confirm(false);
          fail(result.message);
          return;
        }
        setPicked([]);
        setMatches(null);
        setQuery("");
        resetPreview();
        announce(result.count === 1 ? "Person zugewiesen." : result.count + " Personen zugewiesen.");
      } catch {
        setPreview(null);
        confirm(false);
        fail("Stand bitte neu laden und Zuweisung prüfen.");
      }
    });
  }

  const pickedIds = new Set(picked.map(row => row.id));
  return <section aria-label="Personen zum Kader hinzufügen"
    className="space-y-3 rounded-2xl border border-[var(--border)] p-3 text-sm sm:p-4 [overflow-wrap:anywhere]">
    <h2 className="font-semibold">Personen hinzufügen</h2>
    <fieldset disabled={pending} aria-busy={pending} className="min-w-0 space-y-3">
      <legend className="sr-only">Kaderzuweisung in dieser Saison</legend>
      <form method="post" autoComplete="off" onSubmit={find} className="grid items-end gap-2 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_auto]">
        <label>Rolle<select className={field} value={role} onChange={event => {
          setRole(event.target.value as RosterRole);
          setPlacement("");
          setPicked([]);
          setMatches(null);
          resetPreview();
        }}>
          <option value="player">{label.player}</option><option value="trainer">{label.trainer}</option>
          <optgroup label="Staff">{roleKeys.map(key => <option key={key} value={key}>{staffRoles[key]}</option>)}</optgroup>
        </select></label>
        <label>Bestehende Personen<input className={field} type="search" value={query} maxLength={80}
          placeholder="Vor- oder Nachname" onChange={event => { setQuery(event.target.value); setMatches(null); }} /></label>
        <button className={secondary} disabled={query.trim().length < 2}>Suchen</button>
      </form>
      {primaryAvailable && role === "player" && <div className="min-w-0 sm:max-w-64">
        <label htmlFor={placementControl}>Teamzuweisung</label>
        <select id={placementControl} className={field} value={placement} onChange={event => {
          setPlacement(event.target.value as RosterPlacement | "");
          resetPreview();
        }}>
          <option value="">Team zuweisen</option>
          <option value="primary">Hauptteam</option>
          <option value="additional">Zusatzteam</option>
        </select>
      </div>}
      {matches && <div className="rounded-xl border border-[var(--border)] px-3">
        {matches.length === 0 && <p className="py-3">Keine passenden Personen. Suche präzisieren.</p>}
        {matches.map(person => <label key={person.id}
          className="flex min-h-11 cursor-pointer items-center gap-2 border-b border-[var(--border)] py-1 last:border-0">
          <NativeSwitch checked={pickedIds.has(person.id)} disabled={!pickedIds.has(person.id) && picked.length >= 12}
            onChange={event => toggle(person, event.target.checked)} />
          <PersonAvatar name={person.name} imageUrl={person.imageUrl} size={24} />
          <span>{person.name}</span>
        </label>)}
      </div>}
      {picked.length > 0 && <div className="flex flex-wrap items-center gap-2">
        {picked.map(person => <button key={person.id} type="button" className={secondary + " max-w-full gap-2"}
          aria-label={person.name + " abwählen"} onClick={() => toggle(person, false)}>
          <PersonAvatar name={person.name} imageUrl={person.imageUrl} size={24} />
          <span>{person.name}</span><span aria-hidden>×</span>
        </button>)}
        <button type="button" className={secondary} onClick={showPreview}>Vorschau · {picked.length}</button>
      </div>}
      {preview && <form method="post" onSubmit={save} className="space-y-3 rounded-xl bg-[var(--surface-2)] p-3">
        <h3 className="font-semibold">{label[role]} · {team}{placement ? placement === "primary" ? " · Hauptteam" : " · Zusatzteam" : ""}</h3>
        <p>Gültig ab Speichern{preview.effectiveOn ? " · " + preview.effectiveOn : ""}</p>
        {role !== "player" && role !== "trainer" && <p>Staff-Zuweisung ohne zusätzliche Zugriffsrechte.</p>}
        <ul className="divide-y divide-[var(--border)]">{preview.rows.map(row => <li key={row.id} className="flex items-center gap-2 py-2">
          <PersonAvatar name={row.name} imageUrl={row.imageUrl} size={24} />
          <div><strong>{row.name}</strong>
            {row.primaryTeam && <p>{placement === "primary"
              ? `Hauptteam ${row.primaryTeam.name} → ${team}. ${row.primaryTeam.name} bleibt Zusatzteam.`
              : `Hauptteam bleibt ${row.primaryTeam.name}.`}</p>}
            {row.otherTeams.length > 0 && !row.primaryTeam && <p>Bereits bei {row.otherTeams.join(" · ")} · Zuweisung bleibt bestehen</p>}
            {row.conflict && <p className="text-amber-900">{row.conflict}</p>}
          </div>
        </li>)}</ul>
        {!preview.rows.some(row => row.conflict) && <>
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <NativeSwitch checked={confirmed} required onChange={event => confirm(event.target.checked)} />
            {placement === "primary" ? "Hauptteam für diese Saison bestätigen" : "Zuweisung für diese Saison bestätigen"}
          </label>
          <button className="fca-button-primary min-h-11" disabled={!confirmed}>Personen zuweisen</button>
        </>}
      </form>}
    </fieldset>
    {pending && <p role="status">Wird verarbeitet …</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="rounded-xl bg-amber-50 p-2 text-amber-950">{error}</p>}
  </section>;
}
