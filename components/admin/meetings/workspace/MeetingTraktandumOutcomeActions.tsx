"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { ChevronDown, Loader2 } from "lucide-react";
import {
  MEETING_CAPTURE_KIND_HINT,
  MEETING_CAPTURE_KIND_LABEL,
  MEETING_CAPTURE_SURFACE_HEADING,
  MEETING_DECISION_DECISION_FIELD_LABEL,
  type MeetingCaptureKind,
} from "@/lib/meetings/meeting-guided-capture-copy";
import { MeetingWorkspacePeopleField, personDisplayLabel } from "@/components/admin/meetings/workspace/MeetingWorkspacePeopleField";
import type { PersonPickerResult } from "@/components/shared/PeoplePicker";
import { meetingWorkspaceApi } from "@/lib/meetings/meeting-workspace-mutations";
import { buildMeetingActionLinkedRefs } from "@/lib/meetings/meeting-protocol-linked-refs";
import { MeetingWorkspaceApiError } from "@/lib/meetings/meeting-workspace-mutations";
import {
  resetTraktandumAufgabeClientRequestId,
  useTraktandumOutcomeDraft,
  type TraktandumOutcomeOwnerDraft,
} from "@/lib/meetings/sitzungsmodus/meeting-traktandum-outcome-draft";
import {
  buildAgendaItemErgebnisseRows,
  type AgendaLinkedTaskSummary,
} from "@/lib/meetings/agenda-item-ergebnisse";
import { MeetingTraktandumErgebnisseList } from "@/components/admin/meetings/workspace/MeetingTraktandumErgebnisseList";
import type { MeetingSubEntities } from "@/lib/meetings/queries";
import { taskWorkspaceHref } from "@/lib/tasks/task-navigation";
import {
  MeetingTraktandumAufgabeCreate,
  type MeetingTraktandumTaskCreateBaseProps,
} from "@/components/admin/meetings/workspace/MeetingTraktandumAufgabeCreate";
import type { TaskContextType } from "@prisma/client";
import {
  workspaceGhostButtonClass,
  workspaceInputClass,
  workspacePrimaryButtonClass,
} from "@/components/admin/meetings/workspace/meetingWorkspaceFieldClasses";

export type MeetingTraktandumOutcomeActionsProps = {
  meetingId: string;
  meetingSlug: string;
  meetingTitle: string;
  agendaItemId: string;
  agendaTitle: string;
  agendaPosition: number;
  agendaNotes: string | null;
  canManage: boolean;
  testIdPrefix: string;
  onDecisionCreated: () => void | Promise<void>;
  onActionCreated: () => void | Promise<void>;
  onDecisionRemoved?: () => void | Promise<void>;
  onActionRemoved?: () => void | Promise<void>;
  onTaskCreated?: (summary: AgendaLinkedTaskSummary) => void | Promise<void>;
  onNotesUpdated: (notes: string) => void;
  meetingTaskCreate?: MeetingTraktandumTaskCreateBaseProps | null;
  decisions: MeetingSubEntities["decisions"];
  actions: MeetingSubEntities["actions"];
  agendaLinkedTasks: AgendaLinkedTaskSummary[];
  /** When parent already shows a capture heading (Sitzungsmodus focus). */
  omitCaptureHeading?: boolean;
};

function ownerFromPicker(person: PersonPickerResult | null): TraktandumOutcomeOwnerDraft | null {
  if (!person) return null;
  return { id: person.id, displayName: personDisplayLabel(person) };
}

function ownerToPicker(owner: TraktandumOutcomeOwnerDraft | null): PersonPickerResult | null {
  if (!owner) return null;
  const parts = owner.displayName.split(/\s+/).filter(Boolean);
  return {
    id: owner.id,
    firstName: parts[0] ?? owner.displayName,
    lastName: parts.slice(1).join(" ") || "",
    displayName: owner.displayName,
    email: null,
    phone: null,
  };
}

function normalizeNotes(value: string | null | undefined): string {
  return (value?.trim() ?? "") || "";
}

