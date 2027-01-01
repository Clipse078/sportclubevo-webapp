"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, ShieldCheck } from "lucide-react";
import { PeoplePicker, type PersonPickerResult } from "@/components/shared/PeoplePicker";
import { PersonPreview } from "@/components/shared/PersonPreview";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import { Button } from "@/components/ui/Button";
import { roleKeys, staffRoles, type StaffCommand, type StaffRole, type StaffRow } from "@/lib/teams/staff";

type Props = {
  teamId: string;
  seasonId: string;
  season: string;
  teamName?:string;
  rows: StaffRow[];
  canManage: boolean;
};

const selectStyle = "min-h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-sm";
const rights = { readDocuments: "Teamdokumente lesen", recordAttendance: "Anwesenheit erfassen" } as const;
const keys = Object.keys(rights) as (keyof typeof rights)[];

export default function TeamStaffPanel({ teamId, seasonId, season, teamName, rows, canManage }: Props) {
  const router = useRouter();
  const accessId = useId();
  const [pending, refresh] = useTransition();
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<StaffRow | "new" | null>(null);
  const [person, setPerson] = useState<PersonPickerResult | null>(null);
  const [role, setRole] = useState<StaffRole>("TRAINER");
  const [access, setAccess] = useState({ readDocuments: false, recordAttendance: false });
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const busy = pending || saving;
  const current = editing === "new" ? null : editing;
  const personId = current?.personId ?? person?.id;
  const duplicate = rows.some(r => r.personId === personId && r.role === role && r.id !== current?.id);
  const visible = rows.filter(r => !filter || r.role === filter);
  const total = new Set(visible.map(r => r.personId)).size;

  function open(row?: StaffRow) {
    setNotice("");
    setError("");
    setRemove(false);
    setPerson(null);
    setRole(row?.role ?? (filter ? filter as StaffRole : "TRAINER"));
    setAccess({ readDocuments: !!row?.readDocuments, recordAttendance: !!row?.recordAttendance });
    setEditing(row ?? "new");
  }

  async function save(command: StaffCommand) {
    if (!canManage || busy) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/teams/" + teamId + "/team-seasons/" + seasonId + "/staff", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(command),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setError(result.error || "Änderung fehlgeschlagen.");
        return;
      }
      setEditing(null);
      setFilter("");
      setNotice(command.action === "remove" ? "Rolle entfernt." : "Rolle gespeichert.");
      refresh(() => router.refresh());
    } catch {
      setError("Speicherung nicht bestätigt. Bitte Seite neu laden und prüfen.");
    } finally {
      setSaving(false);
    }
  }

  function editor() {
    return (
      <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-4 rounded-2xl bg-[var(--surface-2)] p-4">
        <h3 className="break-words font-semibold">{current ? current.name : "Rolle zuweisen"}</h3>
        {remove && current ? (
          <>
            <p>Rolle „{staffRoles[current.role]}“ und die zugehörigen Rechte für diese Saison entfernen? Andere Rollen bleiben erhalten.</p>
            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
              <Button className="min-h-11" onClick={() => save({ action: "remove", id: current.id, revision: current.revision })}>Rolle entfernen</Button>
              <Button className="min-h-11" variant="secondary" onClick={() => setRemove(false)}>Abbrechen</Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              {!current && <div className="min-w-0 grow basis-72">
                <PeoplePicker selected={person} onSelect={setPerson} onClearSelected={() => setPerson(null)} placeholder="Person suchen …" />
              </div>}
              <label className="grid min-w-0 grow basis-52 gap-1 font-medium">Funktion
                <select className={selectStyle} value={role} onChange={e => setRole(e.target.value as StaffRole)}>
                  {roleKeys.map(key => <option key={key} value={key}>{staffRoles[key]}</option>)}
                </select>
              </label>
            </div>
            {duplicate && <p role="alert">Diese Person hat die Rolle bereits.</p>}
            <div>
              <h4 className="flex items-center gap-2 font-semibold"><ShieldCheck size={17} />Zusätzliche Rechte</h4>
              <div className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
                {keys.map(key => <label key={key} htmlFor={accessId + "-" + key} className="flex min-h-12 min-w-0 cursor-pointer items-center gap-2">
                  <SwitchThumb touchTarget="comfortable" id={accessId + "-" + key} checked={access[key]} disabled={busy} aria-label={rights[key]} onChange={checked => setAccess(previous => ({ ...previous, [key]: checked }))} />
                  <span className="min-w-0 break-words">{rights[key]}</span>
                </label>)}
              </div>
              <p className="text-xs leading-5 text-[var(--muted)]">Nur für dieses Team in dieser Saison. Erfordert ein aktives Vereinskonto. Rechte aus anderen Rollen bleiben bestehen.</p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap">
              <Button className="min-h-11" disabled={!personId || duplicate} onClick={() => {
                if (current) void save({ action: "update", id: current.id, revision: current.revision, role, ...access });
                else if (personId) void save({ action: "create", personId, role, ...access });
              }}>Speichern</Button>
              <Button className="min-h-11" variant="secondary" onClick={() => setEditing(null)}>Abbrechen</Button>
              {current && <Button className="min-h-11 sm:ml-auto" variant="ghost" onClick={() => setRemove(true)}>Entfernen</Button>}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
      </fieldset>
    );
  }

  return (
    <section className="min-w-0 rounded-2xl border border-[var(--border)] bg-white text-sm" aria-label="Staff-Rollen">
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border)] bg-gradient-to-r from-[var(--surface-2)] to-transparent p-4 sm:p-6">
        <div className="mr-auto">
          <h2 className="text-lg font-semibold">Staff · {season}</h2>
          <p className="text-[var(--muted)]">{total} {total === 1 ? "Person" : "Personen"} · {visible.length} {visible.length === 1 ? "Rolle" : "Rollen"}</p>
        </div>
        <select aria-label="Rollen filtern" className={selectStyle + " max-sm:grow"} value={filter} disabled={!!editing || busy} onChange={e => setFilter(e.target.value)}>
          <option value="">Alle Rollen</option>
          {roleKeys.map(key => <option key={key} value={key}>{staffRoles[key]}</option>)}
        </select>
        {canManage && !editing && <Button className="min-h-11 w-full sm:w-auto" disabled={busy} onClick={() => open()}><Plus size={17} />Rolle zuweisen</Button>}
      </div>
      <div role="status">{notice && <p className="mx-4 mt-3 rounded-lg bg-[var(--surface-2)] p-3">{notice}</p>}</div>
      {canManage && editing === "new" && <div className="p-3">{editor()}</div>}
      {!visible.length && !editing && <p className="p-6 text-[var(--muted)]">{filter ? "Keine Person mit dieser Rolle." : "Noch keine Staff-Rollen für diese Saison."}</p>}
      <ul className="divide-y divide-[var(--border)]">
        {visible.map(row => (
          <li key={row.id} className="p-4 sm:px-6">
            {canManage && current?.id === row.id ? editor() : (
              <div className="flex items-center gap-3">
                <PersonPreview layout="block" key={row.personId} name={row.name} imageUrl={row.imageUrl} size={40} contextLabel={staffRoles[row.role]} assignments={[[teamName,season].filter(Boolean).join(" · ")]} primaryAction={<div className="grid min-w-0 flex-1 gap-1 md:grid-cols-2 md:items-center">
                  <div className="[overflow-wrap:anywhere]">
                    <p className="font-semibold">{row.name}</p>
                    <p className="text-[var(--sce-color-accent-primary)]">{staffRoles[row.role]}</p>
                  </div>
                  {canManage && <p className="text-xs leading-5 text-[var(--muted)]">{keys.filter(key => row[key]).map(key => rights[key]).join(" · ") || "Keine zusätzlichen Rechte"}</p>}
                </div>}/>
                {canManage && <Button variant="ghost" disabled={!!editing || busy} className="min-h-11 min-w-11" aria-label={row.name + " · " + staffRoles[row.role] + " bearbeiten"} onClick={() => open(row)}>
                  <Pencil size={16} /><span className="hidden sm:inline">Bearbeiten</span>
                </Button>}
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
