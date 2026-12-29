import type { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  getDefaultNotificationPreferences,
  isInAppOnly,
  resolveEffectivePreference,
  type NotificationChannelDefaults,
} from "./defaults";

export type NotificationPreferenceDto = {
  notificationType: NotificationType;
  inAppEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
};

export async function listNotificationPreferencesForUser(
  tenantId: string,
  userId: string,
): Promise<NotificationPreferenceDto[]> {
  const stored = await prisma.userNotificationPreference.findMany({
    where: { tenantId, userId },
  });
  const byType = new Map(stored.map((row) => [row.notificationType, row]));
  const defaults = getDefaultNotificationPreferences();

  return (Object.keys(defaults) as NotificationType[]).map((notificationType) => {
    const effective = resolveEffectivePreference(
      notificationType,
      byType.get(notificationType)
        ? {
            inAppEnabled: byType.get(notificationType)!.inAppEnabled,
            emailEnabled: byType.get(notificationType)!.emailEnabled,
            pushEnabled: byType.get(notificationType)!.pushEnabled,
          }
        : null,
    );
    return {
      notificationType,
      inAppEnabled: effective.inAppEnabled,
      emailEnabled: effective.emailEnabled,
      pushEnabled: effective.pushEnabled,
    };
  });
}

export async function getEffectiveNotificationPreference(
  tenantId: string,
  userId: string,
  type: NotificationType,
): Promise<NotificationChannelDefaults> {
  const row = await prisma.userNotificationPreference.findUnique({
    where: {
      tenantId_userId_notificationType: { tenantId, userId, notificationType: type },
    },
  });
  return resolveEffectivePreference(
    type,
    row
      ? {
          inAppEnabled: row.inAppEnabled,
          emailEnabled: row.emailEnabled,
          pushEnabled: row.pushEnabled,
        }
      : null,
  );
}

export async function upsertNotificationPreference(
  tenantId: string,
  userId: string,
  input: {
    notificationType: NotificationType;
    inAppEnabled: boolean;
    emailEnabled: boolean;
  },
): Promise<NotificationPreferenceDto> {
  // The web form edits only in-app and email. Do not inherit the database's
  // push=true default on first save or overwrite an existing push choice.
  const { notificationType, inAppEnabled } = input;
  const emailEnabled = !isInAppOnly(notificationType) && input.emailEnabled;
  const row = await prisma.userNotificationPreference.upsert({
    where: {
      tenantId_userId_notificationType: {
        tenantId,
        userId,
        notificationType: input.notificationType,
      },
    },
    create: {
      tenantId,
      userId,
      notificationType,
      inAppEnabled,
      emailEnabled,
      pushEnabled: getDefaultNotificationPreferences()[notificationType].pushEnabled,
    },
    update: {
      inAppEnabled,
      emailEnabled,
      ...(isInAppOnly(notificationType) ? { pushEnabled: false } : {}),
    },
  });

  return { notificationType, ...resolveEffectivePreference(notificationType, row) };
}

type PreferenceDb = Prisma.TransactionClient | typeof prisma;

export async function loadEffectivePreferencesForUsers(
  tx: PreferenceDb,
  tenantId: string,
  userIds: string[],
  type: NotificationType,
): Promise<Map<string, NotificationChannelDefaults>> {
  const unique = [...new Set(userIds)];
  const rows = await tx.userNotificationPreference.findMany({
    where: { tenantId, userId: { in: unique }, notificationType: type },
  });
  const map = new Map<string, NotificationChannelDefaults>();
  for (const userId of unique) {
    const row = rows.find((r) => r.userId === userId);
    map.set(
      userId,
      resolveEffectivePreference(
        type,
        row
          ? {
              inAppEnabled: row.inAppEnabled,
              emailEnabled: row.emailEnabled,
              pushEnabled: row.pushEnabled,
            }
          : null,
      ),
    );
  }
  return map;
}
