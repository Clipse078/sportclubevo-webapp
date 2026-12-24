"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { meetingWorkspaceApi, MeetingWorkspaceApiError } from "@/lib/meetings/meeting-workspace-mutations";
import { resolveMeetingAgendaTopicBackground } from "@/lib/meetings/meeting-agenda-topic-context";
import { readTraktandumAgendaNotesDraft, useTraktandumAgendaNotesDraft } from "@/lib/meetings/meeting-traktandum-agenda-notes-draft";
import type { MeetingSubEntities } from "@/lib/meetings/queries";
import {
  workspaceGhostButtonClass,
  workspaceInputClass,
  workspacePrimaryButtonClass,
} from "@/components/admin/meetings/workspace/meetingWorkspaceFieldClasses";

type AgendaItem = MeetingSubEntities["agendaItems"][number];

type Props = {
  meetingId: string;
  agendaItemId: string;
  agendaItem: Pick<AgendaItem, "notes" | "initiative">;
  canManage: boolean;
  testIdPrefix: string;
  onNotesSaved: (notes: string | null) => void;
  /** Override default small-caps label (e.g. Sitzungsmodus focus). */
  notesSectionTitle?: string;
  /** Primary save button styling (default workspace blue; Sitzungsmodus passes copper). */
  notesSavePrimaryButtonClass?: string;
};

