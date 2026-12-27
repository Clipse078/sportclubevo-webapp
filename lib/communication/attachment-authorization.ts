import { visibleSponsorFileParent, isRecordFile } from "./record-attachment-boundary";
import {
  type Prisma,
} from "@prisma/client";
import { inboxConversationVisibility } from "@/lib/communication/inbox/conversation-scope";
import { inboxOperationCapabilities } from "@/lib/communication/inbox/authorization";
import { resolveSponsorRecordCommunicationAccess } from "@/lib/communication/sponsor/sponsor-record-delivery-guard";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { prisma } from "@/lib/db/prisma";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { resolveClubCommunicationAuthorization } from "@/lib/communication/club/club-communication-authorization";
import { resolveTeamCommunicationAuthorization } from "@/lib/communication/team/team-communication-authorization";
import { campaignNeedsSponsorScope,hasCampaignSponsorScope } from "@/lib/communication/campaign/campaign-sponsor-scope";
import {
  CommunicationAttachmentServiceError,
} from "@/lib/communication/attachment-service";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";

export type AuthorizedCommunicationAttachment = {
  id: string;
  tenantId: string;
  storageKey: string;
  sanitizedFilename: string;
  contentType: string;
  sizeBytes: number;
  lifecycleStatus: string;
  scanStatus: string;
  checksumSha256: string;
};

async function requireActiveTenantMembership(tenantId: string, actorUserId: string) {
  const membership = await prisma.tenantMembership.findFirst({
    where: {
      tenantId,
      userId: actorUserId,
      isActive: true,
      tenant: { status: "ACTIVE" },
      user: { isActive: true },
    },
    select: { id: true },
  });
  if (!membership) {
    throw new CommunicationAttachmentServiceError(
      "FORBIDDEN",
      "Der Benutzer gehört nicht zum aktiven Mandanten.",
    );
  }
}

async function tenantHasAnyPermission(
  tenantId: string,
  userId: string,
  keys: readonly string[],
): Promise<boolean> {
  const resolver = createEffectivePermissionResolver(prisma);
  const { tenant } = await resolver.getEffectivePermissions({ userId, tenantId });
  return keys.some((key) => tenant.includes(key));
}

async function canAccessRegistrationThreadMessage(input: {
  tenantId: string;
  actorUserId: string;
  messageId: string;
}): Promise<boolean> {
  const registrationKeys = [
    PERMISSIONS.REGISTRATIONS_VIEW,
    PERMISSIONS.REGISTRATIONS_EDIT,
    ...TENANT_ADMINISTRATION_PERMISSIONS,
  ];
  if (!(await tenantHasAnyPermission(input.tenantId, input.actorUserId, registrationKeys))) {
    return false;
  }
  const message = await prisma.communicationMessage.findFirst({
    where: {
      id: input.messageId,
      tenantId: input.tenantId,
      thread: { tenantId: input.tenantId, targetType: { in: ["REGISTRATION", "WAITING_LIST_ENTRY"] } },
    },
    select: { id: true },
  });
  return Boolean(message);
}

async function canAccessSponsorRecordMessage(input: {
  tenantId: string;
  tenantKey?: string;
  actorUserId: string;
  messageId: string;
}): Promise<boolean> {
  const tenantKey = input.tenantKey ?? (await prisma.tenant.findFirst({
    where: { id: input.tenantId, status: "ACTIVE" }, select: { key: true },
  }))?.key;
  if (!tenantKey) return false;
  const auth = await resolveSponsorRecordCommunicationAccess(prisma, {
    tenantId: input.tenantId, tenantKey, actorUserId: input.actorUserId,
  });
  if (!auth?.canView) return false;
  const message = await prisma.communicationMessage.findFirst({
    where: {
      id: input.messageId, tenantId: input.tenantId,
      thread: { tenantId: input.tenantId, targetType: "SPONSOR_ORGANISATION" },
      // Draft files are not shared with other sponsor readers.
      OR: [{ status: { not: "DRAFT" } }, { createdByUserId: input.actorUserId }],
    },
    select: { thread: { select: { targetId: true } } },
  });
  if (!message) return false;
  return Boolean(await prisma.sponsorOrganisation.findFirst({
    where: { tenantId: input.tenantId, id: message.thread.targetId },
    select: { id: true },
  }));
}

async function canAccessCommunicationCenterMessage(input: {
  tenantId: string;
  tenantKey?: string;
  actorUserId: string;
  messageId: string;
}): Promise<boolean> {
  const tenantKey = input.tenantKey ?? (await prisma.tenant.findFirst({
    where: { id: input.tenantId, status: "ACTIVE" }, select: { key: true },
  }))?.key;
  if (!tenantKey) return false;
  const effective = await readFreshRecordSources(prisma, {
    tenantId: input.tenantId, tenantKey, userId: input.actorUserId,
  });
  if (!effective || !inboxOperationCapabilities(effective).canView) return false;

  const message = await prisma.communicationCenterMessage.findFirst({
    where: {
      id: input.messageId,
      tenantId: input.tenantId,
      conversation: inboxConversationVisibility({ tenantId: input.tenantId, userId: input.actorUserId }),
    },
    select: { id: true },
  });
  return Boolean(message);
}

