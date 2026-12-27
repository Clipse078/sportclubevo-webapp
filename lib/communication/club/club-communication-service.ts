import { requireCampaignSponsorScope, visibleSponsorScopedRows, campaignNeedsSponsorScope } from "@/lib/communication/campaign/campaign-sponsor-scope";
import { hasRestrictedSavedAudience, UNSUPPORTED_SAVED_AUDIENCE } from "@/lib/communication/zielgruppen/saved-sponsor-scope";
import { resolvedPublicationPurposeBlock } from "@/lib/communication/preferences/resolved-publication-purpose";
/**
 * SCE-COMM-11 — Club communication application service (presentation-independent).
 *
 * Dynamic audiences resolve at publish time; draft save stores audience intent only.
 */

import { assertCommunicationPublicationAllowed } from "@/lib/communication/acceptance-draft-policy";
import { mitteilungListFilter } from "./mitteilung-list-filter";
import type { PlatformCommunicationKind, Prisma } from "@prisma/client";
import { resolvePublicationCommunicationPreferenceCategory } from "@/lib/communication/preferences/publication-category";
import {
  readPublicationPurpose, withPublicationPurpose, type PublicationPurpose,
} from "@/lib/communication/preferences/publication-purpose";
import { prisma } from "@/lib/db/prisma";
import { isCommunicationKind } from "@/lib/communication/platform/communication-kinds";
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
import { syncPlatformCommunicationAttachments } from "@/lib/communication/attachment-service";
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
import { emitClubCommunicationPublishedNotifications } from "@/lib/communication/club/club-communication-notification-producer";
import { resolveCommunicationChannelIntent } from "@/lib/communication/platform-email/communication-channel-intent";
import { EmailSenderResolutionError } from "@/lib/communication/sender-identity/sender-identity-resolution-service";
import { prepareEmailSenderForPublish } from "@/lib/communication/sender-identity/prepare-email-sender-for-publish";
import {
  parseEmailSenderIdentityIdFromOrchestration,
  withEmailSenderIdentityInOrchestration,
} from "@/lib/communication/sender-identity/communication-email-sender-intent";
import { defaultCampaignOrchestrationMeta } from "@/lib/communication/campaign/campaign-orchestration-meta";
import { enqueuePlatformCommunicationEmailDeliveries } from "@/lib/communication/platform-email/platform-email-dispatch-service";
import { resolvePersonIdForUser } from "@/lib/teams/team-document-auth";
import { MAX_TEAM_COMMUNICATION_BODY_LENGTH } from "@/lib/communication/team/team-communication-constants";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";
import {
  renderPersonalisationForDeliveryTargets,
  validatePersonalisationBeforePublish,
} from "@/lib/communication/personalisation/publish-personalisation";
import type { CommunicationContextRef } from "@/lib/communication/platform/communication-context";
import {
  applyPersonalSignatureToOutbound,
  personalSignatureFreezeJson,
  personalSignatureSupportedForMitteilungKind,
} from "@/lib/communication/personal-signature/personal-signature-service";
import { parsePersonalSignatureFreezeJson } from "@/lib/communication/personal-signature/personal-signature-freeze";

export type ClubCommunicationListItem = {
  id: string;
  kind: PlatformCommunicationKind;
  status: string;
  bodyText: string;
  subject: string | null;
  acknowledgementRequired: boolean;
  publishedAt: string | null;
  createdAt: string;
  audienceSummary: string;
  senderPerson: { id: string; firstName: string; lastName: string; displayName?: string | null } | null;
  scheduleStatus?: string | null;
  scheduledAt?: string | null;
  deliverySnapshotCount?: number | null;
};

export type ClubCommunicationDetail = ClubCommunicationListItem & {
  audienceSpec: CommunicationAudienceSpec;
  audienceReviewRequired?:boolean;
  purpose: PublicationPurpose | null;
  draftEmailSenderIdentityId: string | null;
};

