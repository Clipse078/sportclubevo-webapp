/**
 * SCE-COMM-EVO-03 — shared audience preview for composers (COMM-03 resolution).
 */

import { resolveCommunicationRecipients } from "@/lib/communication/platform/recipient-resolution/resolve-recipients";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";
import type { CommunicationPreferenceCategory } from "@/lib/communication/platform/preference-categories";
import { prisma } from "@/lib/db/prisma";
import {
  audienceSpecIsDynamicAtDispatch,
  DYNAMIC_AUDIENCE_NOTICE_DE,
} from "@/lib/communication/audience/audience-dynamic-notice";
import { summarizeCommunicationAudienceSelection } from "@/lib/communication/audience/human-audience-summary";
import {
  buildCommunicationAudienceSpec,
  inferCommunicationAudienceSelection,
} from "@/lib/communication/audience/communication-audience-selection";
import { loadCommunicationAudienceLabels } from "@/lib/communication/audience/communication-audience-search-service";
import { resolveSenderCommunicationScope } from "@/lib/communication/platform/recipient-resolution/sender-communication-scope";

export type CommunicationAudiencePreviewResult = {
  candidates: number;
  excluded: number;
  effective: number;
  scopeNotice: string | null;
  audienceSummary: string;
  dynamicAudienceNotice: string | null;
  guardianDeliveryCount: number | null;
  recipients: { personId: string; displayName: string }[];
  hasMore: boolean;
};

export async function previewCommunicationAudience(input: {
  tenantId: string;
  senderUserId: string;
  audience: CommunicationAudienceSpec;
  context: CommunicationContextRef;
  category: CommunicationPreferenceCategory;
  includeRecipientDetail?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<CommunicationAudiencePreviewResult> {
  const resolution = await resolveCommunicationRecipients({
    tenantId: input.tenantId,
    senderActor: { userId: input.senderUserId },
    audience: input.audience,
    context: input.context,
    channel: "IN_APP",
    category: input.category,
    mode: "PREVIEW",
  });

  // Re-resolve live scope before projecting names, exclusions or counts. A
  // selected/guessed target is not proof that the sender can know its label,
  // existence, size or exclusion reason.
  const currentScope = await resolveSenderCommunicationScope({
    tenantId: input.tenantId, senderUserId: input.senderUserId, context: input.context, mode: "PREVIEW",
  });
  const scopeLimited = resolution.metadata.senderScopeLimitedPreview || currentScope.previewScopeLimited;
  const authorizedIds = currentScope.scope.allowedSubjectPersonIds;
  const outside = new Set(resolution.excludedRecipients
    .filter(row => row.reasonCodes.includes("OUTSIDE_SENDER_SCOPE")).map(row => row.personId));
  const visibleCandidates = resolution.candidatePersonIds.filter(id => authorizedIds.has(id) && !outside.has(id));
  const visibleCandidateSet = new Set(visibleCandidates);
  const effectiveIds = resolution.effectiveRecipientPersonIds.filter(id => visibleCandidateSet.has(id));

  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(25, Math.max(1, input.pageSize ?? 10));
  const includeDetail = input.includeRecipientDetail === true;
  const slice = includeDetail ? effectiveIds.slice((page - 1) * pageSize, page * pageSize) : [];
  const personRows = slice.length
    ? await prisma.person.findMany({
        where: { tenantId: input.tenantId, id: { in: slice }, isActive: true },
        select: { id: true, firstName: true, lastName: true, displayName: true },
      })
    : [];
  const nameById = new Map(personRows.map(p => [
    p.id, p.displayName?.trim() || `${p.firstName} ${p.lastName}`.trim(),
  ]));

  let audienceSummary = "Auswahl innerhalb deiner Berechtigungen.";
  if (!scopeLimited) {
    const selection = inferCommunicationAudienceSelection(input.audience);
    // Only active, authorised person targets are hydrated. Unknown references
    // use a generic marker instead of echoing an internal identifier.
    const labels = await loadCommunicationAudienceLabels({
      tenantId: input.tenantId,
      orgUnitIds: selection.orgUnitIds,
      teamIds: selection.teamIds,
      roleIds: selection.roleIds,
      targetGroupIds: selection.targetGroupIds,
      personIds: selection.personIds.filter(id => authorizedIds.has(id)),
    });
    audienceSummary = summarizeCommunicationAudienceSelection({ selection, labels, maskUnknown: true });
  }

  const effectiveSet = new Set(effectiveIds);
  const guardianDeliveryCount = resolution.guardianExpansions.filter(row => effectiveSet.has(row.sourcePersonId)).length;
  return {
    candidates: visibleCandidates.length,
    excluded: visibleCandidates.length - effectiveIds.length,
    effective: effectiveIds.length,
    scopeNotice: scopeLimited ? "Empfänger für deinen aktuellen Berechtigungsumfang" : null,
    audienceSummary,
    dynamicAudienceNotice: audienceSpecIsDynamicAtDispatch(input.audience) ? DYNAMIC_AUDIENCE_NOTICE_DE : null,
    guardianDeliveryCount: guardianDeliveryCount || null,
    recipients: slice.flatMap(personId => {
      const displayName = nameById.get(personId);
      return displayName ? [{ personId, displayName }] : [];
    }),
    hasMore: includeDetail && effectiveIds.length > page * pageSize,
  };
}

export function previewAudienceFromSelection(input: {
  tenantId: string;
  senderUserId: string;
  selection: import("@/lib/communication/audience/communication-audience-selection").CommunicationAudienceSelection;
  context: CommunicationContextRef;
  category: CommunicationPreferenceCategory;
  includeRecipientDetail?: boolean;
}): Promise<CommunicationAudiencePreviewResult> {
  const audience = buildCommunicationAudienceSpec(input.selection);
  return previewCommunicationAudience({
    tenantId: input.tenantId,
    senderUserId: input.senderUserId,
    audience,
    context: input.context,
    category: input.category,
    includeRecipientDetail: input.includeRecipientDetail,
  });
}
