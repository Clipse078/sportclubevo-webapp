import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getAuthorizedPersonIdsForUser } from "@/lib/participation/authorization";
import { getEffectiveNotificationPreference } from "./preference-service";
import { requirementPersonalExecutionHref } from "./deduplication";

export const REQUIREMENT_CHANGE_COPY = {
  title: "Anforderung aktualisiert",
  body: "Eine Anforderung wurde geändert. Öffne SportClubEvo, um die Details sicher anzusehen.",
} as const;

function recipientScope(tenantId: string, subjectIds: string[]): Prisma.RequirementRecipientWhereInput {
  return { tenantId, removedAt: null, subjectPersonId: { in: subjectIds },
    requirement: { tenantId, status: { in: ["ACTIVE", "CLOSED"] } } };
}

/** No requirement change is readable without current canonical responder
 * authorization. Historical non-change events are not modified here. */
export async function readableRequirementChangeWhere(tenantId: string, userId: string, baseWhere: Prisma.NotificationWhereInput): Promise<Prisma.NotificationWhereInput> {
  const other: Prisma.NotificationWhereInput = { type: { not: "REQUIREMENT_CHANGED" } };
  if (typeof baseWhere.type === "object" && baseWhere.type !== null && Array.isArray(baseWhere.type.in) && !baseWhere.type.in.includes("REQUIREMENT_CHANGED")) return other;
  const candidate = await prisma.notification.findFirst({
    where: { AND: [baseWhere, { tenantId, recipientUserId: userId, type: "REQUIREMENT_CHANGED" }] },
    select: { id: true },
  });
  if (!candidate) return other;
  const ids = await getAuthorizedPersonIdsForUser(tenantId, userId);
  if (!ids.length) return other;
  return { OR: [other, { type: "REQUIREMENT_CHANGED", entityType: "REQUIREMENT",
    requirementNoticeRecipient: { is: recipientScope(tenantId, ids) } }] };
}

export async function requirementChangeEmailDestination(tenantId: string, userId: string, notificationId: string, expectedEmail: string): Promise<string | null> {
  const membership = await prisma.tenantMembership.findFirst({
    where: { tenantId, userId, isActive: true, user: { isActive: true, email: expectedEmail }, tenant: { status: "ACTIVE" } },
    select: { id: true },
  });
  if (!membership) return null;
  const ids = await getAuthorizedPersonIdsForUser(tenantId, userId);
  if (!ids.length) return null;
  const current = await prisma.notification.findFirst({
    where: { id: notificationId, tenantId, recipientUserId: userId, type: "REQUIREMENT_CHANGED",
      entityType: "REQUIREMENT", readAt: null,
      requirementNoticeRecipient: { is: { ...recipientScope(tenantId, ids), requirement: { tenantId, status: "ACTIVE" } } } },
    select: { requirementNoticeRecipientId: true, entityId: true, requirementNoticeRecipient: { select: { requirementId: true } } },
  });
  if (!current?.requirementNoticeRecipientId || current.entityId !== current.requirementNoticeRecipient?.requirementId) return null;
  const pref = await getEffectiveNotificationPreference(tenantId, userId, "REQUIREMENT_CHANGED");
  return pref.emailEnabled ? requirementPersonalExecutionHref(current.requirementNoticeRecipientId) : null;
}
