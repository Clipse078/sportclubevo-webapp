"use client";

import { resolveSceModalOverlayThemeAttribute } from "@/lib/ui/sce-modal-overlay-theme";
import { useMemo, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import SceOrgUnitPreviewCard from "@/components/sce/org/SceOrgUnitPreviewCard";
import {
  buildSceOrgUnitPreviewModel,
  type OrgUnitPreviewRoleResolver,
} from "@/lib/org/org-unit-preview-model";
import type { OrgUnitBuilderEnrichmentMap } from "@/lib/org/org-unit-builder-enrichment";
import {
  computeOrgUnitPreviewPlacement,
  SCE_ORG_UNIT_PREVIEW_WIDTH_PX,
  type OrgUnitPreviewChromeInsets,
} from "@/lib/org/org-unit-preview-placement";
import type { OrgUnitPreviewAnchorRect } from "@/lib/org/org-unit-hover-eligibility";
import type { OrgUnitCanvasItem } from "@/components/admin/org/OrgUnitCanvasView";
import { SCE_CONTEXTUAL_PREVIEW_LAYER_CLASS } from "@/lib/ui/sce-overlay-layering";

type Props = {
  openUnitId: string | null;
  openAnchor: OrgUnitPreviewAnchorRect | null;
  orgUnits: OrgUnitCanvasItem[];
  enrichment: OrgUnitBuilderEnrichmentMap;
  resolveRoleName?: OrgUnitPreviewRoleResolver;
  chromeInsets?: OrgUnitPreviewChromeInsets;
  onPreviewPointerEnter: () => void;
  onPreviewPointerLeave: () => void;
  onPreviewFocus: () => void;
  onPreviewBlur: (relatedTarget: EventTarget | null) => void;
  onOpenDetails: (unitId: string) => void;
  onViewAllStaff?: (unitId: string) => void;
};

function subscribeViewport(notify: () => void) {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
}
function clientViewport() { return `${window.innerWidth}:${window.innerHeight}`; }
function serverViewport() { return ""; }

export default function OrgUnitContextualPreviewLayer({
  openUnitId,
  openAnchor,
  orgUnits,
  enrichment,
  resolveRoleName,
  chromeInsets,
  onPreviewPointerEnter,
  onPreviewPointerLeave,
  onPreviewFocus,
  onPreviewBlur,
  onOpenDetails,
  onViewAllStaff,
}: Props) {
  const viewport = useSyncExternalStore(subscribeViewport, clientViewport, serverViewport);

  const unit = useMemo(
    () => (openUnitId ? orgUnits.find((u) => u.id === openUnitId) : undefined),
    [openUnitId, orgUnits],
  );

  const model = useMemo(() => {
    if (!unit) return null;
    const extra = enrichment[unit.id];
    return buildSceOrgUnitPreviewModel({
      unit: {
        id: unit.id,
        name: unit.name,
        type: unit.type,
        status: unit.status,
        description: unit.description,
        childCount: unit._count.children,
        teamCount: extra?.teamCount ?? 0,
        staffCount: extra?.staffCount ?? 0,
      },
      memberships: extra?.primaryMemberships ?? [],
      staffAssignments: extra?.staffAssignments ?? [],
      resolveRoleName,
    });
  }, [unit, enrichment, resolveRoleName]);

  const placement = useMemo(() => {
    if (!openUnitId || !openAnchor || !viewport) return null;
    const [viewportWidth, viewportHeight] = viewport.split(":").map(Number);
    return computeOrgUnitPreviewPlacement({
      anchor: openAnchor,
      viewportWidth,
      viewportHeight,
      previewWidth: SCE_ORG_UNIT_PREVIEW_WIDTH_PX,
      chromeInsets,
    });
  }, [openUnitId, openAnchor, viewport, chromeInsets]);

  if (!openUnitId || !unit || !model || !openAnchor || !placement || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      className={`fixed ${SCE_CONTEXTUAL_PREVIEW_LAYER_CLASS} motion-reduce:transition-none`}
      style={{
        top: placement.top,
        left: placement.left,
        transform: "none",
        visibility: "visible",
        opacity: 1,
        pointerEvents: "auto",
      }}
      data-sce-theme={resolveSceModalOverlayThemeAttribute() ?? undefined}
      data-org-contextual-preview
      data-org-contextual-preview-root
      data-org-preview-zoom-independent="true"
      onPointerEnter={onPreviewPointerEnter}
      onPointerLeave={onPreviewPointerLeave}
      onFocus={onPreviewFocus}
      onBlur={(e) => onPreviewBlur(e.relatedTarget)}
    >
      <SceOrgUnitPreviewCard
        model={model}
        unitType={unit.type}
        onOpenDetails={() => onOpenDetails(unit.id)}
        onViewAllStaff={onViewAllStaff ? () => onViewAllStaff(unit.id) : undefined}
      />
    </div>,
    document.body,
  );
}
