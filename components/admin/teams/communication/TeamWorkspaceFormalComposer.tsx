"use client";

import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { TEAM_AUDIENCE_PRESETS, type TeamAudiencePreset } from "@/lib/communication/team/team-audience-presets";
import { MAX_TEAM_COMMUNICATION_BODY_LENGTH } from "@/lib/communication/team/team-communication-constants";
import type { TeamWorkspaceAudiencePreview, TeamWorkspaceDraft, TeamWorkspaceKind } from "@/lib/communication/team/team-workspace-draft-types";
import { previewTeamWorkspaceAudienceAction, publishTeamWorkspaceDraftAction, saveTeamWorkspaceDraftAction } from "@/app/(admin)/dashboard/teams/[teamId]/kommunikation/actions";

const labels: Record<TeamAudiencePreset, string> = {
  ALL: "Alle", PLAYERS: "Spieler / Erziehungsberechtigte", TRAINERS_STAFF: "Trainer / Staff",
};
const panel = "min-w-0 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]";
const heading = "border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-3 text-base font-semibold";

export default function TeamWorkspaceFormalComposer({ teamId, mode, teamName, seasonName, drafts, draftOnly, onSaved, onPublished }: {
  teamId: string; mode: TeamWorkspaceKind; teamName: string; seasonName: string | null;
  drafts: TeamWorkspaceDraft[]; draftOnly: boolean; onSaved: (draft: TeamWorkspaceDraft) => void; onPublished: () => void;
}) {
  const subjectId = useId(), bodyId = useId(), audienceId = useId();
  const available = drafts.filter(d => d.kind === mode);
  const [selected, setSelected] = useState<TeamWorkspaceDraft | null>(null);
  const [subject, setSubject] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [preset, setPreset] = useState<TeamAudiencePreset>("ALL");
  const [ack, setAck] = useState(mode === "ALERT");
  const [counts, setCounts] = useState<TeamWorkspaceAudiencePreview | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = !selected || selected.subject !== subject.trim() || selected.bodyText !== bodyText.replace(/\r\n/g, "\n").trim() ||
    selected.audiencePreset !== preset || selected.acknowledgementRequired !== ack;
  const canSave = !pending && Boolean(subject.trim() || bodyText.trim());
  const canPublish = !draftOnly && !pending && !dirty && !!selected && !!counts?.accounts && !!bodyText.trim() && (mode !== "ALERT" || !!subject.trim());

  function load(draft: TeamWorkspaceDraft | null) {
    setSelected(draft); setSubject(draft?.subject ?? ""); setBodyText(draft?.bodyText ?? "");
    setPreset(draft?.audiencePreset ?? "ALL"); setAck(draft?.acknowledgementRequired ?? mode === "ALERT");
    setCounts(null); setStatus(null); setError(null);
  }
  function save() {
    startTransition(async () => {
      setError(null); setStatus(null);
      const result = await saveTeamWorkspaceDraftAction(teamId, {
        ...(selected ? { id: selected.id, revision: selected.revision } : {}), kind: mode, subject, bodyText, audiencePreset: preset, acknowledgementRequired: ack,
      });
      if (!result.ok) { setError(result.message); return; }
      load(result.draft); onSaved(result.draft); setStatus("Entwurf gespeichert.");
    });
  }
  function preview() {
    startTransition(async () => {
      setError(null); setCounts(null);
      const result = await previewTeamWorkspaceAudienceAction(teamId, preset);
      if (!result.ok) { setError(result.message); return; }
      setCounts(result.counts);
    });
  }
  function publish() {
    if (!canPublish || !selected || !counts) return;
    startTransition(async () => {
      setError(null);
      const result = await publishTeamWorkspaceDraftAction(teamId, { id: selected.id, revision: selected.revision, expectedAccounts: counts.accounts });
      if (!result.ok) { setError(result.message); setCounts(null); return; }
      onPublished();
    });
  }

  return <div className="grid min-w-0 gap-3 2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]" data-testid="team-workspace-formal-composer">
    <div className="min-w-0 space-y-3">
      <section className={panel} aria-label="Eigene Entwürfe">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-2">
          <h3 className="font-semibold">Eigene Entwürfe</h3>
          <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => load(null)}>Neu</Button>
        </div>
        {available.length ? <ul className="divide-y divide-[var(--border)]">
          {available.map(draft => <li key={draft.id}>
            <button type="button" disabled={pending} aria-pressed={selected?.id === draft.id} onClick={() => load(draft)}
              data-testid={"team-workspace-draft-" + draft.id} className={"flex min-h-12 w-full flex-wrap items-center justify-between gap-2 px-4 py-2 text-left " + (selected?.id === draft.id ? "bg-[var(--surface-2)] font-semibold" : "hover:bg-[var(--surface-2)]")}>
              <span className="min-w-0 break-words">{draft.subject || draft.bodyText.slice(0, 80)}</span><span className="text-xs text-[var(--text-2)]">Entwurf · Privat</span>
            </button>
          </li>)}
        </ul> : <p className="p-4 text-sm text-[var(--text-2)]">Noch keine eigenen Entwürfe.</p>}
      </section>
      <section className={panel} aria-label="Mitteilung bearbeiten">
        <h3 className={heading}>{mode === "ALERT" ? "Alarm" : "Mitteilung"} {selected ? "bearbeiten" : "erstellen"}</h3>
        <div className="space-y-3 p-4">
          <label htmlFor={subjectId} className="block text-sm font-medium">{mode === "ALERT" ? "Titel" : "Betreff"}</label>
          <input id={subjectId} className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-sm" value={subject} disabled={pending}
            maxLength={240} onChange={e => setSubject(e.target.value)} data-testid="team-workspace-subject"/>
          <label htmlFor={bodyId} className="block text-sm font-medium">Nachricht</label>
          <textarea id={bodyId} className="w-full resize-y rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-sm" value={bodyText} disabled={pending}
            rows={4} maxLength={MAX_TEAM_COMMUNICATION_BODY_LENGTH} onChange={e => setBodyText(e.target.value)} data-testid="team-workspace-body"/>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <NativeSwitch checked={ack} disabled={pending} onChange={e => setAck(e.target.checked)} />
            Bestätigung erforderlich
          </label>
          {dirty && selected && <p className="text-xs text-[var(--text-2)]">Ungespeicherte Änderungen</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" disabled={!canSave} onClick={save} data-testid="team-workspace-save">Entwurf speichern</Button>
            {!draftOnly && <Button type="button" variant="primary" disabled={!canPublish} onClick={publish} data-testid="team-workspace-publish">{mode === "ALERT" ? "Alarm senden" : "Mitteilung senden"}</Button>}
          </div>
          {status && <p role="status" data-testid="team-workspace-save-result" className="text-sm text-[var(--sce-success)]">{status}</p>}
          {error && <p role="alert" className="text-sm text-[var(--sce-danger)]">{error}</p>}
        </div>
      </section>
    </div>
    <section className={panel + " self-start"} aria-label="Zielgruppe Vorschau" data-testid="team-workspace-audience">
      <h3 className={heading}>Zielgruppe · Vorschau</h3>
      <div className="space-y-3 p-4">
        <dl className="space-y-2 text-sm">
          <div className="flex flex-wrap justify-between gap-2"><dt className="text-[var(--text-2)]">Team</dt><dd className="font-semibold break-words">{teamName}</dd></div>
          <div className="flex flex-wrap justify-between gap-2"><dt className="text-[var(--text-2)]">Saison</dt><dd className="font-semibold">{seasonName ?? "Keine aktive Saison"}</dd></div>
        </dl>
        <label htmlFor={audienceId} className="block text-sm font-medium">Empfängergruppe</label>
        <select id={audienceId} className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm" value={preset}
          disabled={pending} onChange={e => { setPreset(e.target.value as TeamAudiencePreset); setCounts(null); }} data-testid="team-workspace-audience-select">
          {TEAM_AUDIENCE_PRESETS.map(value => <option key={value} value={value}>{labels[value]}</option>)}
        </select>
        <div className="rounded-lg border border-[var(--border)] p-3" role="status">
          <p className="text-sm text-[var(--text-2)]">Erreichbare Konten</p>
          <p data-testid="team-workspace-audience-count" className="text-2xl font-semibold tabular-nums">{counts ? counts.accounts : "–"}</p>
          {counts && <p className="text-xs text-[var(--text-2)]">Davon {counts.viaGuardian} über Erziehungsberechtigte</p>}
        </div>
        <p className="text-xs text-[var(--text-2)]">Empfänger werden vor dem Versand erneut geprüft. Jugendschutz und Benachrichtigungseinstellungen bleiben wirksam.</p>
        <Button type="button" variant="secondary" disabled={pending} onClick={preview} data-testid="team-workspace-preview">Empfänger prüfen</Button>
        {!draftOnly && <p className="text-xs text-[var(--text-2)]">Speichern und Empfänger prüfen, bevor Sie senden.</p>}
      </div>
    </section>
  </div>;
}
