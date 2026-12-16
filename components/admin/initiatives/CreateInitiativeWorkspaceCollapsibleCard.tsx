"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import InitiativeForm from "@/components/admin/initiatives/InitiativeForm";
import { ClubDevelopmentComposerCancelBridge } from "@/components/sce/club-development/ClubDevelopmentComposerCancelBridge";
import SceClubDevelopmentContextualCreateCollapsibleShell from "@/components/sce/club-development/SceClubDevelopmentContextualCreateCollapsibleShell";
import {
  SceClubDevelopmentInlineDirtyCloseProvider,
  useOptionalSceClubDevelopmentInlineDirtyClose,
  useSceInlineDiscardPrompt,
} from "@/components/sce/club-development/SceClubDevelopmentInlineDirtyCloseProvider";
import { CD_INITIATIVE_COPY, CD_TARGET_COPY } from "@/lib/club-development/product-copy";
import {
  SCE_VORHABEN_INLINE_CREATE_FORM_INNER_CLASS,
  SCE_VORHABEN_INLINE_CREATE_SHELL_CLASS,
} from "@/lib/club-development/vorhaben-inline-create-layout";

const PANEL_ID = "vorhaben-workspace-create-initiative-panel";
const CARD_TEST_ID = "vorhaben-workspace-create-initiative-card";

type FilterTarget = {
  id: string;
  title: string;
};

export type VorhabenInlineCreateVariant = "standard" | "prioritaeten";

type Props = {
  canCreate: boolean;
  filterTarget?: FilterTarget | null;
  onCreated?: () => void;
  variant?: VorhabenInlineCreateVariant;
  collapseToggleTestId?: string;
  cardTestId?: string;
};

async function linkInitiativeToTarget(targetId: string, initiativeId: string) {
  const res = await fetch(`/api/club-development/targets/${encodeURIComponent(targetId)}/initiative-links`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ initiativeId }),
  }).catch(() => null);
  if (!res) return "Verbindung unterbrochen.";
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.link?.initiativeId !== initiativeId) {
    return typeof data?.error === "string" ? data.error : "Verknüpfung nicht bestätigt.";
  }
  return null;
}