async function canAccessPlatformCommunication(input: {
  tenantId: string;
  tenantKey: string;
  actorUserId: string;
  communicationId: string;
}): Promise<boolean> {
  const communication = await prisma.platformCommunication.findFirst({
    where: {
      id: input.communicationId,
      tenantId: input.tenantId,
      conversation: { tenantId: input.tenantId },
    },
    select: {
      status: true,
      createdByUserId: true,audienceSpecJson:true,orchestrationMetaJson:true,
      conversation: { select: { contextKind: true, teamId: true,conversationKind:true,namedThreadSlug:true } },
    },
  });
  if (!communication) return false;

  const {conversation,status,createdByUserId}=communication;
  const isAuthor=createdByUserId===input.actorUserId;
  const published=status==="PUBLISHED";
  const isClub=conversation.contextKind==="ORGANISATION" && conversation.teamId===null &&
    conversation.conversationKind==="ORG_GENERAL" && conversation.namedThreadSlug==="";
  const isTeam=conversation.contextKind==="TEAM" && !!conversation.teamId &&
    ["TEAM_GENERAL","TEAM_NAMED"].includes(conversation.conversationKind);
  const isDirect=conversation.contextKind==="DIRECT" && conversation.teamId===null &&
    conversation.conversationKind==="DIRECT_THREAD";
  // A management role is never a private-thread participant. Only current
  // exact-domain authority or the actual immutable delivery may grant bytes.
  if (isClub || isTeam) {
    const authInput={tenantId:input.tenantId,tenantKey:input.tenantKey,userId:input.actorUserId};
    const access=isClub ? await resolveClubCommunicationAuthorization(authInput) :
      await resolveTeamCommunicationAuthorization({...authInput,teamId:conversation.teamId!});
    if (access?.canView && (published || (isAuthor && access.canSend))) {
      if (!await campaignNeedsSponsorScope(input.tenantId,communication) ||
          await hasCampaignSponsorScope(input.tenantId,input.actorUserId)) return true;
    }
  }
  if (isDirect && isAuthor) return true;
  if (!published) return false;

  const snapshot = await prisma.platformCommunicationRecipientSnapshot.findFirst({
    where: {
      tenantId: input.tenantId,
      communicationId: input.communicationId,
      deliveryUserId: input.actorUserId,
    },
    select: { id: true },
  });
  return Boolean(snapshot);
}

export async function authorizeCommunicationAttachmentAccess(input: {
  tenantId: string;
  tenantKey?: string;
  actorUserId: string;
  attachmentId: string;
}): Promise<AuthorizedCommunicationAttachment> {
  const tenantId = input.tenantId.trim();
  const actorUserId = input.actorUserId.trim();
  const attachmentId = input.attachmentId.trim();
  if (!tenantId || !actorUserId || !attachmentId) {
    throw new CommunicationAttachmentServiceError(
      "INVALID_INPUT",
      "tenantId, actorUserId and attachmentId are required.",
    );
  }

  await requireActiveTenantMembership(tenantId, actorUserId);

  const attachment = await prisma.communicationAttachment.findFirst({
    where: { id: attachmentId, tenantId },
    select: {
      id: true,
      tenantId: true,
      storageKey: true,
      sanitizedFilename: true,
      contentType: true,
      sizeBytes: true,
      lifecycleStatus: true,
      scanStatus: true,
      checksumSha256: true,
      ingestionMetadata: true,
      sourceType: true, createdByUserId: true,
      messageLinks: { where: { tenantId }, select: { messageId: true } },
      communicationCenterMessageLinks: { where: { tenantId }, select: { messageId: true } },
      platformCommunicationLinks: { where: { tenantId }, select: { communicationId: true } },
    },
  });

  if (!attachment) {
    throw new CommunicationAttachmentServiceError(
      "ATTACHMENT_NOT_FOUND",
      "Anhang nicht gefunden.",
    );
  }

  const scoped = isRecordFile(attachment.ingestionMetadata);
  const parent = scoped && !attachment.communicationCenterMessageLinks.length &&
    !attachment.platformCommunicationLinks.length &&
    attachment.scanStatus==="CLEAN" && attachment.lifecycleStatus==="READY"
      ? await visibleSponsorFileParent(prisma,attachment,actorUserId) : null;
  if (scoped && !parent) {
    throw new CommunicationAttachmentServiceError("FORBIDDEN", "Kein Zugriff auf diesen Anhang.");
  }
  let authorized = false;

  for (const link of parent ? [{messageId:parent}] : attachment.messageLinks) {
    if (
      (!scoped && await canAccessRegistrationThreadMessage({
        tenantId,
        actorUserId,
        messageId: link.messageId,
      })) ||
      // Sponsor files require positive scan evidence even if storage has
      // prematurely marked the bytes READY. Preserve the independent legacy
      // access policies for registration and explicitly linked inbox files.
      (attachment.lifecycleStatus === "READY" && attachment.scanStatus === "CLEAN" &&
        await canAccessSponsorRecordMessage({
          tenantId, tenantKey: input.tenantKey, actorUserId, messageId: link.messageId,
        }))
    ) {
      authorized = true;
      break;
    }
  }

  if (!authorized) {
    for (const link of attachment.communicationCenterMessageLinks) {
      if (
        await canAccessCommunicationCenterMessage({
          tenantId, tenantKey: input.tenantKey,
          actorUserId,
          messageId: link.messageId,
        })
      ) {
        authorized = true;
        break;
      }
    }
  }

  if (!authorized && attachment.platformCommunicationLinks.length > 0) {
    const tenantKey =
      input.tenantKey ??
      (
        await prisma.tenant.findFirst({
          where: { id: tenantId },
          select: { key: true },
        })
      )?.key ??
      "";
    for (const link of attachment.platformCommunicationLinks) {
      if (
        await canAccessPlatformCommunication({
          tenantId,
          tenantKey,
          actorUserId,
          communicationId: link.communicationId,
        })
      ) {
        authorized = true;
        break;
      }
    }
  }

  if (!authorized) {
    throw new CommunicationAttachmentServiceError(
      "FORBIDDEN",
      "Kein Zugriff auf diesen Anhang.",
    );
  }

  const { ingestionMetadata: _private, createdByUserId: _owner, sourceType: _origin,
    messageLinks: _links, communicationCenterMessageLinks: _center, platformCommunicationLinks: _platform, ...file } = attachment;
  return file;
}

