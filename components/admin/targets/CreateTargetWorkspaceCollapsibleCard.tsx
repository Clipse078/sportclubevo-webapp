"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import TargetNewPageClient from "@/components/admin/targets/TargetNewPageClient";
import { ClubDevelopmentComposerCancelBridge } from "@/components/sce/club-development/ClubDevelopmentComposerCancelBridge";
import SceClubDevelopmentContextualCreateCollapsibleShell from "@/components/sce/club-development/SceClubDevelopmentContextualCreateCollapsibleShell";
import {
  SceClubDevelopmentInlineDirtyCloseProvider,
  useOptionalSceClubDevelopmentInlineDirtyClose,
  useSceInlineDiscardPrompt,
} from "@/components/sce/club-development/SceClubDevelopmentInlineDirtyCloseProvider";

const PANEL_ID = "ziele-workspace-create-target-panel";
const CARD_TEST_ID = "ziele-workspace-create-target-card";

type Props = {
  strategy?: {id:string; title:string};
  onCreated?: (id:string)=>void;
  canCreate: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  hideToolbarTrigger?: boolean;
};

function CreateTargetWorkspaceCollapsibleCardInner({
  strategy,
  onCreated,
  canCreate,
  expanded: expandedProp,
  onExpandedChange,
  hideToolbarTrigger = false,
}: Props) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const discardPrompt = useSceInlineDiscardPrompt();
  const inlineDirtyClose = useOptionalSceClubDevelopmentInlineDirtyClose();
  const cardRef = useRef<HTMLDivElement>(null);
  const [expandedInternal, setExpandedInternal] = useState(false);
  const expanded = expandedProp ?? expandedInternal;
  const setExpanded = onExpandedChange ?? setExpandedInternal;
  const [formKey, setFormKey] = useState(0);

  const guardedExpandedChange = useCallback(
    (next: boolean) => {
      if (refreshing) return;
      if (!next && expanded) {
        inlineDirtyClose?.requestClose(() => setExpanded(false));
        return;
      }
      setExpanded(next);
    },
    [expanded, inlineDirtyClose, refreshing, setExpanded],
  );

  function showCreatedGoal(id: string) {
    // Reveal the new board together with the refreshed list, never the stale rows.
    startRefresh(() => {
      onCreated?.(id);
      setFormKey((k) => k + 1);
      setExpanded(false);
      router.refresh();
    });
  }

  useEffect(() => {
    if (expanded && !hideToolbarTrigger) {
      const frame = window.requestAnimationFrame(() => {
        cardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
      return () => window.cancelAnimationFrame(frame);
    }
    return undefined;
  }, [expanded, hideToolbarTrigger]);

  if (!canCreate) return null;

  return (
    <div ref={cardRef} className="w-full">
        <SceClubDevelopmentContextualCreateCollapsibleShell
          actionLabel="+ Ziel anlegen"
          contextLabel={strategy?.title ?? "Strategisches Ziel"}
          expanded={expanded}
          onExpandedChange={guardedExpandedChange}
          panelDomId={PANEL_ID}
          cardTestId={CARD_TEST_ID}
          collapseToggleTestId="ziele-workspace-create-target"
          discardPrompt={refreshing ? <p role="status" className="sr-only">Ziel gespeichert. Ansicht wird aktualisiert …</p> : discardPrompt}
          workspaceCreate
          hideToggle={hideToolbarTrigger}
        >
          <ClubDevelopmentComposerCancelBridge onClose={() => setExpanded(false)}>
            {(onCancel) => (
              <div inert={refreshing} aria-busy={refreshing}>
                <TargetNewPageClient
                  strategyId={strategy?.id}
                  key={formKey}
                  layout="composer"
                  onCancel={onCancel}
                onSuccess={id => {onCreated?.(id); collapseAfterSuccess();}}
              />
            )}
          </ClubDevelopmentComposerCancelBridge>
        </SceClubDevelopmentContextualCreateCollapsibleShell>
    </div>
  );
}

export default function CreateTargetWorkspaceCollapsibleCard(props: Props) {
  return (
    <SceClubDevelopmentInlineDirtyCloseProvider>
      <CreateTargetWorkspaceCollapsibleCardInner {...props} />
    </SceClubDevelopmentInlineDirtyCloseProvider>
  );
}