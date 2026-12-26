"use client";

import { useState, useTransition } from "react";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { staffRoles, type StaffRole } from "@/lib/teams/staff";
import type { TeamRosterPerson } from "./roster-source";
import type { RosterChange, RosterChangePreview } from "./roster-lifecycle";

type Target = { id: string; displayName: string };
type Actions = {
  previewAction: (change: RosterChange) => Promise<RosterChangePreview | null>;
  saveAction: (change: RosterChange, revision: string, confirmed: boolean) =>
    Promise<{ ok: true } | { ok: false; message: string }>;
};

const secondary = "fca-button-secondary min-h-11";
const field = "min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const commands = {
  transfer: "Team wechseln",
  player: "Spielerzuweisung beenden",
  trainer: "Trainerzuweisung beenden",
} as const;
type Command = keyof typeof commands | StaffRole;

function ChangeRoster({ person, player, trainer, staff, targets, actions, onSaved }: {
  person: string; player: boolean; trainer: boolean; staff: StaffRole[];
  targets: Target[]; actions: Actions; onSaved: (label: string) => void;
}) {
  const [kind, choose] = useState<Command>(player ? "player" : trainer ? "trainer" : staff[0] ?? "trainer");
  const [target, select] = useState("");
  const [preview, setPreview] = useState<RosterChangePreview | null>(null);
  const [confirmed, confirm] = useState(false);
  const [error, fail] = useState("");
  const [pending, run] = useTransition();

  function reset() {
    setPreview(null);
    confirm(false);
    fail("");
  }

  const change: RosterChange = kind === "transfer" ? { kind, role: "player", personId: person, targetId: target }
    : kind === "player" || kind === "trainer" ? { kind: "end", role: kind, personId: person }
    : { kind: "end", role: "staff", staffRole: kind, personId: person };
  const action = kind === "transfer" || kind === "player" || kind === "trainer" ? commands[kind]
    : "Staff-Zuweisung beenden";

  function review() {
    reset();
    run(async () => {
      try {
        const result = await actions.previewAction(change);
        if (result) setPreview(result);
        else fail("Vorschau nicht verfügbar. Bitte den aktuellen Kader prüfen.");
      } catch {
        fail("Vorschau gerade nicht verfügbar.");
      }
    });
  }

  function save() {
    if (!preview || preview.conflict || !confirmed || pending) return;
    fail("");
    run(async () => {
      try {
        const result = await actions.saveAction(change, preview.revision, confirmed);
        if (result.ok) onSaved(kind === "transfer" ? "Teamwechsel gespeichert." : "Zuweisung beendet.");
        else {
          reset();
          fail(result.message);
        }
      } catch {
        reset();
        fail("Änderung gerade nicht verfügbar. Bitte den aktuellen Kader prüfen.");
      }
    });
  }

  return <fieldset disabled={pending} aria-busy={pending} className="min-w-0 space-y-3 rounded-xl bg-[var(--surface-2)] p-3">
    <legend className="sr-only">Teamzuweisung ändern</legend>
    <div className="flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 sm:max-w-64">Aktion
        <select className={field} value={kind} onChange={event => {
          choose(event.target.value as Command);
          reset();
        }}>
          {player && <option value="player">{commands.player}</option>}
          {trainer && <option value="trainer">{commands.trainer}</option>}
          {player && targets.length > 0 && <option value="transfer">{commands.transfer}</option>}
          {staff.map(role => <option key={role} value={role}>{staffRoles[role]} beenden</option>)}
        </select>
      </label>
      {kind === "transfer" && <label className="w-full min-w-0 sm:flex-1 sm:max-w-64">Zielteam
        <select className={field} value={target} onChange={event => { select(event.target.value); reset(); }}>
          <option value="">Team wählen</option>
          {targets.map(team => <option key={team.id} value={team.id}>{team.displayName}</option>)}
        </select>
      </label>}
      <button type="button" className={secondary} disabled={kind === "transfer" && !target} onClick={review}>Vorschau</button>
    </div>
    {preview && <form method="post" onSubmit={event => { event.preventDefault(); save(); }} className="space-y-2">
      {preview.targetName
        ? <p><strong>{preview.sourceName}</strong> → <strong>{preview.targetName}</strong></p>
        : <p>{action}{change.role === "staff" ? " · " + staffRoles[change.staffRole] : ""} · <strong>{preview.sourceName}</strong></p>}
      {preview.otherTeams.length > 0 && <p>Weitere Teams in dieser Saison · {preview.otherTeams.join(" · ")}</p>}
      {preview.conflict ? <p role="alert" className="rounded-lg bg-amber-50 p-2 text-amber-950">{preview.conflict}</p> : <>
        <p>Die Änderung gilt ab dem Speichern für diese Saison. Andere Teamzuweisungen und die Vereinsmitgliedschaft bleiben bestehen.</p>
        <label className="flex min-h-11 cursor-pointer items-center gap-2">
          <NativeSwitch required checked={confirmed} onChange={event => confirm(event.target.checked)} />
          {kind === "transfer" ? "Teamwechsel bestätigen" : "Ende der Zuweisung bestätigen"}
        </label>
        <button className="fca-button-primary min-h-11" disabled={!confirmed}>{action}</button>
      </>}
    </form>}
    {pending && <p role="status">Wird verarbeitet …</p>}
    {error && <p role="alert" className="rounded-lg bg-amber-50 p-2 text-amber-950">{error}</p>}
  </fieldset>;
}