const CLUB_KINDS = new Set<PlatformCommunicationKind>(["MESSAGE", "ANNOUNCEMENT", "ALERT"]);

const LIST_INCLUDE = {
  senderPerson: { select: { id: true, firstName: true, lastName: true, displayName: true } },
  _count: { select: { recipientSnapshots: true } },
} satisfies Prisma.PlatformCommunicationInclude;

function sanitizeBodyText(body: string): string {
  const trimmed = body.replace(/\r\n/g, "\n").trim();
  if (!trimmed) throw new TeamCommunicationValidationError("body is required");
  if (trimmed.length > MAX_TEAM_COMMUNICATION_BODY_LENGTH) {
    throw new TeamCommunicationValidationError("body exceeds maximum length");
  }
  return trimmed;
}

function assertClubKind(kind: string): PlatformCommunicationKind {
  if (!isCommunicationKind(kind)) {
    throw new TeamCommunicationValidationError("invalid communication kind");
  }
  if (!CLUB_KINDS.has(kind as PlatformCommunicationKind)) {
    throw new TeamCommunicationValidationError(`kind ${kind} is not enabled for club communication`);
  }
  return kind as PlatformCommunicationKind;
}

async function loadClubCommunicationRow(input: { tenantId: string; communicationId: string }) {
  const row = await prisma.platformCommunication.findFirst({
    where: { id: input.communicationId, tenantId: input.tenantId,kind:{in:[...CLUB_KINDS]},
      conversation:{tenantId:input.tenantId,contextKind:"ORGANISATION",conversationKind:"ORG_GENERAL",namedThreadSlug:"",teamId:null}},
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

export async function listClubCommunications(input: {
  tenantId: string;
  limit?: number;
  status?: string;
  kind?: string;
  search?: string;
  senderPersonId?: string;
  viewerUserId: string;
  viewerCanSend: boolean;
}): Promise<ClubCommunicationListItem[]> {
  const conversation = await findOrganisationCommunicationConversation({
    tenantId: input.tenantId,
  });
  if (!conversation) return [];

  const limit = Math.min(Math.max(input.limit ?? 50, 1), 100);
  const filter = mitteilungListFilter(input.tenantId, input.status, input.viewerCanSend);
  if (!filter) return [];

  const rows = await prisma.platformCommunication.findMany({
    where: {
      tenantId: input.tenantId,
      conversationId: conversation.id,
      kind: input.kind ? assertClubKind(input.kind) : { in:[...CLUB_KINDS] },
      ...filter.where,
      ...(input.senderPersonId ? { senderPersonId: input.senderPersonId } : {}),
      ...(input.search?.trim()
        ? {
            OR: [
              { subject: { contains: input.search.trim(), mode: "insensitive" as const } },
              { bodyText: { contains: input.search.trim(), mode: "insensitive" as const } },
            ],
          }
        : {}),
    },
    orderBy: filter.orderBy,
    take: limit,
    include: LIST_INCLUDE,
  });

  const visibleRows = await visibleSponsorScopedRows(input.tenantId, input.viewerUserId, rows);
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

  const finalRows = await visibleSponsorScopedRows(input.tenantId, input.viewerUserId, visibleRows);
  return finalRows.map((row) => {
    const audience = row.audienceSpecJson as CommunicationAudienceSpec;
    const schedule = scheduleByCommunicationId.get(row.id);
    return {
      id: row.id,
      kind: row.kind,
      status: row.status,
      bodyText: row.bodyText,
      subject: row.subject,
      acknowledgementRequired: row.acknowledgementRequired,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      audienceSummary: summarizeClubAudienceSpec(audience),
      senderPerson: row.senderPerson,
      scheduleStatus: schedule?.status ?? null,
      scheduledAt: schedule?.scheduledAt.toISOString() ?? null,
      deliverySnapshotCount:
        row.status === "PUBLISHED" ? row._count.recipientSnapshots : null,
    };
  });
}

async function draftOrchestration(input: {
  tenantId: string;
  purpose?: PublicationPurpose;
  emailSenderIdentityId?: string | null;
}, existing?: Prisma.JsonValue | Prisma.InputJsonValue): Promise<Prisma.InputJsonValue | undefined> {
  if (!input.purpose && input.emailSenderIdentityId === undefined) return existing ?? undefined;
  const base = existing ?? defaultCampaignOrchestrationMeta();
  const meta = input.purpose ? withPublicationPurpose(base, input.purpose) : base;
  if (input.emailSenderIdentityId === undefined) return meta;
  const senderId = input.emailSenderIdentityId?.trim() || null;
  if (senderId && senderId !== parseEmailSenderIdentityIdFromOrchestration(existing)) {
    const sender = await prisma.tenantCommunicationSenderIdentity.findFirst({
      where: { id: senderId, tenantId: input.tenantId, status: "ACTIVE" },
      select: { id: true },
    });
    if (!sender) throw new TeamCommunicationValidationError("Bitte einen aktiven Vereinsabsender wählen.");
  }
  return withEmailSenderIdentityInOrchestration(meta, senderId) as Prisma.InputJsonObject;
}

export async function createClubCommunicationDraft(input: {
  tenantId: string;
  senderUserId: string;
  kind?: string;
  bodyText: string;
  subject?: string | null;
  audienceSpec: CommunicationAudienceSpec;
  contextRef?: CommunicationContextRef;
  acknowledgementRequired?: boolean;
  purpose?: PublicationPurpose;
  emailSenderIdentityId?: string | null;
  orchestrationMetaJson?: import("@prisma/client").Prisma.InputJsonValue;
}): Promise<{ id: string }> {
  const kind = assertClubKind(input.kind ?? "MESSAGE");
  const bodyText = sanitizeBodyText(input.bodyText);
  const contextRef = input.contextRef ?? createOrganisationCommunicationContext(input.tenantId);
  const ctxErr = validateCommunicationContextRef(input.tenantId, contextRef);
  if (ctxErr) throw new TeamCommunicationValidationError(ctxErr);

  const audienceErr = validateCommunicationAudienceSpec(input.audienceSpec);
  if (audienceErr) throw new TeamCommunicationValidationError(audienceErr);
  await validateAudienceTenantOwnership(input.tenantId, input.audienceSpec);
  const orchestrationMetaJson = await draftOrchestration(input, input.orchestrationMetaJson);
  await requireCampaignSponsorScope(input.tenantId, input.senderUserId, { orchestrationMetaJson, audienceSpecJson: input.audienceSpec });

  const conversation = await getOrCreateOrganisationCommunicationConversation({
    tenantId: input.tenantId,
  });
  const senderPersonId = await resolvePersonIdForUser(input.senderUserId, input.tenantId);

  const created = await prisma.platformCommunication.create({
    data: {
      tenantId: input.tenantId,
      conversationId: conversation.id,
      kind,
      status: "DRAFT",
      contextRef: contextRef as unknown as Prisma.InputJsonValue,
      senderPersonId,
      subject: input.subject?.trim() || null,
      bodyText,
      audienceSpecJson: input.audienceSpec as unknown as Prisma.InputJsonValue,
      orchestrationMetaJson,
      acknowledgementRequired: input.acknowledgementRequired === true,
      createdByUserId: input.senderUserId,
    },
    select: { id: true, kind: true, status: true },
  });

  await recordPlatformCommunicationAudit({
    tenantId: input.tenantId,
    actorUserId: input.senderUserId,
    action: "COMMUNICATION_CREATED",
    communicationId: created.id,
    kind: created.kind,
    status: created.status,
    ...(input.purpose ? { metadata: { purpose: input.purpose } } : {}),
  });

  return { id: created.id };
}

export async function updateClubCommunicationDraft(input: {
  tenantId: string;
  communicationId: string;
  actorUserId: string;
  bodyText?: string;
  subject?: string | null;
  audienceSpec?: CommunicationAudienceSpec;
  acknowledgementRequired?: boolean;
  purpose?: PublicationPurpose;
  emailSenderIdentityId?: string | null;
  attachmentIds?: string[];
}): Promise<{ id: string }> {
  const row = await loadClubCommunicationRow({
    tenantId: input.tenantId,
    communicationId: input.communicationId,
  });
  if (row.status !== "DRAFT") {
    throw new TeamCommunicationValidationError("only drafts can be edited");
  }
  if (row.createdByUserId && row.createdByUserId !== input.actorUserId) {
    throw new TeamCommunicationForbiddenError("draft edit denied");
  }

  const data: Prisma.PlatformCommunicationUpdateManyMutationInput = {};
  if (input.purpose || input.emailSenderIdentityId !== undefined) {
    data.orchestrationMetaJson = await draftOrchestration(input, row.orchestrationMetaJson);
  }
  if (input.bodyText !== undefined) data.bodyText = sanitizeBodyText(input.bodyText);
  if (input.subject !== undefined) data.subject = input.subject?.trim() || null;
  if (input.acknowledgementRequired !== undefined) {
    data.acknowledgementRequired = input.acknowledgementRequired === true;
  }
  if (input.audienceSpec) {
    const audienceErr = validateCommunicationAudienceSpec(input.audienceSpec);
    if (audienceErr) throw new TeamCommunicationValidationError(audienceErr);
    await validateAudienceTenantOwnership(input.tenantId, input.audienceSpec);
    data.audienceSpecJson = input.audienceSpec as unknown as Prisma.InputJsonValue;
  }

  const nextScope = { orchestrationMetaJson: data.orchestrationMetaJson ?? row.orchestrationMetaJson, audienceSpecJson: data.audienceSpecJson ?? row.audienceSpecJson };
  await requireCampaignSponsorScope(input.tenantId, input.actorUserId, row, nextScope);
  if (await hasRestrictedSavedAudience(input.tenantId, row.audienceSpecJson,{allowInactive:true}) ||
      (await campaignNeedsSponsorScope(input.tenantId, row) && !await campaignNeedsSponsorScope(input.tenantId, nextScope))) {
    throw new TeamCommunicationValidationError(UNSUPPORTED_SAVED_AUDIENCE);
  }
  const result = await prisma.platformCommunication.updateMany({
    where: {
      tenantId: input.tenantId, id: row.id, status: "DRAFT", updatedAt: row.updatedAt,
      OR: [
        { publicationSchedule: null },
        { publicationSchedule: { isNot: { status: { in: ["SCHEDULED", "PROCESSING"] } } } },
      ],
    },
    data,
  });
  if (result.count !== 1) throw new TeamCommunicationValidationError("Die Nachricht wurde geändert. Bitte neu laden.");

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
    ...(input.purpose ? { metadata: { purpose: input.purpose } } : {}),
  });

  return { id: row.id };
}

export async function publishClubCommunication(input: {
  tenantId: string;
  communicationId: string;
  senderUserId: string;
  includePersonalSignature?: boolean;
  emailSenderIdentityId?: string | null;
}): Promise<{ id: string; recipientCount: number }> {
  assertCommunicationPublicationAllowed();
  const row = await loadClubCommunicationRow({
    tenantId: input.tenantId,
    communicationId: input.communicationId,
  });
  const orchestrationMetaJson: Prisma.InputJsonValue | undefined = input.emailSenderIdentityId
    ? (withEmailSenderIdentityInOrchestration(
        row.orchestrationMetaJson ?? defaultCampaignOrchestrationMeta(),
        input.emailSenderIdentityId,
      ) as Prisma.InputJsonValue)
    : undefined;
  if (!canTransitionCommunicationStatus(row.status, "PUBLISHED")) {
    throw new TeamCommunicationValidationError("invalid status transition");
  }
  const audience = row.audienceSpecJson as CommunicationAudienceSpec;
  const restriction = await resolvedPublicationPurposeBlock(input.tenantId, row.orchestrationMetaJson, audience);
  if (restriction) throw new TeamCommunicationValidationError(restriction.message);

  let personalSignatureFreeze = parsePersonalSignatureFreezeJson(row.personalSignatureFreezeJson);
  let signatureChanged = false;
  if (personalSignatureSupportedForMitteilungKind(row.kind)) {
    try {
      const applied = await applyPersonalSignatureToOutbound({
        tenantId: input.tenantId,
        userId: input.senderUserId,
        messageBody: row.bodyText,
        includePersonalSignature: input.includePersonalSignature,
      });
      personalSignatureFreeze = applied.freeze;
      if (applied.bodyText !== row.bodyText || applied.freeze) {
        row.bodyText = sanitizeBodyText(applied.bodyText);
        signatureChanged = true;
      }
    } catch {
      throw new TeamCommunicationValidationError("body exceeds maximum length");
    }
  }

  if (communicationAudienceMutable(row.status)) {
    const audienceErr = validateCommunicationAudienceSpec(audience);
    if (audienceErr) throw new TeamCommunicationValidationError(audienceErr);
    await validateAudienceTenantOwnership(input.tenantId, audience);
  }

  const contextRef = row.contextRef as CommunicationContextRef;
  const category = resolvePublicationCommunicationPreferenceCategory(row);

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
      category,
      mode: "DISPATCH",
    },
    input.communicationId,
  );

  const fingerprint = dispatch.core.metadata.audienceFingerprint;
  const effectiveOrchestration = orchestrationMetaJson ?? row.orchestrationMetaJson;
  const channelIntent = resolveCommunicationChannelIntent({
    orchestrationMetaJson: effectiveOrchestration,
  });
  let emailSenderPublish;
  try {
    emailSenderPublish = await prepareEmailSenderForPublish({
      tenantId: input.tenantId,
      orchestrationMetaJson: effectiveOrchestration,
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
    communicationId: input.communicationId,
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
    personalSignatureFreeze,
    at: dispatchAt,
  });

  const publishSnapshots = await buildCampaignPublishSnapshotCreateMany({
    tenantId: input.tenantId,
    communicationId: input.communicationId,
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

  await prisma.$transaction(async (tx) => {
    const result = await tx.platformCommunication.updateMany({
      where: { tenantId: input.tenantId, id: row.id, status: row.status, updatedAt: row.updatedAt },
      data: {
        status: "PUBLISHED",
        publishedAt,
        audienceFingerprint: fingerprint,
        ...(signatureChanged ? { bodyText: row.bodyText } : {}),
        ...(signatureChanged && personalSignatureFreeze ? {
          personalSignatureFreezeJson: personalSignatureFreezeJson(personalSignatureFreeze),
        } : {}),
        ...(orchestrationMetaJson !== undefined ? { orchestrationMetaJson } : {}),
        ...emailSenderPublish.snapshotData,
      },
    });
    if (result.count !== 1) throw new TeamCommunicationValidationError("Die Nachricht wurde geändert. Bitte neu laden.");

    await tx.platformCommunicationRecipientSnapshot.createMany({
      data: publishSnapshots.createManyData.map((snap) => ({
        ...snap,
        communicationId: row.id,
      })),
      skipDuplicates: true,
    });

    await emitClubCommunicationPublishedNotifications(tx, {
      tenantId: input.tenantId,
      communicationId: row.id,
      kind: row.kind,
      title: row.subject?.trim() || defaultTitleForKind(row.kind),
      bodyPreview: row.bodyText.slice(0, 240),
      deliveryUserIds: publishSnapshots.deliveryUserIds,
      excludeUserIds: [input.senderUserId],
    });
  });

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
      category,
      actorUserId: input.senderUserId,
      communicationKind: row.kind,
    });
  } catch (error) {
    console.error("[platform-email] enqueue after club publish failed", {
      communicationId: row.id,
      message: error instanceof Error ? error.message : "unknown",
    });
  }

  return { id: row.id, recipientCount: publishSnapshots.totalCount };
}

