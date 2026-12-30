import type { NotificationType, Prisma } from "@prisma/client";

export const NOTIFICATION_FILTERS = [
  { value: "ALL", query: "all", label: "Alle" },
  { value: "UNREAD", query: "unread", label: "Ungelesen" },
  { value: "ASSIGNED", query: "assigned", label: "Mir zugewiesen" },
  { value: "MENTIONS", query: "mentions", label: "Erwähnungen" },
  { value: "LATER", query: "later", label: "Später" },
] as const;

export type NotificationFilter = (typeof NOTIFICATION_FILTERS)[number]["value"];

const assignmentTypes = [
  "TASK_ASSIGNED", "SUBTASK_ASSIGNED", "TARGET_ASSIGNED", "STRATEGY_ASSIGNED",
  "REQUIREMENT_ASSIGNED", "PLAYER_RELEASE_ASSIGNED", "MELDUNG_ASSIGNED",
] satisfies NotificationType[];

const mentionTypes = [
  "TASK_MENTION", "INTERNAL_COMMENT_MENTION", "MELDUNG_MENTION",
  "TENANT_DOCUMENTATION_MENTION",
] satisfies NotificationType[];

export function parseNotificationFilter(view: unknown): NotificationFilter {
  return NOTIFICATION_FILTERS.find(filter => filter.query === view)?.value ?? "ALL";
}

export function parseNotificationPage(value: unknown): number {
  const page = typeof value === "number" ? value : typeof value === "string" && /^\d+$/.test(value) ? Number(value) : 1;
  return Number.isSafeInteger(page) && page > 0 && page <= 100_000_000 ? page : 1;
}

export function notificationFilterHref(filter: NotificationFilter, page?: number): string {
  const query = NOTIFICATION_FILTERS.find(entry => entry.value === filter)?.query ?? "all";
  return `/dashboard/notifications?view=${query}${page !== undefined ? `&page=${page}` : ""}`;
}

/** Combine with recipient, delivery and current-entity visibility predicates
 * before both count and pagination. No filtering of a paginated client list. */
export function activeInboxWhere(now: Date): Prisma.NotificationWhereInput {
  return { OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }] };
}

export function notificationFilterWhere(filter: NotificationFilter, now: Date): Prisma.NotificationWhereInput {
  const active = activeInboxWhere(now);
  switch (filter) {
    case "UNREAD": return { ...active, readAt: null };
    case "ASSIGNED": return { ...active, type: { in: assignmentTypes } };
    case "MENTIONS": return { ...active, type: { in: mentionTypes } };
    case "LATER": return { snoozedUntil: { gt: now } };
    case "ALL": return active;
  }
}
