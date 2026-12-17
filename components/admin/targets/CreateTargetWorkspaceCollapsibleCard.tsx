"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { allowRoutePrefetch } from "@/lib/nav/route-prefetch-policy";
import dynamic from "next/dynamic";
import { ClubDevelopmentComposerCancelBridge } from "@/components/sce/club-development/ClubDevelopmentComposerCancelBridge";
import SceClubDevelopmentContextualCreateCollapsibleShell from "@/components/sce/club-development/SceClubDevelopmentContextualCreateCollapsibleShell";
import {
  SceClubDevelopmentInlineDirtyCloseProvider,
  useOptionalSceClubDevelopmentInlineDirtyClose,
  useSceInlineDiscardPrompt,
} from "@/components/sce/club-development/SceClubDevelopmentInlineDirtyCloseProvider";

// A press may begin the transfer before click. The editor mounts only in the open dialog.
export function warmGoalEditor() {
  if (allowRoutePrefetch()) void import("./TargetNewPageClient").catch(() => undefined);
}

const TargetNewPageClient = dynamic(() => import("./TargetNewPageClient"), {
  loading: () => <p role="status" className="p-4 text-sm">Zielformular wird geladen …</p>,
});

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
  const [savedId, setSavedId] = useState<string | null>(null);
  const discardPrompt = useSceInlineDiscardPrompt();
  const inlineDirtyClose = useOptionalSceClubDevelopmentInlineDirtyClose();
  const cardRef = useRef<HTMLDivElement>(null);
  const [expandedInternal, setExpandedInternal] = useState(false);
  const expanded = expandedProp ?? expandedInternal;
  const setExpanded = onExpandedChange ?? setExpandedInternal;
  const [formKey, setFormKey] = useState(0);

  const guardedExpandedChange = useCallback(
    (next: boolean) => {
      if (refreshing || savedId) return;
      if (!next && expanded) {
        inlineDirtyClose?.requestClose(() => setExpanded(false));
        return;
      }
      setExpanded(next);
    },
    [expanded, inlineDirtyClose, refreshing, savedId, setExpanded],
  );

  function showCreatedGoal(id: string) {
    setSavedId(id);
    startRefresh(() => router.refresh());
  }

  // Keep the form mounted until the new rows have committed behind it.
  useEffect(() => {
    if (!savedId || refreshing) return;
    const frame = requestAnimationFrame(() => {
      onCreated?.(savedId);
      setFormKey((k) => k + 1);
      setExpanded(false);
      setSavedId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [savedId, refreshing, onCreated, setExpanded]);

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
          discardPrompt={savedId ? <p role="status" className="sr-only">Ziel gespeichert. Ansicht wird aktualisiert …</p> : discardPrompt}
          workspaceCreate
          hideToggle={hideToolbarTrigger}
        >
          <ClubDevelopmentComposerCancelBridge onClose={() => setExpanded(false)}>
            {(onCancel) => (
              <div inert={!!savedId} aria-busy={!!savedId}>
                <TargetNewPageClient
                  strategyId={strategy?.id}
                  key={formKey}
                  layout="composer"
                  onCancel={onCancel}
                  onSuccess={showCreatedGoal}
                />
              </div>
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