function defaultTitleForKind(kind: PlatformCommunicationKind): string {
  if (kind === "ANNOUNCEMENT") return "Vereins-Mitteilung";
  if (kind === "ALERT") return "Vereins-Alarm";
  return "Vereins-Nachricht";
}

export async function archiveClubCommunication(input: {
  tenantId: string;
  communicationId: string;
  actorUserId: string;
}): Promise<void> {
  const row = await loadClubCommunicationRow({
    tenantId: input.tenantId,
    communicationId: input.communicationId,
  });
  await requireCampaignSponsorScope(input.tenantId, input.actorUserId, row);
  if (!canTransitionCommunicationStatus(row.status, "ARCHIVED")) {
    throw new TeamCommunicationValidationError("invalid status transition");
  }

  const changed = await prisma.platformCommunication.updateMany({
    where: { id: row.id, tenantId: input.tenantId, status: row.status, updatedAt: row.updatedAt },
    data: { status: "ARCHIVED" },
  });
  if (changed.count !== 1) throw new TeamCommunicationValidationError("Die Nachricht wurde geändert. Bitte neu laden.");

  await recordPlatformCommunicationAudit({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    action: "COMMUNICATION_ARCHIVED",
    communicationId: row.id,
    kind: row.kind,
    status: "ARCHIVED",
  });
}

