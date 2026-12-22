/**
 * In-app notifications for internal comment @mentions (sponsor slice + forward-compatible).
 */

import type { CommunicationTargetType } from "@prisma/client";
import { NotificationEntityType, NotificationType } from "@prisma/client";
import { NOTIFICATION_LOG_PREFIX } from "@/lib/notifications/constants";
import {
  buildInternalCommentMentionDedupKey,
  internalCommentTargetHref,
} from "@/lib/notifications/deduplication";
import { loadEffectivePreferencesForUsers } from "@/lib/notifications/preference-service";
import { createNotificationIdempotent } from "@/lib/notifications/notification-service";
import { prisma } from "@/lib/db/prisma";
import { canUserAccessPersonInternalComments, requirePersonInternalCommentTarget } from "@/lib/communication/person-internal-comment-access";
import { canUserViewSponsorInternalComments } from "@/lib/communication/sponsor-internal-comment-mentions";

export type InternalCommentMentionNotificationInput = {
  tenantId: string;
  tenantKey: string;
  threadId: string;
  commentId: string;
  commentExcerpt: string;
  targetType: CommunicationTargetType;
  targetId: string;
  authorUserId: string;
  mentionedUserIds: string[];
};

function mentionExcerpt(body: string, max = 160): string {
  const trimmed = body.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1)}…`;
}

async function filterEligibleRecipients(input: InternalCommentMentionNotificationInput): Promise<string[]> {
  const recipients = [
    ...new Set(
      input.mentionedUserIds.filter(
        (userId) => userId !== input.authorUserId && userId.trim().length > 0,
      ),
    ),
  ];
  if (recipients.length === 0) return [];

  if (input.targetType === "PERSON") {
    await requirePersonInternalCommentTarget(input.tenantId, input.targetId);
    return (await Promise.all(recipients.map(async id => await canUserAccessPersonInternalComments(input.tenantId, id) ? id : null))).filter((id): id is string => id !== null);
  }
  if (input.targetType === "SPONSOR_ORGANISATION") {
    const eligible: string[] = [];
    for (const userId of recipients) {
      if (
        await canUserViewSponsorInternalComments({
          tenantId: input.tenantId,
          tenantKey: input.tenantKey,
          userId,
        })
      ) {
        eligible.push(userId);
      }
    }
    return eligible;
  }

  return recipients;
}

async function resolveAuthorDisplayName(authorUserId: string, tenantId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: authorUserId },
    select: {
      firstName: true,
      lastName: true,
      person: {
        where: { tenantId },
        select: { displayName: true, firstName: true, lastName: true },
      },
    },
  });
  if (!user) return "Ein Teammitglied";
  if (user.person?.displayName?.trim()) {
    return user.person.displayName.trim();
  }
  if (user.person) {
    return `${user.person.firstName} ${user.person.lastName}`.trim();
  }
  return `${user.firstName} ${user.lastName}`.trim();
}

async function resolveTargetLabel(
  targetType: CommunicationTargetType,
  targetId: string,
  tenantId: string,
): Promise<string> {
  if (targetType === "SPONSOR_ORGANISATION") {
    const org = await prisma.sponsorOrganisation.findFirst({
      where: { id: targetId, tenantId },
      select: { name: true },
    });
    return org?.name ?? "Sponsor";
  }
  return "Eintrag";
}

export async function emitInternalCommentMentionNotifications(
  input: InternalCommentMentionNotificationInput,
): Promise<void> {
  try {
    const eligible = await filterEligibleRecipients(input);
    if (eligible.length === 0) return;

    const [authorDisplayName, targetLabel] = await Promise.all([
      resolveAuthorDisplayName(input.authorUserId, input.tenantId),
      resolveTargetLabel(input.targetType, input.targetId, input.tenantId),
    ]);

    const preferences = await loadEffectivePreferencesForUsers(
      prisma,
      input.tenantId,
      eligible,
      NotificationType.INTERNAL_COMMENT_MENTION,
    );

    const personInternal = input.targetType === "PERSON";
    // No profile name or comment content in notifications that may outlive staff access.
    const title = personInternal ? "Sie wurden in einem internen Personenkommentar erwähnt" : `${authorDisplayName} erwähnt Sie bei ${targetLabel}`;
    const body = personInternal ? "Öffnen Sie das Personenprofil, um den Kommentar zu lesen." : mentionExcerpt(input.commentExcerpt);
    const href = internalCommentTargetHref(input.targetType, input.targetId);

    for (const recipientUserId of eligible) {
      const pref = preferences.get(recipientUserId);
      if (!pref) continue;

      await createNotificationIdempotent(prisma, {
        tenantId: input.tenantId,
        recipientUserId,
        type: NotificationType.INTERNAL_COMMENT_MENTION,
        entityType: NotificationEntityType.COMMUNICATION,
        entityId: input.commentId,
        title,
        body,
        href,
        deduplicationKey: buildInternalCommentMentionDedupKey({
          commentId: input.commentId,
          recipientUserId,
        }),
        preferences: personInternal ? { ...pref, emailEnabled: false, pushEnabled: false } : pref,
      });
    }
  } catch (error) {
    console.error(`${NOTIFICATION_LOG_PREFIX} internal comment mention emit failed`, {
      tenantId: input.tenantId,
      threadId: input.threadId,
      commentId: input.commentId,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}