export function attachmentLinkCounts(attachment: {
  messageLinks?: ReadonlyArray<unknown>;
  communicationCenterMessageLinks?: ReadonlyArray<unknown>;
  platformCommunicationLinks?: ReadonlyArray<unknown>;
}): number {
  return (
    (attachment.messageLinks?.length ?? 0) +
    (attachment.communicationCenterMessageLinks?.length ?? 0) +
    (attachment.platformCommunicationLinks?.length ?? 0)
  );
}

export type OutboundAttachmentOwnershipScope = {
  platformCommunicationId?: string;
  messageId?: string;
  centerMessageId?: string;
};

export async function assertOutboundAttachmentOwnership(input: {
  tenantId: string;
  actorUserId: string;
  attachmentIds: string[];
  scope?: OutboundAttachmentOwnershipScope;
}): Promise<void> {
  if (input.attachmentIds.length === 0) return;

  const rows = await prisma.communicationAttachment.findMany({
    where: { tenantId: input.tenantId, id: { in: input.attachmentIds } },
    select: {
      id: true,
      createdByUserId: true,
      ingestionMetadata: true,
      messageLinks: { select: { messageId: true } },
      communicationCenterMessageLinks: { select: { messageId: true } },
      platformCommunicationLinks: { select: { communicationId: true } },
    },
  });

  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const id of input.attachmentIds) {
    const row = byId.get(id);
    if (!row) {
      throw new CommunicationAttachmentServiceError(
        "ATTACHMENT_NOT_FOUND",
        "Ein ausgewählter Anhang ist nicht mehr verfügbar.",
      );
    }
    if (isRecordFile(row.ingestionMetadata)) {
      throw new CommunicationAttachmentServiceError("ATTACHMENT_UNAVAILABLE","Dieser Anhang ist an eine Profilnachricht gebunden.");
    }
    if (row.createdByUserId && row.createdByUserId !== input.actorUserId) {
      throw new CommunicationAttachmentServiceError(
        "FORBIDDEN",
        "Dieser Anhang gehört einem anderen Benutzer.",
      );
    }

    const totalLinks = attachmentLinkCounts(row);
    if (totalLinks === 0) continue;

    const scope = input.scope;
    const messageLinks = row.messageLinks ?? [];
    const centerLinks = row.communicationCenterMessageLinks ?? [];
    const platformLinks = row.platformCommunicationLinks ?? [];
    const allLinksAllowed =
      scope &&
      messageLinks.every((link) => scope.messageId === link.messageId) &&
      centerLinks.every((link) => scope.centerMessageId === link.messageId) &&
      platformLinks.every((link) => scope.platformCommunicationId === link.communicationId);

    if (!allLinksAllowed) {
      throw new CommunicationAttachmentServiceError(
        "ATTACHMENT_UNAVAILABLE",
        "Ein Anhang ist bereits mit einer anderen Nachricht verknüpft.",
      );
    }
  }
}

