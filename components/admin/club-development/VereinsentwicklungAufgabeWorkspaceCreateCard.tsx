"use client";

import SceInlineDiscardConfirm from "@/components/sce/club-development/SceInlineDiscardConfirm";

import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TaskContextType } from "@prisma/client";
import ContextualTaskCreateFormBody from "@/components/admin/aufgaben/contextual/ContextualTaskCreateFormBody";
import { useContextualTaskCreateForm } from "@/components/admin/aufgaben/contextual/useContextualTaskCreateForm";
import type { ContextualTaskCreateViewDto } from "@/lib/tasks/load-contextual-task-create-view";
import ClubDevelopmentTargetSearchPicker from "./ClubDevelopmentTargetSearchPicker";
import ClubDevelopmentFormError from "./ClubDevelopmentFormError";
import SceClubDevelopmentContextualCreateCollapsibleShell from "@/components/sce/club-development/SceClubDevelopmentContextualCreateCollapsibleShell";
import { CD_VORHABEN_WORKSPACE_COPY } from "@/lib/club-development/product-copy";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import { sceFormSurfaceClasses } from "@/lib/design-system/sce-composer-form-surface";

type Props = {
  canCreate: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  hideToolbarTrigger?: boolean;
  initialTargetId?: string | null;
  initialTargetTitle?: string | null;
  onCreated?: () => void;
};

const FORM_ID = "aufgaben-workspace-contextual-task-form";

export default function VereinsentwicklungAufgabeWorkspaceCreateCard({
  canCreate,
  expanded,
  onExpandedChange,
  hideToolbarTrigger = false,
  initialTargetId = null,
  initialTargetTitle = null,
  onCreated,
}: Props) {
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [selection, selectTarget] = useState<{ id: string; title: string } | null>(null);
  const targetId = initialTargetId?.trim() || selection?.id || "";
  const targetTitle = initialTargetId?.trim() ? initialTargetTitle?.trim() : selection?.title;
  const [loaded, setLoaded] = useState<{
    id: string;
    view?: ContextualTaskCreateViewDto;
    error?: string;
  } | null>(null);
  const current = loaded?.id === targetId ? loaded : null;
  const loading = expanded && targetId && !current;
  const loadError = current?.error;
  const createView = current?.view;

  useEffect(() => {
    if (!expanded || !targetId) return;
    let active = true;
    void clubDevelopmentFetchJson<{ view: ContextualTaskCreateViewDto }>(
      "/api/club-development/contextual-task-create?contextType=" + TaskContextType.TARGET +
      "&contextId=" + encodeURIComponent(targetId),
    ).then(result => {
      if (active) setLoaded(result.ok
        ? { id: targetId, view: result.data.view }
        : { id: targetId, error: result.message });
    });
    return () => { active = false; };
  }, [expanded, targetId]);

  const {
    error: formError,
    title,
    setTitle,
    pending,
    assigneeUserIds,
    setAssigneeUserIds,
    formRef,
    onSubmit,
    clearDraft,
    fieldsKey,
  } = useContextualTaskCreateForm({
    contextType: TaskContextType.TARGET,
    contextId: targetId,
    successMode: "refresh",
    onCreated: () => {
      setDraftChanged(false);
      setConfirmClose(false);
      onCreated?.();
      setLoaded(null);
      clearDraft();
      onExpandedChange(false);
    },
  });

  const [draftChanged, setDraftChanged] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  function discard() {
    setConfirmClose(false);
    setDraftChanged(false);
    setLoaded(null);
    clearDraft();
    onExpandedChange(false);
  }
  function requestClose() {
    if (pending) return;
    if (draftChanged || title.trim() || assigneeUserIds.length) setConfirmClose(true);
    else discard();
  }

  if (!canCreate) return null;

  return (
    <div className="w-full" data-testid="aufgaben-workspace-create-card">
      <SceClubDevelopmentContextualCreateCollapsibleShell
        actionLabel={CD_VORHABEN_WORKSPACE_COPY.createTaskAction}
        contextLabel="Zielbezug wählen oder beibehalten"
        expanded={expanded}
        onExpandedChange={next => next ? onExpandedChange(true) : requestClose()}
        discardPrompt={confirmClose && (
          <SceInlineDiscardConfirm onContinueEditing={() => setConfirmClose(false)} onDiscard={discard} />
        )}
        panelDomId="aufgaben-workspace-create-panel"
        cardTestId="aufgaben-workspace-create-contextual-card"
        collapseToggleTestId="aufgaben-workspace-create-toggle"
        workspaceCreate
        hideToggle={hideToolbarTrigger}
      >
        <div className="space-y-3" onChangeCapture={() => setDraftChanged(true)}>
          {targetId && targetTitle ? (
            <p className="text-xs text-[var(--text-2)]">
              Ziel: <span className="font-medium text-[var(--foreground)]">{targetTitle}</span>
            </p>
          ) : null}
          {!initialTargetId ? (
            <ClubDevelopmentTargetSearchPicker
              onSelect={(target) => {
                selectTarget(target);
              }}
              testId="aufgaben-workspace-target-picker"
            />
          ) : null}
          {loadError ? <ClubDevelopmentFormError message={loadError} /> : null}
          {loading ? (
            <p className="flex items-center gap-2 text-sm text-[var(--muted)]" role="status">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Formular wird geladen …
            </p>
          ) : null}
          {createView && targetId ? (
            <>
              <ContextualTaskCreateFormBody
                formId={FORM_ID}
                formRef={formRef}
                contextType={TaskContextType.TARGET}
                presentation={createView.presentation}
                orgUnitOptions={createView.orgUnitOptions}
                timeZone={createView.timeZone}
                title={title}
                onTitleChange={setTitle}
                titleInputRef={titleInputRef}
                assigneeUserIds={assigneeUserIds}
                onAssigneeUserIdsChange={setAssigneeUserIds}
                pending={pending}
                error={formError}
                fieldsKey={fieldsKey}
                onSubmit={onSubmit}
                testIdPrefix="aufgaben-workspace-contextual"
                showContextBanner
              />
              <div data-sce-create-actions className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  className={sceFormSurfaceClasses("composer").cancelButtonClass}
                  disabled={pending}
                  onClick={requestClose}
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  form={FORM_ID}
                  className={sceFormSurfaceClasses("composer").submitButtonClass}
                  disabled={pending || !title.trim()}
                  data-testid="aufgaben-workspace-contextual-submit"
                >
                  {pending ? "Erstellen …" : "Aufgabe erstellen"}
                </button>
              </div>
            </>
          ) : !targetId ? (
            <p className="text-xs text-[var(--muted)]">Bitte ein strategisches Ziel für die Aufgabe wählen.</p>
          ) : null}
        </div>
      </SceClubDevelopmentContextualCreateCollapsibleShell>
    </div>
  );
}