function CreateInitiativeWorkspaceCollapsibleCardInner({
  canCreate,
  filterTarget = null,
  onCreated,
  variant = "standard",
  collapseToggleTestId = "vorhaben-workspace-create-initiative",
  cardTestId = CARD_TEST_ID,
}: Props) {
  const router = useRouter();
  const discardPrompt = useSceInlineDiscardPrompt();
  const inlineDirtyClose = useOptionalSceClubDevelopmentInlineDirtyClose();
  const cardRef = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [retry, setRetry] = useState<{id:string; title:string; target:FilterTarget; error:string} | null>(null);
  const [linking, setLinking] = useState(false);
  const [confirmed, setConfirmed] = useState("");
  const recovery = useRef<HTMLDivElement>(null);
  const confirmation = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (retry) recovery.current?.focus();
    else if (confirmed) confirmation.current?.focus();
  }, [retry, confirmed]);

  const guardedExpandedChange = useCallback(
    (next: boolean) => {
      if (!next && expanded) {
        inlineDirtyClose?.requestClose(() => setExpanded(false));
        return;
      }
      setExpanded(next);
      if (next) setConfirmed("");
    },
    [expanded, inlineDirtyClose],
  );

  const collapseAfterSuccess = useCallback((message: string) => {
    setFormKey((k) => k + 1);
    setExpanded(false);
    setRetry(null);
    setConfirmed(message);
    onCreated?.();
    router.refresh();
  }, [onCreated, router]);

  useEffect(() => {
    if (expanded) {
      const frame = window.requestAnimationFrame(() => {
        cardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
      return () => window.cancelAnimationFrame(frame);
    }
    return undefined;
  }, [expanded]);

  async function retryLink() {
    if (!canCreate || !retry || linking || retry.target.id !== filterTarget?.id) return;
    setLinking(true);
    try {
      const error = await linkInitiativeToTarget(retry.target.id, retry.id);
      if (error) setRetry({...retry, error});
      else collapseAfterSuccess("Aufgabe mit dem Ziel verknüpft.");
    } finally {
      setLinking(false);
    }
  }

  if (!canCreate) return null;

  const contextLabel = filterTarget
    ? `Verknüpfung mit: ${filterTarget.title}`
    : variant === "prioritaeten"
      ? CD_INITIATIVE_COPY.prioritaetenCreateContext
      : CD_INITIATIVE_COPY.composerDescription;

  return (
    <div
      ref={cardRef}
      className={SCE_VORHABEN_INLINE_CREATE_SHELL_CLASS}
      data-sce-contextual-create-flow="inline-collapsible"
      data-testid="vorhaben-inline-create-shell"
    >
      {confirmed && <p role="status" ref={confirmation} tabIndex={-1} className="mb-2 rounded-lg bg-teal-50 p-3 text-sm text-teal-900">{confirmed}</p>}
      {retry ? (
        <div ref={recovery} tabIndex={-1} className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950 [overflow-wrap:anywhere]">
          <p className="font-semibold">«{retry.title}» gespeichert</p>
          <p className="mt-1" role="alert">Verknüpfung mit «{retry.target.title}» nicht bestätigt. {retry.error}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" disabled={linking} onClick={retryLink}
              className="min-h-11 rounded-xl bg-[var(--sce-primary)] px-3 py-2 font-semibold text-white">
              {linking ? "Verknüpfen …" : CD_TARGET_COPY.initiativeLinkRetry}
            </button>
            <button type="button" disabled={linking} className="min-h-11 px-2" onClick={() => collapseAfterSuccess("Aufgabe gespeichert. Verknüpfung nicht bestätigt.")}>Schliessen</button>
          </div>
        </div>
      ) : <SceClubDevelopmentContextualCreateCollapsibleShell
        actionLabel={CD_INITIATIVE_COPY.createAction}
        contextLabel={contextLabel}
        expanded={expanded}
        onExpandedChange={guardedExpandedChange}
        panelDomId={PANEL_ID}
        cardTestId={cardTestId}
        collapseToggleTestId={collapseToggleTestId}
        discardPrompt={discardPrompt}
      >
        <div className={SCE_VORHABEN_INLINE_CREATE_FORM_INNER_CLASS}>
          <ClubDevelopmentComposerCancelBridge onClose={() => setExpanded(false)}>
            {(onCancel) => (
              <InitiativeForm
                key={formKey}
                mode="create"
                layout="composer"
                composerCompact
                prioritaetenFields={variant === "prioritaeten"}
                onCancel={onCancel}
                preselectedTargetTitle={filterTarget?.title}
                onSuccess={async (initiative) => {
                  if (filterTarget) {
                    const errorMessage = await linkInitiativeToTarget(filterTarget.id, initiative.id);
                    if (errorMessage) {
                      setExpanded(false);
                      setFormKey(k => k + 1);
                      setRetry({id:initiative.id, title:initiative.title, target:filterTarget, error:errorMessage});
                      return;
                    }
                  }
                  collapseAfterSuccess(filterTarget ? "Aufgabe erstellt und mit dem Ziel verknüpft." : "Aufgabe erstellt.");
                }}
              />
            )}
          </ClubDevelopmentComposerCancelBridge>
        </div>
      </SceClubDevelopmentContextualCreateCollapsibleShell>}
    </div>
  );
}

export default function CreateInitiativeWorkspaceCollapsibleCard(props: Props) {
  return (
    <SceClubDevelopmentInlineDirtyCloseProvider>
      <CreateInitiativeWorkspaceCollapsibleCardInner key={props.filterTarget?.id} {...props} />
    </SceClubDevelopmentInlineDirtyCloseProvider>
  );
}