export function MeetingTraktandumOutcomeActions({
  meetingId,
  meetingSlug,
  meetingTitle,
  agendaItemId,
  agendaTitle,
  agendaPosition,
  agendaNotes,
  canManage,
  testIdPrefix,
  onDecisionCreated,
  onActionCreated,
  onDecisionRemoved,
  onActionRemoved,
  onTaskCreated,
  onNotesUpdated,
  meetingTaskCreate,
  decisions,
  actions,
  agendaLinkedTasks,
  omitCaptureHeading = false,
}: MeetingTraktandumOutcomeActionsProps) {
  const { draft, patch, reset } = useTraktandumOutcomeDraft(meetingId, agendaItemId);
  const ergebnisseRows = useMemo(
    () =>
      buildAgendaItemErgebnisseRows({
        agendaItemId,
        meetingSlug,
        decisions,
        actions,
        tasks: agendaLinkedTasks,
      }),
    [actions, agendaItemId, agendaLinkedTasks, decisions, meetingSlug],
  );
  const [error, setError] = useState<string | null>(null);
  const [quietSuccess, setQuietSuccess] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const inFlightRef = useRef(false);

  const captureKinds: MeetingCaptureKind[] = omitCaptureHeading ? ["decision", "aufgabe"] : ["decision", "pendenz", "aufgabe", "note"];
  if (!meetingTaskCreate) {
    captureKinds.splice(captureKinds.indexOf("aufgabe"), 1);
    if (omitCaptureHeading) captureKinds.push("pendenz");
  }

  if (!canManage) return null;

  function clearOutcomeFormFields() {
    patch({
      activeForm: null,
      decisionTitle: "",
      decisionDescription: "",
      decisionRationale: "",
      showDecisionDetails: false,
      pendenzTitle: "",
      pendenzOwner: null,
      pendenzDueDate: "",
      pendenzDescription: "",
      showPendenzDetails: false,
      noteText: "",
    });
  }

  function cancelAll() {
    setError(null);
    reset();
  }

  function saveDecision() {
    const trimmed = draft.decisionTitle.trim();
    if (!trimmed || inFlightRef.current) return;
    setError(null);
    inFlightRef.current = true;
    startTransition(async () => {
      try {
        const created = await meetingWorkspaceApi.decisions.create(meetingId, {
          title: trimmed,
          description: draft.decisionDescription.trim() || null,
          rationale: draft.decisionRationale.trim() || null,
          sourceAgendaItemId: agendaItemId,
          status: "CONFIRMED",
        });
        const decisionId = created.decision?.id ?? null;
        await onDecisionCreated();
        setQuietSuccess("Beschluss gespeichert.");
        patch({
          activeForm: null,
          decisionTitle: "",
          decisionDescription: "",
          decisionRationale: "",
          showDecisionDetails: false,
          offerPendenzAfterDecision: true,
          offerAufgabeAfterDecision: Boolean(meetingTaskCreate && decisionId),
          lastSavedDecisionTitle: trimmed,
          lastSavedDecisionId: decisionId,
          linkedDecisionIdForPendenz: decisionId,
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Beschluss konnte nicht gespeichert werden.");
      } finally {
        inFlightRef.current = false;
      }
    });
  }

  function savePendenz() {
    const trimmed = draft.pendenzTitle.trim();
    if (!trimmed || inFlightRef.current) return;
    setError(null);
    inFlightRef.current = true;
    const ownerPicker = ownerToPicker(draft.pendenzOwner);
    startTransition(async () => {
      try {
        const decisionId = draft.linkedDecisionIdForPendenz ?? draft.lastSavedDecisionId;
        await meetingWorkspaceApi.actions.create(meetingId, {
          title: trimmed,
          description: draft.pendenzDescription.trim() || null,
          ownerPersonId: ownerPicker?.id ?? null,
          owner: ownerPicker ? personDisplayLabel(ownerPicker) : null,
          dueDate: draft.pendenzDueDate || null,
          status: "OPEN",
          linkedRefs: buildMeetingActionLinkedRefs({
            agendaItemId,
            decisionId,
          }),
        });
        await onActionCreated();
        setQuietSuccess("Pendenz gespeichert.");
        patch({
          offerPendenzAfterDecision: false,
          lastSavedDecisionTitle: null,
          lastSavedDecisionId: null,
          linkedDecisionIdForPendenz: null,
        });
        clearOutcomeFormFields();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Pendenz konnte nicht gespeichert werden.");
      } finally {
        inFlightRef.current = false;
      }
    });
  }

  function startPendenzAfterDecision() {
    const seed =
      draft.lastSavedDecisionTitle?.trim() ?
        `Umsetzung: ${draft.lastSavedDecisionTitle.trim()}`
      : "";
    patch({
      activeForm: "pendenz",
      pendenzTitle: seed,
      offerPendenzAfterDecision: false,
      linkedDecisionIdForPendenz: draft.lastSavedDecisionId ?? draft.linkedDecisionIdForPendenz,
    });
  }

  function saveNote() {
    const addition = draft.noteText.trim();
    if (!addition || inFlightRef.current) return;
    setError(null);
    inFlightRef.current = true;
    startTransition(async () => {
      try {
        try {
          const result = await meetingWorkspaceApi.agenda.update(meetingId, agendaItemId, {
            notesAppend: addition,
            expectedNotes: agendaNotes,
          });
          const merged =
            typeof (result as { item?: { notes?: string } }).item?.notes === "string"
              ? (result as { item: { notes: string } }).item.notes
              : normalizeNotes(agendaNotes)
                ? `${normalizeNotes(agendaNotes)}\n\n${addition}`
                : addition;
          onNotesUpdated(merged);
          setQuietSuccess("Notiz gespeichert.");
          clearOutcomeFormFields();
        } catch (err) {
          if (err instanceof MeetingWorkspaceApiError && err.code === "NOTES_CONFLICT") {
            const current =
              typeof err.payload.currentNotes === "string" || err.payload.currentNotes === null
                ? (err.payload.currentNotes as string | null)
                : null;
            setError(err.message);
            if (current !== undefined) onNotesUpdated(current ?? "");
            return;
          }
          throw err;
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Notiz konnte nicht gespeichert werden.");
      } finally {
        inFlightRef.current = false;
      }
    });
  }

  const pendenzOwnerPicker = ownerToPicker(draft.pendenzOwner);
  const taskContextType: TaskContextType =
    draft.activeForm === "aufgabe" && (draft.lastSavedDecisionId ?? draft.linkedDecisionIdForPendenz)
      ? "MEETING_DECISION"
      : "MEETING";
  const taskContextId =
    taskContextType === "MEETING_DECISION"
      ? (draft.lastSavedDecisionId ?? draft.linkedDecisionIdForPendenz)!
      : meetingId;
  const taskInitialTitle =
    draft.lastSavedDecisionTitle?.trim() ? `Umsetzung: ${draft.lastSavedDecisionTitle.trim()}` : "";

  function startAufgabeAfterDecision() {
    patch({
      activeForm: "aufgabe",
      offerAufgabeAfterDecision: false,
      aufgabeLastTaskId: null,
    });
    resetTraktandumAufgabeClientRequestId(meetingId, agendaItemId);
  }

  function startAnotherAufgabe() {
    resetTraktandumAufgabeClientRequestId(meetingId, agendaItemId);
    patch({
      activeForm: "aufgabe",
      aufgabeLastTaskId: null,
      offerAufgabeAfterDecision: false,
    });
  }

  return (
    <div className="space-y-3" data-testid={`${testIdPrefix}-outcome-actions`}>
      <MeetingTraktandumErgebnisseList
        rows={ergebnisseRows}
        testIdPrefix={testIdPrefix}
        meetingId={meetingId}
        canManage={canManage}
        onDecisionRemoved={onDecisionRemoved ?? onDecisionCreated}
        onActionRemoved={onActionRemoved ?? onActionCreated}
      />

      {error ? (
        <p className="text-xs text-rose-700" role="alert">
          {error}
        </p>
      ) : null}

      {quietSuccess ? (
        <p className="text-xs text-[var(--text-2)]" role="status" data-testid={`${testIdPrefix}-quiet-success`}>
          {quietSuccess}
        </p>
      ) : null}

      {draft.aufgabeLastTaskId && !draft.activeForm ? (
        <p className="text-xs text-[var(--text-2)]" data-testid={`${testIdPrefix}-aufgabe-success`}>
          Aufgabe verknüpft.{" "}
          <Link href={taskWorkspaceHref(draft.aufgabeLastTaskId)} className="font-semibold text-[var(--sce-primary)] hover:underline">
            Aufgabe öffnen
          </Link>
          {meetingTaskCreate ? (
            <>
              {" · "}
              <button
                type="button"
                className="font-semibold text-[var(--sce-primary)] hover:underline"
                data-testid={`${testIdPrefix}-weitere-aufgabe`}
                onClick={startAnotherAufgabe}
              >
                Weitere Aufgabe
              </button>
            </>
          ) : null}
        </p>
      ) : null}

      {(draft.offerPendenzAfterDecision || draft.offerAufgabeAfterDecision) && !draft.activeForm ? (
        <div className="flex flex-wrap items-center gap-2 text-xs" data-testid={`${testIdPrefix}-beschluss-follow-up`}>
          <span className="text-[var(--text-2)]">Massnahmen zum Beschluss:</span>
          {draft.offerPendenzAfterDecision ? (
            <button
              type="button"
              className={workspaceGhostButtonClass}
              data-testid={`${testIdPrefix}-pendenz-follow-up-trigger`}
              onClick={startPendenzAfterDecision}
            >
              Pendenz dazu erstellen
            </button>
          ) : null}
          {draft.offerAufgabeAfterDecision && meetingTaskCreate ? (
            <button
              type="button"
              className={workspaceGhostButtonClass}
              data-testid={`${testIdPrefix}-aufgabe-follow-up-trigger`}
              onClick={startAufgabeAfterDecision}
            >
              Aufgabe dazu erstellen
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={omitCaptureHeading ? "space-y-2" : "space-y-2 rounded-lg border border-[var(--border)]/70 bg-[var(--surface-1)]/60 p-3"}>
        {!omitCaptureHeading ? (
          <p className="text-sm font-semibold text-[var(--foreground)]">{MEETING_CAPTURE_SURFACE_HEADING}</p>
        ) : null}
        <div
          className="flex flex-wrap gap-2"
          role="tablist"
          aria-label={MEETING_CAPTURE_SURFACE_HEADING}
        >
          {captureKinds.map((kind) => {
            const active = draft.activeForm === kind;
            return (
              <button
                key={kind}
                type="button"
                role="tab"
                aria-selected={active}
                className={
                  active
                    ? "rounded-lg border border-[var(--sce-primary)]/30 bg-[var(--sce-primary)]/10 px-2.5 py-1.5 text-xs font-semibold text-[var(--sce-primary)]"
                    : `${workspaceGhostButtonClass} px-2.5 py-1.5 text-xs`
                }
                data-testid={`${testIdPrefix}-outcome-${kind}-trigger`}
                disabled={pending}
                onClick={() =>
                  patch({
                    activeForm: active ? null : kind,
                    offerPendenzAfterDecision: kind === "decision" ? draft.offerPendenzAfterDecision : false,
                    offerAufgabeAfterDecision:
                      kind === "decision" ? draft.offerAufgabeAfterDecision : false,
                  })
                }
              >
                {omitCaptureHeading ? kind === "aufgabe" ? "+ Aufgabe" : "+ " + MEETING_CAPTURE_KIND_LABEL[kind] : MEETING_CAPTURE_KIND_LABEL[kind]}
              </button>
            );
          })}
        </div>

        {draft.activeForm ? (
          <p className="text-xs text-[var(--text-2)]" data-testid={`${testIdPrefix}-capture-hint-${draft.activeForm}`}>
            {MEETING_CAPTURE_KIND_HINT[draft.activeForm]}
          </p>
        ) : null}

      {draft.activeForm === "decision" ? (
        <div className="space-y-2 border-t border-[var(--border)]/60 pt-2">
          <label className="block text-xs font-semibold text-[var(--muted)]">
            {MEETING_DECISION_DECISION_FIELD_LABEL}
            <input
              className={`${workspaceInputClass} mt-1`}
              value={draft.decisionTitle}
              onChange={(e) => patch({ decisionTitle: e.target.value })}
              placeholder="Kurzfassung des Beschlusses"
              data-testid={`${testIdPrefix}-decision-title`}
            />
          </label>
          {draft.showDecisionDetails ? (
            <>
              <label className="block space-y-1 text-xs font-semibold text-[var(--muted)]">
                Beschlusswortlaut (optional)
                <textarea
                  className={workspaceInputClass}
                  rows={2}
                  value={draft.decisionDescription}
                  onChange={(e) => patch({ decisionDescription: e.target.value })}
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[var(--muted)]">
                Begründung (optional)
                <textarea
                  className={workspaceInputClass}
                  rows={2}
                  value={draft.decisionRationale}
                  onChange={(e) => patch({ decisionRationale: e.target.value })}
                />
              </label>
            </>
          ) : (
            <button
              type="button"
              className={`${workspaceGhostButtonClass} text-xs`}
              onClick={() => patch({ showDecisionDetails: true })}
            >
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              <span className="ml-1">Weitere Angaben</span>
            </button>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={workspacePrimaryButtonClass}
              disabled={pending || !draft.decisionTitle.trim()}
              onClick={() => saveDecision()}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span className="ml-1">Speichern</span>
            </button>
            <button type="button" className={workspaceGhostButtonClass} onClick={cancelAll}>
              Abbrechen
            </button>
          </div>
        </div>
      ) : null}

      {draft.activeForm === "pendenz" ? (
        <div className="space-y-2 border-t border-[var(--border)]/60 pt-2">
          <label className="block text-xs font-semibold text-[var(--muted)]">
            Pendenz
            <input
              className={`${workspaceInputClass} mt-1`}
              value={draft.pendenzTitle}
              onChange={(e) => patch({ pendenzTitle: e.target.value })}
              placeholder="Was ist zu tun?"
            />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">
            <MeetingWorkspacePeopleField
              label="Verantwortliche/r"
              selected={pendenzOwnerPicker}
              onSelect={(person) => patch({ pendenzOwner: ownerFromPicker(person) })}
              onClear={() => patch({ pendenzOwner: null })}
            />
            <label className="block space-y-1 text-xs font-semibold text-[var(--muted)]">
              Fälligkeitsdatum
              <input
                type="date"
                className={workspaceInputClass}
                value={draft.pendenzDueDate}
                onChange={(e) => patch({ pendenzDueDate: e.target.value })}
              />
            </label>
          </div>
          {draft.showPendenzDetails ? (
            <label className="block space-y-1 text-xs font-semibold text-[var(--muted)]">
              Beschreibung (optional)
              <textarea
                className={workspaceInputClass}
                rows={2}
                value={draft.pendenzDescription}
                onChange={(e) => patch({ pendenzDescription: e.target.value })}
              />
            </label>
          ) : (
            <button
              type="button"
              className={`${workspaceGhostButtonClass} text-xs`}
              onClick={() => patch({ showPendenzDetails: true })}
            >
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              <span className="ml-1">Weitere Angaben</span>
            </button>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={workspacePrimaryButtonClass}
              disabled={pending || !draft.pendenzTitle.trim()}
              onClick={() => savePendenz()}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span className="ml-1">Speichern</span>
            </button>
            <button type="button" className={workspaceGhostButtonClass} onClick={cancelAll}>
              Abbrechen
            </button>
          </div>
        </div>
      ) : null}

      {draft.activeForm === "aufgabe" && meetingTaskCreate ? (
        <div className="border-t border-[var(--border)]/60 pt-2">
        <MeetingTraktandumAufgabeCreate
          meetingId={meetingId}
          agendaItemId={agendaItemId}
          expanded
          onExpandedChange={(open) => {
            if (!open) patch({ activeForm: null });
          }}
          contextType={taskContextType}
          contextId={taskContextId}
          createBase={meetingTaskCreate}
          initialTitle={taskInitialTitle}
          testIdPrefix={testIdPrefix}
          onCreated={async (summary) => {
            await onTaskCreated?.(summary);
            setQuietSuccess("Aufgabe gespeichert.");
            patch({
              offerAufgabeAfterDecision: false,
              lastSavedDecisionTitle: null,
              lastSavedDecisionId: null,
              activeForm: null,
              aufgabeLastTaskId: summary.id,
            });
          }}
        />
        </div>
      ) : null}

      {draft.activeForm === "note" ? (
        <div className="space-y-2 border-t border-[var(--border)]/60 pt-2">
          <label className="block text-xs font-semibold text-[var(--muted)]">
            Notiz ergänzen (Protokoll)
            <textarea
              className={`${workspaceInputClass} mt-1 min-h-[72px]`}
              value={draft.noteText}
              onChange={(e) => patch({ noteText: e.target.value })}
              placeholder="Ergänzung zum Protokoll"
            />
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={workspacePrimaryButtonClass}
              disabled={pending || !draft.noteText.trim()}
              onClick={() => saveNote()}
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span className="ml-1">Notiz speichern</span>
            </button>
            <button type="button" className={workspaceGhostButtonClass} onClick={cancelAll}>
              Abbrechen
            </button>
          </div>
        </div>
      ) : null}
      </div>
    </div>
  );
}