export function TeamRosterList({ people, players, trainers, editableStaff = [], targets, actions }: {
  people: TeamRosterPerson[]; players: string[]; trainers: string[];
  editableStaff?: { personId: string; role: StaffRole }[]; targets: Target[]; actions?: Actions;
}) {
  const [selected, open] = useState("");
  const [notice, announce] = useState("");
  const playerIds = new Set(players);
  const trainerIds = new Set(trainers);
  const staffByPerson = new Map<string, StaffRole[]>();
  for (const { personId, role } of editableStaff) {
    const roles = staffByPerson.get(personId) ?? [];
    roles.push(role);
    staffByPerson.set(personId, roles);
  }
  return <section className="overflow-hidden rounded-2xl border border-[var(--border)]" aria-label="Saisonkader">
    <h3 className="bg-[var(--surface-2)] px-3 py-2 font-semibold">Kader · {people.length}</h3>
    {notice && <p role="status" className="px-3 py-2">{notice}</p>}
    {!people.length && <p className="p-3">Für dieses Team sind keine aktiven Personen im Kader erfasst.</p>}
    <ul className="divide-y divide-[var(--border)]">
      {people.map(person => {
        const player = playerIds.has(person.id);
        const trainer = trainerIds.has(person.id);
        const staff = staffByPerson.get(person.id) ?? [];
        const editable = actions && (player || trainer || staff.length > 0);
        const expanded = selected === person.id;
        return <li key={person.id} className="space-y-2 px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="flex min-w-0 items-center gap-2 font-medium">
              <PersonAvatar name={person.name} imageUrl={person.imageUrl} size={32} />{person.name}
            </span>
            <span className="text-[color:var(--text-2)]">{person.roles.join(" · ")}</span>
            {editable && <button type="button" aria-expanded={expanded}
              className={secondary + " sm:ml-auto"} aria-label={(expanded ? "Zuweisung schliessen · " : "Zuweisung bearbeiten · ") + person.name}
              onClick={() => { open(expanded ? "" : person.id); announce(""); }}>
              {expanded ? "Schliessen" : "Zuweisung bearbeiten"}
            </button>}
          </div>
          {actions && expanded && editable && <ChangeRoster person={person.id} player={player} trainer={trainer} staff={staff}
            targets={targets} actions={actions} onSaved={label => { open(""); announce(label); }} />}
        </li>;
      })}
    </ul>
  </section>;
}
