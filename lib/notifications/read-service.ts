import type { Prisma } from "@prisma/client";
import {
  NotificationChannel,
  NotificationDeliveryStatus,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { activeInboxWhere, notificationFilterWhere, parseNotificationPage, type NotificationFilter } from "./inbox-filter";
import { readableAssignmentWhere } from "./assignment-access";
import { readableTaskNoticeWhere } from "./task-notice-access";
import { readableRequirementNoticeScope, REQUIREMENT_CHANGE_COPY, isRequirementNotice, requirementNoticeHref } from "./requirement-change-access";
import { NOTIFICATION_CENTER_PAGE_SIZE, NOTIFICATION_HEADER_LATEST_LIMIT } from "./constants";

export class NotificationAccessError extends Error {
  constructor(message = "Notification not found") {
    super(message);
    this.name = "NotificationAccessError";
  }
}

export type NotificationListItem = {
  id: string;
  type: string;
  category: string;
  title: string;
  body: string;
  href: string;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
  unread: boolean;
  snoozedUntil?: string | null;
  updatedAt?: string;
  /** Only present for task notices in the full inbox, never the bell. */
  taskFollowing?: boolean;
};

function mapRow(row: {
  id: string;
  type: string;
  category: string;
  title: string;
  body: string;
  href: string;
  entityType: string | null;
  entityId: string | null;
  requirementNoticeRecipient?: { id: string; requirementId: string } | null;
  assignmentTargetId: string | null;
  assignmentStrategyId: string | null;
  readAt: Date | null;
  snoozedUntil?: Date | null;
  createdAt: Date;
  updatedAt?: Date;
}, recipientByNotice:ReadonlyMap<string,string>): NotificationListItem {
  const goal = row.type === "TARGET_ASSIGNED" && row.assignmentTargetId;
  const strategy = row.type === "STRATEGY_ASSIGNED" && row.assignmentStrategyId;
  const isChange = row.type === "REQUIREMENT_CHANGED";
  const requirement = isRequirementNotice(row.type) ? row.type : null;
  return {
    id: row.id,
    type: row.type,
    category: row.category,
    title: isChange ? REQUIREMENT_CHANGE_COPY.title : row.title,
    body: isChange ? REQUIREMENT_CHANGE_COPY.body : row.body,
    href: requirement ? requirementNoticeHref(requirement,recipientByNotice.get(row.id)) : goal ? "/vereinsleitung/targets/" + encodeURIComponent(goal)
      : strategy ? "/vereinsleitung/club-entwicklung?strategyId=" + encodeURIComponent(strategy) : row.href,
    entityType: row.entityType,
    entityId: requirement ? row.entityId : goal || strategy || row.entityId,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    unread: row.readAt === null,
    snoozedUntil: row.snoozedUntil?.toISOString() ?? null,
    updatedAt: row.updatedAt?.toISOString(),
  };
}

const notificationListSelect = {
  id: true, type: true, category: true, title: true, body: true, href: true,
  entityType: true, entityId: true, assignmentTargetId: true, assignmentStrategyId: true,
  taskNoticeTaskId: true, readAt: true, snoozedUntil: true, createdAt: true, updatedAt: true,
  requirementNoticeRecipient: { select: { id: true, requirementId: true } },
} satisfies Prisma.NotificationSelect;

/** In-app inbox visibility follows successful IN_APP channel delivery rows. */
export function inAppVisibleNotificationWhere(): Prisma.NotificationWhereInput {
  return {
    deliveries: {
      some: {
        channel: NotificationChannel.IN_APP,
        status: NotificationDeliveryStatus.SENT,
      },
    },
  };
}

async function readableNotificationScope(
  tenantId: string, userId: string, baseWhere: Prisma.NotificationWhereInput,
) {
  const [assignment,task,requirement]=await Promise.all([
    readableAssignmentWhere(tenantId,userId,baseWhere),
    readableTaskNoticeWhere(tenantId,userId,baseWhere),
    readableRequirementNoticeScope(tenantId,userId,baseWhere),
  ]);
  return {and:[assignment,task,requirement.where],recipientByNotice:requirement.recipientByNotice};
}

export async function getNotificationHeaderSummary(
  tenantId: string,
  userId: string,
  view: "badge" | "full" = "full",
): Promise<{ unreadCount: number; latest: NotificationListItem[] }> {
  const baseWhere: Prisma.NotificationWhereInput = {
    tenantId,
    recipientUserId: userId,
    ...inAppVisibleNotificationWhere(),
    ...activeInboxWhere(new Date()),
  };

  const scope = await readableNotificationScope(tenantId, userId,
    view === "badge" ? { ...baseWhere, readAt: null } : baseWhere);
  const readableWhere = { ...baseWhere, AND: scope.and };
  const count = prisma.notification.count({ where: { ...readableWhere, readAt: null } });
  if (view === "badge") return { unreadCount: await count, latest: [] };

  // Both reads share the same already authorised predicate; neither depends
  // on the other's result. Keep badge-only callers on the single count.
  const [unreadCount, rows] = await Promise.all([count, prisma.notification.findMany({
    where: readableWhere,
    select: notificationListSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: NOTIFICATION_HEADER_LATEST_LIMIT,
  })]);

  return {
    unreadCount,
    latest: rows.map(row=>mapRow(row,scope.recipientByNotice)),
  };
}

export async function listNotificationsForUser(input: {
  tenantId: string;
  userId: string;
  filter: NotificationFilter;
  page: number;
}): Promise<{ items: NotificationListItem[]; totalCount: number; unreadCount: number; pageCount: number }> {
  const page = parseNotificationPage(input.page);
  const baseWhere: Prisma.NotificationWhereInput = {
    tenantId: input.tenantId,
    recipientUserId: input.userId,
    ...inAppVisibleNotificationWhere(),
    ...notificationFilterWhere(input.filter, new Date()),
  };

  const scope=await readableNotificationScope(input.tenantId,input.userId,baseWhere);
  const where = { ...baseWhere, AND: scope.and };
  const [rows, counts] = await Promise.all([
    prisma.notification.findMany({
      where,
      select: notificationListSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * NOTIFICATION_CENTER_PAGE_SIZE,
      take: NOTIFICATION_CENTER_PAGE_SIZE,
    }),
    prisma.notification.count({ where, select: { _all: true, readAt: true } }),
  ]);

  // One bounded lookup for the visible page only; no extra badge query or N+1.
  const taskIds = [...new Set(rows.flatMap(row => row.entityType === "TASK" && row.taskNoticeTaskId ? [row.taskNoticeTaskId] : []))];
  const following = taskIds.length === 0 ? new Set<string>() : new Set((await prisma.taskFollower.findMany({
    where: { tenantId: input.tenantId, userId: input.userId, taskId: { in: taskIds } },
    select: { taskId: true },
  })).map(row => row.taskId));
  const totalCount = counts._all;
  const unreadCount = totalCount - counts.readAt;
  const pageCount = Math.max(1, Math.ceil(totalCount / NOTIFICATION_CENTER_PAGE_SIZE));

  return {
    items: rows.map(row => ({ ...mapRow(row,scope.recipientByNotice), ...(row.entityType === "TASK" && row.taskNoticeTaskId ? { taskFollowing: following.has(row.taskNoticeTaskId) } : {}) })),
    totalCount,
    unreadCount,
    pageCount,
  };
}

export async function markNotificationRead(
  tenantId: string,
  userId: string,
  notificationId: string,
  read: boolean,
): Promise<{ readAt: Date | null; updatedAt: Date }> {
  const updatedAt = new Date();
  const readAt = read ? updatedAt : null;
  const baseWhere: Prisma.NotificationWhereInput = {
    id: notificationId, tenantId, recipientUserId: userId, ...inAppVisibleNotificationWhere(),
  };
  const result = await prisma.notification.updateMany({
    where: { ...baseWhere, AND: (await readableNotificationScope(tenantId, userId, baseWhere)).and },
    data: { readAt, updatedAt },
  });
  if (result.count !== 1) {
    throw new NotificationAccessError();
  }
  return { readAt, updatedAt };
}

export async function markAllNotificationsRead(
  tenantId: string,
  userId: string,
): Promise<number> {
  const baseWhere: Prisma.NotificationWhereInput = {
    tenantId, recipientUserId: userId, readAt: null, ...inAppVisibleNotificationWhere(),
  };
  const result = await prisma.notification.updateMany({
    where: { ...baseWhere, AND: (await readableNotificationScope(tenantId, userId, baseWhere)).and },
    data: { readAt: new Date() },
  });
  return result.count;
}

/** Snooze is an inbox-only preference. It neither changes read state nor the underlying assignment. */
export async function setNotificationSnooze(
  tenantId: string,
  userId: string,
  notificationId: string,
  duration: "hour" | "day" | "clear",
): Promise<void> {
  const baseWhere: Prisma.NotificationWhereInput = {
    id: notificationId, tenantId, recipientUserId: userId, ...inAppVisibleNotificationWhere(),
  };
  const snoozedUntil = duration === "clear" ? null
    : new Date(Date.now() + (duration === "hour" ? 1 : 24) * 60 * 60 * 1000);
  const result = await prisma.notification.updateMany({
    where: { ...baseWhere, AND: (await readableNotificationScope(tenantId, userId, baseWhere)).and },
    data: { snoozedUntil },
  });
  if (result.count !== 1) throw new NotificationAccessError();
}