export async function getClubCommunicationById(input: {
  tenantId: string;
  communicationId: string;
  viewerCanSend: boolean;
  viewerUserId: string;
}): Promise<ClubCommunicationDetail | null> {
  const row = await loadClubCommunicationRow({
    tenantId: input.tenantId,
    communicationId: input.communicationId,
  });
  if (!input.viewerCanSend && row.status === "DRAFT") {
    throw new TeamCommunicationForbiddenError();
  }

  const full = await prisma.platformCommunication.findFirst({
    where: { id: row.id, tenantId: input.tenantId, conversationId:row.conversationId,status:row.status,updatedAt:row.updatedAt },
    include: LIST_INCLUDE,
  });
  if (!full) return null;
  await requireCampaignSponsorScope(input.tenantId, input.viewerUserId, full);

  const audience = full.audienceSpecJson as CommunicationAudienceSpec;
  const schedule = await prisma.platformCommunicationPublicationSchedule.findFirst({
    where: {
      tenantId: input.tenantId,
      communicationId: full.id,
      status: { in: ["SCHEDULED", "PROCESSING"] },
    },
    select: { status: true, scheduledAt: true },
  });
  const audienceReviewRequired=await campaignNeedsSponsorScope(input.tenantId,full);
  await requireCampaignSponsorScope(input.tenantId,input.viewerUserId,full);
  return {
    id: full.id,
    kind: full.kind,
    status: full.status,
    bodyText: full.bodyText,
    subject: full.subject,
    acknowledgementRequired: full.acknowledgementRequired,
    publishedAt: full.publishedAt?.toISOString() ?? null,
    createdAt: full.createdAt.toISOString(),
    audienceSummary: summarizeClubAudienceSpec(audience),
    senderPerson: full.senderPerson,
    scheduleStatus: schedule?.status ?? null,
    scheduledAt: schedule?.scheduledAt.toISOString() ?? null,
    deliverySnapshotCount:
      full.status === "PUBLISHED" ? full._count.recipientSnapshots : null,
    audienceSpec: audience,
    audienceReviewRequired,
    purpose: readPublicationPurpose(full.orchestrationMetaJson) ?? null,
    draftEmailSenderIdentityId: input.viewerCanSend && full.status === "DRAFT"
      ? parseEmailSenderIdentityIdFromOrchestration(full.orchestrationMetaJson) : null,
  };
}
