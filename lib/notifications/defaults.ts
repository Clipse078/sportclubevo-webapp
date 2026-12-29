import type { NotificationType } from "@prisma/client";

export type NotificationChannelDefaults = {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
};

const DEFAULTS: Record<NotificationType, NotificationChannelDefaults> = {
  STRATEGY_ASSIGNED: { inAppEnabled: true, emailEnabled: false, pushEnabled: false },
  TARGET_ASSIGNED: { inAppEnabled: true, emailEnabled: false, pushEnabled: false },
  TASK_ASSIGNED: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  SUBTASK_ASSIGNED: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  TASK_DUE_SOON: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  TASK_OVERDUE: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  TASK_DEADLINE_CHANGED: { inAppEnabled: true, emailEnabled: false, pushEnabled: false },
  TASK_REMINDER: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  TASK_MENTION: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  TASK_COMMENT: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  PARTICIPATION_REMINDER: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  PARTICIPATION_OVERDUE: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  REQUIREMENT_ASSIGNED: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  REQUIREMENT_REMINDER: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  REQUIREMENT_OVERDUE: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  REQUIREMENT_CHANGED: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  REQUIREMENT_CANCELLED: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  TEAM_COMMUNICATION_PUBLISHED: { inAppEnabled: true, emailEnabled: false, pushEnabled: true },
  TEAM_ANNOUNCEMENT_PUBLISHED: { inAppEnabled: true, emailEnabled: false, pushEnabled: true },
  TEAM_ALERT_PUBLISHED: { inAppEnabled: true, emailEnabled: false, pushEnabled: true },
  TEAM_POLL_PUBLISHED: { inAppEnabled: true, emailEnabled: false, pushEnabled: true },
  TEAM_DATE_POLL_PUBLISHED: { inAppEnabled: true, emailEnabled: false, pushEnabled: true },
  TEAM_REQUEST_PUBLISHED: { inAppEnabled: true, emailEnabled: false, pushEnabled: true },
  CLUB_COMMUNICATION_PUBLISHED: { inAppEnabled: true, emailEnabled: false, pushEnabled: true },
  CLUB_ANNOUNCEMENT_PUBLISHED: { inAppEnabled: true, emailEnabled: false, pushEnabled: true },
  CLUB_ALERT_PUBLISHED: { inAppEnabled: true, emailEnabled: false, pushEnabled: true },
  CLUB_CAMPAIGN_PUBLISHED: { inAppEnabled: true, emailEnabled: false, pushEnabled: true },
  PLAYER_RELEASE_TARGETED: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  PLAYER_RELEASE_ASSIGNED: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  MELDUNG_ASSIGNED: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  MELDUNG_REPORTER_REPLY: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  MELDUNG_RESOLVED: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  MELDUNG_MENTION: { inAppEnabled: true, emailEnabled: false, pushEnabled: false },
  TENANT_DOCUMENTATION_MENTION: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  SPONSOR_INVOICE_WORKFLOW: { inAppEnabled: true, emailEnabled: false, pushEnabled: false },
  SPONSOR_CONTRACT_EXPIRY: { inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  INTERNAL_COMMENT_MENTION: { inAppEnabled: true, emailEnabled: false, pushEnabled: false },
};

export function getDefaultNotificationPreferences(): Record<
  NotificationType,
  NotificationChannelDefaults
> {
  return { ...DEFAULTS };
}

export function isNotificationPreferenceType(value: unknown): value is NotificationType {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(DEFAULTS, value);
}

export function isInAppOnly(type: NotificationType): boolean {
  return type === "SPONSOR_INVOICE_WORKFLOW" || type === "TARGET_ASSIGNED" || type === "STRATEGY_ASSIGNED";
}

// Older preference payloads only carried the first two channels.
export function resolveEffectivePreference(
  type: NotificationType,
  stored: (Omit<NotificationChannelDefaults, "pushEnabled"> & { pushEnabled?: boolean }) | null,
): NotificationChannelDefaults {
  const base = DEFAULTS[type];
  if (!stored) return base;
  if (isInAppOnly(type)) {
    return { inAppEnabled: stored.inAppEnabled, emailEnabled: false, pushEnabled: false };
  }
  return {
    inAppEnabled: stored.inAppEnabled,
    emailEnabled: stored.emailEnabled,
    pushEnabled: stored.pushEnabled ?? false,
  };
}
