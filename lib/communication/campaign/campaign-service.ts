import { hasRestrictedSavedAudience, UNSUPPORTED_SAVED_AUDIENCE } from "@/lib/communication/zielgruppen/saved-sponsor-scope";
import { resolvedPublicationPurposeBlock } from "@/lib/communication/preferences/resolved-publication-purpose";
/**
 * SCE-COMM-12 — Campaign composer service (PlatformCommunication kind CAMPAIGN).
 */

import { assertCommunicationPublicationAllowed } from "@/lib/communication/acceptance-draft-policy";
import type { PlatformCommunicationStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { validateCommunicationContextRef } from "@/lib/communication/platform/communication-context";
import { validateCommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-validation";
import { resolveCommunicationRecipientsForDispatch } from "@/lib/communication/platform/recipient-resolution/resolve-recipients";
import {
  createOrganisationCommunicationContext,
  findOrganisationCommunicationConversation,
  getOrCreateOrganisationCommunicationConversation,
} from "@/lib/communication/club/club-communication-context";
import {
  assertTenantOwnedStructuralSelectors,
  assertTenantOwnedTargetGroupIds,
} from "@/lib/communication/club/club-audience-spec";
import { assertTenantOwnedSponsorAudienceSelectors } from "@/lib/sponsoring/sponsor-audience-ownership";
import { sponsorSelectorsAreEmpty } from "@/lib/sponsoring/sponsor-audience-selectors";
import { buildCampaignPublishSnapshotCreateMany } from "@/lib/communication/sponsor/publish-recipient-snapshot-data";
import { summarizeClubAudienceSpec } from "@/lib/communication/club/club-audience-summary";
import {
  canTransitionCommunicationStatus,
  communicationAudienceMutable,
} from "@/lib/communication/team/team-communication-lifecycle";
import {
  TeamCommunicationForbiddenError,
  TeamCommunicationNotFoundError,
  TeamCommunicationValidationError,
} from "@/lib/communication/team/team-communication-errors";
import { recordPlatformCommunicationAudit } from "@/lib/communication/team/platform-communication-audit";
import { resolvePersonIdForUser } from "@/lib/teams/team-document-auth";
import { MAX_TEAM_COMMUNICATION_BODY_LENGTH } from "@/lib/communication/team/team-communication-constants";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";
import {
  defaultCampaignOrchestrationMeta,
  parseCampaignOrchestrationMeta,
  type CampaignOrchestrationMeta,
} from "@/lib/communication/campaign/campaign-orchestration-meta";
import { formatCampaignChannelSummary } from "@/lib/communication/campaign/campaign-orchestration-meta";
import { emitCampaignPublishedNotifications } from "@/lib/communication/campaign/campaign-notification-producer";
import { resolveCommunicationChannelIntent } from "@/lib/communication/platform-email/communication-channel-intent";
import { EmailSenderResolutionError } from "@/lib/communication/sender-identity/sender-identity-resolution-service";
import { prepareEmailSenderForPublish } from "@/lib/communication/sender-identity/prepare-email-sender-for-publish";
import { enqueuePlatformCommunicationEmailDeliveries } from "@/lib/communication/platform-email/platform-email-dispatch-service";
import { campaignNeedsSponsorScope, visibleSponsorScopedRows, requireCampaignSponsorScope } from "./campaign-sponsor-scope";
import { readPublicationPurpose } from "@/lib/communication/preferences/publication-purpose";
import { syncPlatformCommunicationAttachments } from "@/lib/communication/attachment-service";
import {
  renderPersonalisationForDeliveryTargets,
  validatePersonalisationBeforePublish,
} from "@/lib/communication/personalisation/publish-personalisation";

export type CampaignListItem = {
  id: string;
  internalName: string;
  status: PlatformCommunicationStatus;
  subject: string | null;
  bodyText: string;
  audienceSummary: string;
  authorPerson: { id: string; firstName: string; lastName: string } | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  recipientCount: number | null;
  deliverySnapshotCount: number | null;
  scheduleStatus: string | null;
  scheduledAt: string | null;
  channelSummary: string;
  createdByUserId: string | null;
};

const CAMPAIGN_KIND = "CAMPAIGN" as const;

const LIST_INCLUDE = {
  senderPerson: { select: { id: true, firstName: true, lastName: true } },
  _count: { select: { recipientSnapshots: true } },
} satisfies Prisma.PlatformCommunicationInclude;

function sanitizeInternalName(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new TeamCommunicationValidationError("internal campaign name is required");
  if (trimmed.length > 160) {
    throw new TeamCommunicationValidationError("internal campaign name exceeds maximum length");
  }
  return trimmed;
}

function sanitizeSubject(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length > 240) {
    throw new TeamCommunicationValidationError("title exceeds maximum length");
  }
  return trimmed || null;
}

function sanitizeBodyText(body: string): string {
  const trimmed = body.replace(/\r\n/g, "\n").trim();
  if (!trimmed) throw new TeamCommunicationValidationError("body is required");
  if (trimmed.length > MAX_TEAM_COMMUNICATION_BODY_LENGTH) {
    throw new TeamCommunicationValidationError("body exceeds maximum length");
  }
  return trimmed;
}

async function loadCampaignRow(input: { tenantId: string; campaignId: string }) {
  const row = await prisma.platformCommunication.findFirst({
    where: {
      id: input.campaignId,
      tenantId: input.tenantId,
      kind: CAMPAIGN_KIND,
      conversation:{tenantId:input.tenantId,contextKind:"ORGANISATION",conversationKind:"ORG_GENERAL",namedThreadSlug:"",teamId:null},
    },
    include: {
      conversation: { select: { contextKind: true, teamId: true } },
    },
  });
  if (!row) throw new TeamCommunicationNotFoundError();
  if (row.conversation.contextKind !== "ORGANISATION" || row.conversation.teamId !== null) {
    throw new TeamCommunicationNotFoundError();
  }
  return row;
}

async function validateAudienceTenantOwnership(
  tenantId: string,
  audience: CommunicationAudienceSpec,
): Promise<void> {
  for (const component of audience.components) {
    if (component.savedTargetGroupIds?.length) {
      await assertTenantOwnedTargetGroupIds({
        tenantId,
        targetGroupIds: component.savedTargetGroupIds,
      });
    }
    if (component.structural) {
      await assertTenantOwnedStructuralSelectors({ tenantId, selectors: component.structural });
    }
    if (component.sponsor && !sponsorSelectorsAreEmpty(component.sponsor)) {
      await assertTenantOwnedSponsorAudienceSelectors({ tenantId, selectors: component.sponsor });
    }
  }
}

function mapListRow(
  row: Prisma.PlatformCommunicationGetPayload<{ include: typeof LIST_INCLUDE }>,
  schedule?: { status: string; scheduledAt: Date } | null,
): CampaignListItem {
  const audience = row.audienceSpecJson as CommunicationAudienceSpec;
  const orchestration =
    parseCampaignOrchestrationMeta(row.orchestrationMetaJson) ?? defaultCampaignOrchestrationMeta();
  const internalName =
    row.internalName?.trim() ||
    row.subject?.trim() ||
    row.bodyText.slice(0, 80).trim() ||
    "Kampagne";
  const snapshotCount = row.status === "PUBLISHED" ? row._count.recipientSnapshots : null;
  return {
    id: row.id,
    internalName,
    status: row.status,
    subject: row.subject,
    bodyText: row.bodyText,
    audienceSummary: summarizeClubAudienceSpec(audience),
    authorPerson: row.senderPerson,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    recipientCount: snapshotCount,
    deliverySnapshotCount: snapshotCount,
    scheduleStatus: schedule?.status ?? null,
    scheduledAt: schedule?.scheduledAt.toISOString() ?? null,
    channelSummary: formatCampaignChannelSummary(orchestration),
    createdByUserId: row.createdByUserId,
  };
}

export async function listCampaigns(input: {
  tenantId: string;
  limit?: number;
  status?: string;
  search?: string;
  viewerUserId: string;
  viewerCanSend: boolean;
  createdByUserId?: string;
  scheduledOnly?: boolean;
}): Promise<CampaignListItem[]> {
  const conversation = await findOrganisationCommunicationConversation({
    tenantId: input.tenantId,
  });
  if (!conversation) return [];

  const limit = Number.isFinite(input.limit) ? Math.min(Math.max(Math.floor(input.limit!), 1), 100) : 50;
  const statusFilter: PlatformCommunicationStatus | undefined =
    input.status === "DRAFT" ||
    input.status === "READY" ||
    input.status === "PUBLISHED" ||
    input.status === "ARCHIVED"
      ? input.status
      : undefined;

  const allowedStatuses: PlatformCommunicationStatus[] = input.viewerCanSend
    ? statusFilter
      ? [statusFilter]
      : ["PUBLISHED", "READY", "DRAFT", "ARCHIVED"]
    : statusFilter && statusFilter !== "DRAFT" && statusFilter !== "READY"
      ? [statusFilter]
      : ["PUBLISHED", "ARCHIVED"];

  const rows = await prisma.platformCommunication.findMany({
    where: {
      tenantId: input.tenantId,
      conversationId: conversation.id,
      kind: CAMPAIGN_KIND,
      status: { in: allowedStatuses },
      ...(input.createdByUserId ? { createdByUserId: input.createdByUserId } : {}),
      ...(input.search?.trim()
        ? {
            OR: [
              { internalName: { contains: input.search.trim(), mode: "insensitive" as const } },
              { subject: { contains: input.search.trim(), mode: "insensitive" as const } },
              { bodyText: { contains: input.search.trim(), mode: "insensitive" as const } },
            ],
          }
        : {}),
    },
    orderBy: [{ publishedAt: "desc" }, { updatedAt: "desc" }],
    take: limit,
    include: LIST_INCLUDE,
  });

  const visibleRows=await visibleSponsorScopedRows(input.tenantId,input.viewerUserId,rows);
  const communicationIds = visibleRows.map((row) => row.id);
  const activeSchedules =
    communicationIds.length > 0
      ? await prisma.platformCommunicationPublicationSchedule.findMany({
          where: {
            tenantId: input.tenantId,
            communicationId: { in: communicationIds },
            status: { in: ["SCHEDULED", "PROCESSING"] },
          },
          select: { communicationId: true, status: true, scheduledAt: true },
        })
      : [];
  const scheduleByCommunicationId = new Map(
    activeSchedules.map((schedule) => [schedule.communicationId, schedule]),
  );

  const finalRows=await visibleSponsorScopedRows(input.tenantId,input.viewerUserId,visibleRows);
  let mapped = finalRows.map((row) => mapListRow(row, scheduleByCommunicationId.get(row.id)));

  if (input.scheduledOnly) {
    mapped = mapped.filter((item) => item.scheduleStatus != null);
  }

  return mapped;
}

export async function getCampaignById(input: {
  tenantId: string;
  campaignId: string;
  viewerCanSend: boolean;
  viewerUserId: string;
}): Promise<(CampaignListItem & { audienceSpec: CommunicationAudienceSpec; orchestration: CampaignOrchestrationMeta; audienceReviewRequired:boolean }) | null> {
  const row = await loadCampaignRow({ tenantId: input.tenantId, campaignId: input.campaignId });
  if (!input.viewerCanSend && (row.status === "DRAFT" || row.status === "READY")) {
    throw new TeamCommunicationForbiddenError();
  }

  const full = await prisma.platformCommunication.findFirst({
    where: { id: row.id, tenantId: input.tenantId, conversationId: row.conversationId, kind: CAMPAIGN_KIND, status: row.status, updatedAt: row.updatedAt },
    include: LIST_INCLUDE,
  });
  if (!full) return null;
  await requireCampaignSponsorScope(input.tenantId,input.viewerUserId,full);

  const schedule = await prisma.platformCommunicationPublicationSchedule.findFirst({
    where: {
      tenantId: input.tenantId,
      communicationId: full.id,
      status: { in: ["SCHEDULED", "PROCESSING"] },
    },
    select: { status: true, scheduledAt: true },
    orderBy: { scheduledAt: "asc" },
  });

  const audienceReviewRequired=await hasRestrictedSavedAudience(input.tenantId,full.audienceSpecJson,{allowInactive:true});
  await requireCampaignSponsorScope(input.tenantId,input.viewerUserId,full);
  const audience = full.audienceSpecJson as CommunicationAudienceSpec;
  const orchestration =
    parseCampaignOrchestrationMeta(full.orchestrationMetaJson) ?? defaultCampaignOrchestrationMeta();

  return {
    ...mapListRow(full, schedule),
    audienceSpec: audience,
    orchestration,
    audienceReviewRequired,
  };
}

export async function createCampaignDraft(input: {
  tenantId: string;
  senderUserId: string;
  internalName: string;
  subject?: string | null;
  bodyText: string;
  audienceSpec: CommunicationAudienceSpec;
  contextRef?: CommunicationContextRef;
  attachmentIds?: string[];
  orchestration?: CampaignOrchestrationMeta;
}): Promise<{ id: string }> {
  const orchestration = input.orchestration === undefined ? defaultCampaignOrchestrationMeta()
    : parseCampaignOrchestrationMeta(input.orchestration);
  if (!orchestration) throw new TeamCommunicationValidationError("Bitte Zweck und Kanäle prüfen.");
  const internalName = sanitizeInternalName(input.internalName);
  const bodyText = sanitizeBodyText(input.bodyText);
  const subject = sanitizeSubject(input.subject);
  const contextRef = input.contextRef ?? createOrganisationCommunicationContext(input.tenantId);
  const ctxErr = validateCommunicationContextRef(input.tenantId, contextRef);
  if (ctxErr) throw new TeamCommunicationValidationError(ctxErr);

  const audienceErr = validateCommunicationAudienceSpec(input.audienceSpec);
  if (audienceErr) throw new TeamCommunicationValidationError(audienceErr);
  await requireCampaignSponsorScope(input.tenantId,input.senderUserId,{orchestrationMetaJson:orchestration,audienceSpecJson:input.audienceSpec});
  await validateAudienceTenantOwnership(input.tenantId, input.audienceSpec);

  const conversation = await getOrCreateOrganisationCommunicationConversation({
    tenantId: input.tenantId,
  });
  const senderPersonId = await resolvePersonIdForUser(input.senderUserId, input.tenantId);

  await requireCampaignSponsorScope(input.tenantId,input.senderUserId,{orchestrationMetaJson:orchestration,audienceSpecJson:input.audienceSpec});
  const created = await prisma.platformCommunication.create({
    data: {
      tenantId: input.tenantId,
      conversationId: conversation.id,
      kind: CAMPAIGN_KIND,
      status: "DRAFT",
      contextRef: contextRef as unknown as Prisma.InputJsonValue,
      senderPersonId,
      internalName,
      subject,
      bodyText,
      audienceSpecJson: input.audienceSpec as unknown as Prisma.InputJsonValue,
      orchestrationMetaJson: orchestration as unknown as Prisma.InputJsonValue,
      acknowledgementRequired: false,
      createdByUserId: input.senderUserId,
    },
    select: { id: true, kind: true, status: true },
  });

  if (input.attachmentIds && input.attachmentIds.length > 0) {
    await syncPlatformCommunicationAttachments({
      tenantId: input.tenantId,
      actorUserId: input.senderUserId,
      communicationId: created.id,
      attachmentIds: [...input.attachmentIds],
    });
  }

  await recordPlatformCommunicationAudit({
    tenantId: input.tenantId,
    actorUserId: input.senderUserId,
    action: "COMMUNICATION_CREATED",
    communicationId: created.id,
    kind: created.kind,
    status: created.status,
    ...(orchestration.purpose ? { metadata: { purpose: orchestration.purpose } } : {}),
  });

  return { id: created.id };
}

export async function updateCampaignDraft(input: {
  tenantId: string;
  campaignId: string;
  actorUserId: string;
  internalName?: string;
  subject?: string | null;
  bodyText?: string;
  audienceSpec?: CommunicationAudienceSpec;
  orchestration?: CampaignOrchestrationMeta;
  attachmentIds?: string[];
}): Promise<{ id: string }> {
  const row = await loadCampaignRow({ tenantId: input.tenantId, campaignId: input.campaignId });
  if (row.status !== "DRAFT" && row.status !== "READY") {
    throw new TeamCommunicationValidationError("only draft or ready campaigns can be edited");
  }
  if (row.createdByUserId && row.createdByUserId !== input.actorUserId) {
    throw new TeamCommunicationForbiddenError("campaign edit denied");
  }

  await requireCampaignSponsorScope(input.tenantId,input.actorUserId,row);
  const data: Prisma.PlatformCommunicationUpdateManyMutationInput = {};
  if (input.internalName !== undefined) data.internalName = sanitizeInternalName(input.internalName);
  if (input.bodyText !== undefined) data.bodyText = sanitizeBodyText(input.bodyText);
  if (input.subject !== undefined) data.subject = sanitizeSubject(input.subject);
  if (input.audienceSpec) {
    const audienceErr = validateCommunicationAudienceSpec(input.audienceSpec);
    if (audienceErr) throw new TeamCommunicationValidationError(audienceErr);
    await validateAudienceTenantOwnership(input.tenantId, input.audienceSpec);
    data.audienceSpecJson = input.audienceSpec as unknown as Prisma.InputJsonValue;
  }
  if (input.orchestration !== undefined) {
    const orchestration = parseCampaignOrchestrationMeta(input.orchestration);
    if (!orchestration) throw new TeamCommunicationValidationError("Bitte Zweck und Kanäle prüfen.");
    const purpose = orchestration.purpose ?? readPublicationPurpose(row.orchestrationMetaJson);
    data.orchestrationMetaJson = {
      ...orchestration, ...(purpose !== undefined ? { purpose } : {}),
    } as Prisma.InputJsonValue;
  }

  const nextScope={orchestrationMetaJson:data.orchestrationMetaJson??row.orchestrationMetaJson,
    audienceSpecJson:data.audienceSpecJson??row.audienceSpecJson};
  await requireCampaignSponsorScope(input.tenantId,input.actorUserId,row,nextScope);
  if (await hasRestrictedSavedAudience(input.tenantId, row.audienceSpecJson,{allowInactive:true})) throw new TeamCommunicationValidationError(UNSUPPORTED_SAVED_AUDIENCE);
  if(await campaignNeedsSponsorScope(input.tenantId,row)&&!await campaignNeedsSponsorScope(input.tenantId,nextScope))
    throw new TeamCommunicationValidationError("Für Vereinsinformationen bitte einen separaten Entwurf erstellen. Partnerwerbung bleibt gesperrt.");
  if(await campaignNeedsSponsorScope(input.tenantId,nextScope))data.status="DRAFT";
  const updated = await prisma.platformCommunication.updateMany({
    where: {
      id: row.id, tenantId: input.tenantId, status: row.status, updatedAt: row.updatedAt,
      OR: [
        { publicationSchedule: null },
        { publicationSchedule: { isNot: { status: { in: ["SCHEDULED", "PROCESSING"] } } } },
      ],
    },
    data,
  });
  if (updated.count !== 1) throw new TeamCommunicationValidationError("Die Kampagne wurde geändert. Bitte neu laden.");

  if (input.attachmentIds !== undefined) {
    await syncPlatformCommunicationAttachments({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      communicationId: row.id,
      attachmentIds: input.attachmentIds,
    });
  }

  await recordPlatformCommunicationAudit({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "COMMUNICATION_UPDATED",
    communicationId: row.id,
    kind: row.kind,
    status: row.status,
  });

  return { id: row.id };
}

export async function markCampaignReady(input: {
  tenantId: string;
  campaignId: string;
  actorUserId: string;
}): Promise<{ id: string; status: PlatformCommunicationStatus }> {
  assertCommunicationPublicationAllowed();
  const row = await loadCampaignRow({ tenantId: input.tenantId, campaignId: input.campaignId });
  const restriction = await resolvedPublicationPurposeBlock(input.tenantId, row.orchestrationMetaJson, row.audienceSpecJson);
  if (restriction) throw new TeamCommunicationValidationError(restriction.message);
  if (!canTransitionCommunicationStatus(row.status, "READY")) {
    throw new TeamCommunicationValidationError("invalid status transition");
  }
  if (row.status === "READY") return { id: row.id, status: row.status };

  const updated = await prisma.platformCommunication.updateMany({
    where: { id: row.id, tenantId: input.tenantId, status: row.status, updatedAt: row.updatedAt },
    data: { status: "READY" },
  });
  if (updated.count !== 1) throw new TeamCommunicationValidationError("Die Kampagne wurde geändert. Bitte neu laden.");

  await recordPlatformCommunicationAudit({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "COMMUNICATION_UPDATED",
    communicationId: row.id,
    kind: row.kind,
    status: "READY",
  });

  return { id: row.id, status: "READY" };
}

export type PublishCampaignResult = {
  id: string;
  recipientCount: number;
  alreadyPublished: boolean;
};

export async function publishCampaign(input: {
  tenantId: string;
  campaignId: string;
  senderUserId: string;
}): Promise<PublishCampaignResult> {
  assertCommunicationPublicationAllowed();
  const row = await loadCampaignRow({ tenantId: input.tenantId, campaignId: input.campaignId });

  if (row.status === "PUBLISHED") {
    await requireCampaignSponsorScope(input.tenantId,input.senderUserId,row);
    const recipientCount = await prisma.platformCommunicationRecipientSnapshot.count({
      where: { tenantId: input.tenantId, communicationId: row.id },
    });
    return { id: row.id, recipientCount, alreadyPublished: true };
  }

  if (!canTransitionCommunicationStatus(row.status, "PUBLISHED")) {
    throw new TeamCommunicationValidationError("invalid status transition");
  }

  const audience = row.audienceSpecJson as CommunicationAudienceSpec;
  const restriction = await resolvedPublicationPurposeBlock(input.tenantId, row.orchestrationMetaJson, audience);
  if (restriction) throw new TeamCommunicationValidationError(restriction.message);
  if (communicationAudienceMutable(row.status)) {
    const audienceErr = validateCommunicationAudienceSpec(audience);
    if (audienceErr) throw new TeamCommunicationValidationError(audienceErr);
    await validateAudienceTenantOwnership(input.tenantId, audience);
  }

  const contextRef = row.contextRef as CommunicationContextRef;

  await validatePersonalisationBeforePublish({
    subject: row.subject,
    bodyText: row.bodyText,
    contextRef,
  });

  const dispatch = await resolveCommunicationRecipientsForDispatch(
    {
      tenantId: input.tenantId,
      senderActor: { userId: input.senderUserId },
      audience,
      context: contextRef,
      channel: "IN_APP",
      category: "CLUB_INFORMATION",
      mode: "DISPATCH",
    },
    input.campaignId,
  );

  const fingerprint = dispatch.core.metadata.audienceFingerprint;
  const channelIntent = resolveCommunicationChannelIntent({
    orchestrationMetaJson: row.orchestrationMetaJson,
  });
  let emailSenderPublish;
  try {
    emailSenderPublish = await prepareEmailSenderForPublish({
      tenantId: input.tenantId,
      orchestrationMetaJson: row.orchestrationMetaJson,
      emailChannelEnabled: channelIntent.email,
    });
  } catch (error) {
    if (error instanceof EmailSenderResolutionError) {
      throw new TeamCommunicationValidationError(error.message);
    }
    throw error;
  }
  const dispatchAt = new Date();
  const personalisationByTarget = await renderPersonalisationForDeliveryTargets({
    tenantId: input.tenantId,
    contextRef,
    subject: row.subject,
    bodyText: row.bodyText,
    senderUserId: input.senderUserId,
    communicationId: input.campaignId,
    communicationKind: row.kind,
    emailSenderDisplayName:
      typeof emailSenderPublish.snapshotData.emailSenderDisplayNameSnapshot === "string"
        ? emailSenderPublish.snapshotData.emailSenderDisplayNameSnapshot
        : null,
    emailSenderAddress:
      typeof emailSenderPublish.snapshotData.emailSenderAddressSnapshot === "string"
        ? emailSenderPublish.snapshotData.emailSenderAddressSnapshot
        : null,
    deliveryTargets: dispatch.pipeline.deliveryTargets,
    at: dispatchAt,
  });

  const publishSnapshots = await buildCampaignPublishSnapshotCreateMany({
    tenantId: input.tenantId,
    communicationId: input.campaignId,
    audience,
    audienceFingerprint: fingerprint,
    resolvedAt: dispatch.core.metadata.resolvedAt,
    deliveryTargets: dispatch.pipeline.deliveryTargets,
    emailChannelEnabled: channelIntent.email,
    emailTransportReady: emailSenderPublish.emailTransportReady,
    personalisationByTarget,
  });

  if (publishSnapshots.totalCount === 0) {
    throw new TeamCommunicationValidationError("no eligible recipients for dispatch");
  }

  const publishedAt = dispatchAt;
  let published = false;

  await prisma.$transaction(async (tx) => {
    const transition = await tx.platformCommunication.updateMany({
      where: {
        id: row.id,
        tenantId: input.tenantId,
        status: { in: ["DRAFT", "READY"] },
        updatedAt: row.updatedAt,
      },
      data: {
        status: "PUBLISHED",
        publishedAt,
        audienceFingerprint: fingerprint,
        ...emailSenderPublish.snapshotData,
      },
    });

    if (transition.count === 0) {
      const current = await tx.platformCommunication.findFirst({
        where: { id: row.id, tenantId: input.tenantId },
        select: { status: true },
      });
      if (current?.status === "PUBLISHED") {
        return;
      }
      throw new TeamCommunicationValidationError("campaign publish transition failed");
    }

    published = true;

    await tx.platformCommunicationRecipientSnapshot.createMany({
      data: publishSnapshots.createManyData.map((snap) => ({
        ...snap,
        communicationId: row.id,
      })),
      skipDuplicates: true,
    });

    await emitCampaignPublishedNotifications(tx, {
      tenantId: input.tenantId,
      communicationId: row.id,
      subject: row.subject,
      internalName: row.internalName,
      bodyPreview: row.bodyText.slice(0, 240),
      deliveryUserIds: publishSnapshots.deliveryUserIds,
      excludeUserIds: [input.senderUserId],
    });
  });

  if (!published) {
    const recipientCount = await prisma.platformCommunicationRecipientSnapshot.count({
      where: { tenantId: input.tenantId, communicationId: row.id },
    });
    return { id: row.id, recipientCount, alreadyPublished: true };
  }

  await recordPlatformCommunicationAudit({
    tenantId: input.tenantId,
    actorUserId: input.senderUserId,
    action: "COMMUNICATION_PUBLISHED",
    communicationId: row.id,
    kind: row.kind,
    status: "PUBLISHED",
  });

  try {
    await enqueuePlatformCommunicationEmailDeliveries({
      tenantId: input.tenantId,
      communicationId: row.id,
      channelIntent,
      category: "CLUB_INFORMATION",
      actorUserId: input.senderUserId,
      communicationKind: row.kind,
    });
  } catch (error) {
    console.error("[platform-email] enqueue after campaign publish failed", {
      communicationId: row.id,
      message: error instanceof Error ? error.message : "unknown",
    });
  }

  return {
    id: row.id,
    recipientCount: publishSnapshots.totalCount,
    alreadyPublished: false,
  };
}

export async function archiveCampaign(input: {
  tenantId: string;
  campaignId: string;
  actorUserId: string;
}): Promise<void> {
  const row = await loadCampaignRow({ tenantId: input.tenantId, campaignId: input.campaignId });
  if (!canTransitionCommunicationStatus(row.status, "ARCHIVED")) {
    throw new TeamCommunicationValidationError("invalid status transition");
  }
  await requireCampaignSponsorScope(input.tenantId,input.actorUserId,row);
  if (row.status === "ARCHIVED") return;

  const archived=await prisma.platformCommunication.updateMany({
    where: { id: row.id, tenantId: input.tenantId, status: row.status, updatedAt: row.updatedAt },
    data: { status: "ARCHIVED" },
  });
  if(archived.count!==1)throw new TeamCommunicationValidationError("Die Kampagne wurde geändert. Bitte neu laden.");

  await recordPlatformCommunicationAudit({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "COMMUNICATION_ARCHIVED",
    communicationId: row.id,
    kind: row.kind,
    status: "ARCHIVED",
  });
}