function normalizeNotes(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function MeetingTraktandumAgendaNotes({
  meetingId,
  agendaItemId,
  agendaItem,
  canManage,
  testIdPrefix,
  onNotesSaved,
  notesSectionTitle = "Traktanden-Notizen (Protokoll)",
  notesSavePrimaryButtonClass = workspacePrimaryButtonClass,
}: Props) {
  const { draft, patch } = useTraktandumAgendaNotesDraft(meetingId, agendaItemId);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [quietSuccess, setQuietSuccess] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const background = resolveMeetingAgendaTopicBackground(agendaItem);
  const serverNotes = normalizeNotes(agendaItem.notes);

  useEffect(() => {
    if (!draft.editing) return;
    setQuietSuccess(null);
  }, [draft.editing]);

  const live = notesSectionTitle === "Protokollnotizen";
  const dirty = draft.editing && (draft.hasConflict || normalizeNotes(draft.draftText) !== draft.baselineServerNotes);
  const saving = pending || draft.saving;
  const saveRef = useRef(saveEdit);
  useEffect(() => { saveRef.current = saveEdit; });
  useEffect(() => {
    if (!live || !dirty || !canManage || saving || error || draft.hasConflict) return;
    const id = window.setTimeout(() => saveRef.current(true), 850);
    return () => window.clearTimeout(id);
  }, [live, dirty, canManage, saving, error, draft, agendaItemId]);
  useEffect(() => {
    if (!dirty && !saving) return;
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = true; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving]);

  if (!background && !serverNotes && !draft.editing && !canManage) {
    return null;
  }

  function beginEdit() {
    setError(null);
    setQuietSuccess(null);
    patch({
      editing: true,
      draftText: serverNotes ?? "",
      baselineServerNotes: serverNotes,
      conflictServerNotes: null,
      hasConflict: false,
      saving: false,
    });
  }

  function cancelEdit() {
    patch({
      editing: false,
      draftText: "",
      baselineServerNotes: null,
      conflictServerNotes: null,
      hasConflict: false,
      saving: false,
    });
    setError(null);
  }

  function saveEdit(automatic = false) {
    if (!canManage) return;
    const snapshot = readTraktandumAgendaNotesDraft(meetingId, agendaItemId);
    if (inFlightRef.current || snapshot.saving || (automatic && snapshot.hasConflict)) return;
    setError(null);
    inFlightRef.current = true;
    patch({ saving: true });
    const nextNotes = normalizeNotes(snapshot.draftText);
    startTransition(async () => {
      try {
        const result = await meetingWorkspaceApi.agenda.update(meetingId, agendaItemId, {
          notes: nextNotes,
          expectedNotes: snapshot.hasConflict ? normalizeNotes(snapshot.conflictServerNotes) : snapshot.baselineServerNotes,
        });
        const saved =
          typeof (result as { item?: { notes?: string | null } }).item?.notes !== "undefined"
            ? normalizeNotes((result as { item: { notes: string | null } }).item.notes)
            : nextNotes;
        onNotesSaved(saved);
        const latest = readTraktandumAgendaNotesDraft(meetingId,agendaItemId);
        const changed = latest.draftText !== snapshot.draftText;
        setQuietSuccess(changed ? null : "Gespeichert");
        if (automatic || changed) {
          patch({ baselineServerNotes: saved, conflictServerNotes: null, hasConflict: false });
          return;
        }
        patch({
          editing: false,
          draftText: "",
          baselineServerNotes: null,
          conflictServerNotes: null,
          hasConflict: false,
        });
      } catch (err) {
        if (err instanceof MeetingWorkspaceApiError && err.code === "NOTES_CONFLICT") {
          const current =
            typeof err.payload.currentNotes === "string" || err.payload.currentNotes === null
              ? (err.payload.currentNotes as string | null)
              : null;
          patch({ conflictServerNotes: current, hasConflict: true });
          onNotesSaved(current);
          setError(err.message);
          return;
        }
        setError(err instanceof Error ? err.message : "Notizen konnten nicht gespeichert werden.");
      } finally {
        inFlightRef.current = false;
        patch({ saving: false });
      }
    });
  }

  const displayNotes = draft.hasConflict ? draft.conflictServerNotes : serverNotes;

  return (
    <div className="space-y-2" data-testid={`${testIdPrefix}-topic-context`}>
      {background ? (
        <div className="space-y-0.5" data-testid={`${testIdPrefix}-topic-background`}>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
            Hintergrund (Aufgabe)
          </p>
          <p className="whitespace-pre-wrap text-sm text-[var(--text-2)]">{background}</p>
        </div>
      ) : null}

      {draft.editing && canManage ? (
        <div className="space-y-2" data-testid={`${testIdPrefix}-notes-edit`}>
          <label
            className={
              notesSectionTitle === "Protokollnotizen"
                ? "block text-sm font-semibold text-[var(--foreground)]"
                : "block text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]"
            }
          >
            {notesSectionTitle}
            <textarea
              className={`${workspaceInputClass} mt-1 min-h-[88px]`}
              value={draft.draftText}
              onChange={(e) => { setQuietSuccess(null); patch({ draftText: e.target.value }); }}
              onBlur={(event) => {
                const editingPanel = event.currentTarget.closest(`[data-testid="${testIdPrefix}-notes-edit"]`);
                if (editingPanel?.contains(event.relatedTarget as Node | null)) return;
                if (live && dirty && !error && !draft.hasConflict) saveEdit(true);
              }}
              data-testid={`${testIdPrefix}-notes-draft`}
            />
          </label>
          {draft.hasConflict ? (
            <MotionSafeMuted className="rounded-lg border border-amber-200 bg-amber-50/80 p-2 text-xs text-amber-900">
              <p className="font-semibold">Aktuelle Server-Version</p>
              <p className="mt-1 whitespace-pre-wrap">{draft.conflictServerNotes || "—"}</p>
              <p className="mt-1">Prüfe beide Versionen. Nur «Meine Version speichern» ersetzt den aktuellen Server-Stand.</p>
            </MotionSafeMuted>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={notesSavePrimaryButtonClass}
              disabled={saving}
              onClick={() => live && !dirty ? cancelEdit() : saveEdit()}
              data-testid={`${testIdPrefix}-notes-save`}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span className="ml-1">{draft.hasConflict ? "Meine Version speichern" : live && !dirty ? "Fertig" : "Notizen speichern"}</span>
            </button>
            {!live || error || draft.hasConflict ? <button type="button" className={workspaceGhostButtonClass} disabled={saving} onClick={cancelEdit}>
              Abbrechen
            </button> : <span role="status" className="self-center text-xs">{saving ? "Speichert…" : dirty ? "Ungespeichert" : ""}</span>}
          </div>
        </div>
      ) : displayNotes || canManage ? (
        <div className="space-y-1" data-testid={`${testIdPrefix}-notes-read`}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p
              className={
                notesSectionTitle === "Protokollnotizen"
                  ? "text-sm font-semibold text-[var(--foreground)]"
                  : "text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]"
              }
              data-testid={`${testIdPrefix}-notes-section-title`}
            >
              {notesSectionTitle}
            </p>
            {canManage ? (
              <button
                type="button"
                className={`${workspaceGhostButtonClass} text-xs`}
                onClick={beginEdit}
                data-testid={`${testIdPrefix}-notes-edit-trigger`}
              >
                {displayNotes ? "Bearbeiten" : "Notiz erfassen"}
              </button>
            ) : null}
          </div>
          {displayNotes ? (
            <p className="whitespace-pre-wrap text-sm text-[var(--text-2)]" data-testid={`${testIdPrefix}-notes-body`}>
              {displayNotes}
            </p>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <p className="text-xs text-rose-700" role="alert">
          {error}
        </p>
      ) : null}
      {quietSuccess ? (
        <p className="text-xs text-[var(--text-2)]" role="status">
          {quietSuccess}
        </p>
      ) : null}
    </div>
  );
}

function MotionSafeMuted({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className} data-reduced-motion-safe="true">
      {children}
    </div>
  );
}