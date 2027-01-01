"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { SwitchThumb } from "@/components/ui/SwitchToggle";
import type { SquadMember } from "./TeamSquadManagementCard";

export type Destination = { id: string; label: string; sameSeason: boolean };
type Props = {
  member: SquadMember;
  name: string;
  season: string;
  url: string;
  targets: Destination[];
  onClose: () => void;
  onSaved: (message: string) => void;
};
const actions = { edit: "Kaderdaten", transfer: "Teamwechsel", copy: "Saisonwechsel" };
const field = "mt-1 block w-full min-w-0 min-h-11 rounded-xl border border-[var(--border)] bg-white px-3 text-base sm:text-sm";

export default function SquadEditor({ member, name, season, url, targets, onClose, onSaved }: Props) {
  const controlId = useId();
  const [action, setAction] = useState<keyof typeof actions>("edit");
  const [status, setStatus] = useState(member.status);
  const [shirt, setShirt] = useState(member.shirtNumber?.toString() ?? "");
  const [position, setPosition] = useState(member.positionLabel ?? "");
  const [note, setNote] = useState(member.remarks ?? "");
  const [shareNote, setShareNote] = useState(!!member.showInMatchPlan);
  const [shareTransfer, setShareTransfer] = useState(false);
  const [transferNote, setTransferNote] = useState("");
  const [targetId, setTarget] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const options = targets.filter(t => t.sameSeason === (action === "transfer"));
  const target = options.find(t => t.id === targetId);
  const editing = action === "edit";
  const invalid = !!shirt && !/^[1-9][0-9]?$/.test(shirt);
  const allowed = !invalid && !busy && (editing || (!!target && confirmed && member.status !== "INACTIVE"));

  async function save() {
    if (!allowed) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(url, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action, version: member.version, shirtNumber: shirt ? Number(shirt) : null,
          ...(editing ? { status, positionLabel: position } : { targetId }),
          ...(action === "transfer" ? { remarks: transferNote.trim(), showInMatchPlan: shareTransfer } : {}),
          ...(editing && (note !== (member.remarks ?? "") || shareNote !== !!member.showInMatchPlan) ? { remarks: note.trim(), showInMatchPlan: shareNote } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok || result.status !== 200) {
        setError(result.error || "Speichern fehlgeschlagen.");
        return;
      }
      onSaved(editing ? name + " · Kaderdaten gespeichert." : name + " · " + actions[action] + " abgeschlossen · " + target?.label);
    } catch {
      setError("Änderung nicht bestätigt. Bitte neu laden und prüfen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open contextualPanel title="Spielerprofil" onClose={() => { if (!busy) onClose(); }}
      footer={<div className="flex w-full flex-wrap justify-end gap-2">
        <Button variant="secondary" disabled={busy} className="min-h-11" onClick={onClose}>Abbrechen</Button>
        <Button loading={busy} disabled={!allowed} className="min-h-11" onClick={save}>
          {editing ? "Speichern" : action === "copy" ? "Übernehmen" : "Wechseln"}
        </Button>
      </div>}>
      <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-5 text-sm">
        <div className="flex items-center gap-3">
          <PersonAvatar name={name} imageUrl={member.person.imageUrl} size={44} />
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <Link className="font-semibold hover:underline" href={"/dashboard/persons/" + member.person.id}>{name}</Link>
            <p className="text-[var(--muted)]">{season} · {member.positionLabel || "Keine Position"}</p>
          </div>
        </div>
        <label><span id={controlId + "-action-label"}>Aktion</span>
          <select aria-labelledby={controlId + "-action-label"} value={action} className={field} onChange={e => {
            setAction(e.target.value as keyof typeof actions);
            setTarget(""); setTransferNote(""); setShareTransfer(false); setConfirmed(false); setError("");
          }}>
            <option value="edit">Kaderdaten</option>
            <option value="transfer" disabled={member.status === "INACTIVE"}>Teamwechsel</option>
            <option value="copy" disabled={member.status === "INACTIVE"}>Saisonwechsel</option>
          </select>
        </label>
        {editing ? <>
          <label><span id={controlId + "-status-label"}>Verfügbarkeit</span>
            <select aria-labelledby={controlId + "-status-label"} value={status} onChange={e => setStatus(e.target.value)} className={field}>
              <option value="ACTIVE">Aktiv</option><option value="INJURED">Verletzt</option>
              <option value="ABSENT">Abwesend</option><option value="INACTIVE">Inaktiv</option>
            </select>
          </label>
          <label>Position<input value={position} maxLength={80} onChange={e => setPosition(e.target.value)} className={field} /></label>
        </> : <>
          <p className="rounded-xl bg-[var(--surface-2)] p-3 leading-6">
            {action === "transfer" ? "Der bisherige Kadereintrag wird archiviert. Für einzelne Einsätze bitte die Freigabe verwenden." : "Der aktuelle Kader bleibt unverändert."}
            {" "}Position und Status werden übernommen. Die Website-Freigabe bleibt im Zielkader aus.
          </p>
          {options.length ? <label><span id={controlId + "-target-label"}>Zielkader</span>
            <select aria-labelledby={controlId + "-target-label"} className={field} value={targetId} onChange={e => { setTarget(e.target.value); setTransferNote(""); setShareTransfer(false); setConfirmed(false); setError(""); }}>
              <option value="">Team und Saison wählen</option>
              {options.map(t => <option value={t.id} key={t.id}>{t.label}</option>)}
            </select>
          </label> : <p role="status">{action === "transfer" ? "Kein weiteres aktives Team in dieser Saison." : "Noch kein aktiver Kader für eine spätere Saison vorhanden."}</p>}
        </>}
        <label>Rückennummer (optional)
          <input className={field} inputMode="numeric" value={shirt} aria-invalid={invalid} onChange={e => { setShirt(e.target.value); if (!editing) setConfirmed(false); }} />
        </label>
        {invalid && <p role="alert">Bitte eine Nummer von 1 bis 99 eingeben oder das Feld leeren.</p>}
        {(editing || (action === "transfer" && target)) && (
          <div>
            <label className="block">
              {editing ? "Interne Bemerkung" : "Bemerkung für das neue Team"} (optional)
              <textarea className={field + " resize-y py-2"} rows={3} maxLength={500}
                aria-describedby="squad-remark-help"
                placeholder="z. B. Maximal 60 Minuten einsetzen."
                value={editing ? note : transferNote}
                onChange={e => {
                  if (editing) { setNote(e.target.value); if (!e.target.value.trim()) setShareNote(false); }
                  else { setTransferNote(e.target.value); if (!e.target.value.trim()) setShareTransfer(false); setConfirmed(false); }
                }} />
            </label>
            <div id="squad-remark-help" className="mt-1 flex justify-between gap-2 text-xs leading-5 text-[var(--muted)]">
              <span>Interner Hinweis für die Kaderverwaltung. Keine medizinischen Details eintragen.</span>
              <span className="shrink-0 tabular-nums">{(editing ? note : transferNote).length}/500</span>
            </div>
            {!!(editing ? note : transferNote).trim() && (
              <label htmlFor={controlId + "-share"} className="mt-2 flex min-h-11 cursor-pointer items-center gap-3">
                <SwitchThumb touchTarget="comfortable" id={controlId + "-share"} checked={editing ? shareNote : shareTransfer} disabled={busy} aria-label="Im Spielaufgebot für Teamverwaltung und Trainer dieses Teams anzeigen" onChange={checked => {
                  if (editing) setShareNote(checked);
                  else { setShareTransfer(checked); setConfirmed(false); }
                }} />
                <span className="min-w-0 break-words">Im Spielaufgebot für Teamverwaltung und Trainer dieses Teams anzeigen</span>
              </label>
            )}
          </div>
        )}
        {!editing && target && <label htmlFor={controlId + "-confirm"} className="flex min-h-11 cursor-pointer items-center gap-3 [overflow-wrap:anywhere]">
          <SwitchThumb touchTarget="comfortable" id={controlId + "-confirm"} checked={confirmed} disabled={busy} aria-label={actions[action] + " bestätigen · " + target.label} onChange={setConfirmed} />
          <span className="min-w-0">{actions[action]} bestätigen · {target.label}</span>
        </label>}
        {error && <p role="alert" className="text-[var(--sce-danger)]">{error}</p>}
      </fieldset>
    </Sheet>
  );
}
