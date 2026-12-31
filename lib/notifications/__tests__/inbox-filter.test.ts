import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { notificationFilterHref, notificationFilterWhere, parseNotificationFilter, parseNotificationPage } from "../inbox-filter";
import { listNotificationsForUser, setNotificationSnooze, getNotificationHeaderSummary, NotificationAccessError } from "../read-service";

const mocks = vi.hoisted(() => ({
  findFirst: vi.fn(), findMany: vi.fn(), count: vi.fn(), readable: vi.fn(), updateMany: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { notification: {
  findFirst: mocks.findFirst, findMany: mocks.findMany, count: mocks.count, updateMany: mocks.updateMany,
} } }));
vi.mock("../task-notice-access", () => ({ readableTaskNoticeWhere: async () => ({ entityType: null }) }));
vi.mock("../assignment-access", () => ({ readableAssignmentWhere: mocks.readable }));

describe("notification inbox filters", () => {
  const now = new Date("2026-12-30T11:00:00Z");
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    vi.clearAllMocks();
    mocks.findFirst.mockResolvedValue(null);
    mocks.findMany.mockResolvedValue([]);
    mocks.count.mockResolvedValue(41);
    mocks.readable.mockResolvedValue({ type: { notIn: ["TARGET_ASSIGNED", "STRATEGY_ASSIGNED"] } });
  });

  afterEach(() => vi.useRealTimers());

  it("parses only supported views and retains the view in pagination links", () => {
    expect(parseNotificationFilter("assigned")).toBe("ASSIGNED");
    expect(parseNotificationFilter("mentions")).toBe("MENTIONS");
    expect(parseNotificationFilter(["mentions"])).toBe("ALL");
    expect(parseNotificationFilter("private")).toBe("ALL");
    expect(notificationFilterHref("MENTIONS", 3)).toBe("/dashboard/notifications?view=mentions&page=3");
    expect(notificationFilterHref("ASSIGNED")).toBe("/dashboard/notifications?view=assigned");
    expect(notificationFilterHref("UNREAD", 1)).toBe("/dashboard/notifications?view=unread&page=1");
    expect(parseNotificationPage("2")).toBe(2);
    expect(parseNotificationPage("999999999999999999999")).toBe(1);
    expect(parseNotificationPage("-1")).toBe(1);
  });

  it("classifies distinct assignment and mention events without classifying deadlines or replies as mentions", () => {
    const assigned = notificationFilterWhere("ASSIGNED", now).type;
    const mentions = notificationFilterWhere("MENTIONS", now).type;
    expect(assigned).toEqual({ in: [
      "TASK_ASSIGNED", "SUBTASK_ASSIGNED", "TARGET_ASSIGNED", "STRATEGY_ASSIGNED",
      "REQUIREMENT_ASSIGNED", "PLAYER_RELEASE_ASSIGNED", "MELDUNG_ASSIGNED",
    ] });
    expect(mentions).toEqual({ in: [
      "TASK_MENTION", "INTERNAL_COMMENT_MENTION", "MELDUNG_MENTION", "TENANT_DOCUMENTATION_MENTION",
    ] });
    expect(notificationFilterWhere("UNREAD", now)).toMatchObject({ readAt: null });
    expect(notificationFilterWhere("ALL", now)).toEqual({ OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: now } }] });
    expect(notificationFilterWhere("LATER", now)).toEqual({ snoozedUntil: { gt: now } });
  });

  it.each(["ASSIGNED", "MENTIONS"] as const)("applies %s to both count and page, ANDed with live visibility and recipient delivery", async filter => {
    mocks.count.mockResolvedValueOnce({ _all: 41, readAt: 11 });
    const result = await listNotificationsForUser({ tenantId: "club-a", userId: "user-a", filter, page: 2 });
    const where = {
      tenantId: "club-a", recipientUserId: "user-a",
      deliveries: { some: { channel: "IN_APP", status: "SENT" } },
      ...notificationFilterWhere(filter, now),
      AND: [{ type: { notIn: ["TARGET_ASSIGNED", "STRATEGY_ASSIGNED"] } }, { entityType: null }, { AND: [{ type: { notIn: ["REQUIREMENT_ASSIGNED", "REQUIREMENT_REMINDER", "REQUIREMENT_OVERDUE", "REQUIREMENT_CHANGED", "REQUIREMENT_CANCELLED"] } }, { OR: [{ entityType: null }, { entityType: { not: "REQUIREMENT" } }] }] }],
    };
    expect(mocks.readable).toHaveBeenCalledWith("club-a", "user-a", expect.objectContaining(notificationFilterWhere(filter, now)));
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where, skip: 20, take: 20 }));
    expect(mocks.count).toHaveBeenCalledWith({ where, select: { _all: true, readAt: true } });
    expect(result).toEqual({ items: [], totalCount: 41, unreadCount: 30, pageCount: 3 });
  });
  it("excludes future snoozes from the badge and uses the exact recipient, delivery and live scope on writes", async () => {
    mocks.updateMany.mockResolvedValue({ count: 1 });
    await getNotificationHeaderSummary("club-a", "user-a", "badge");
    expect(mocks.count.mock.calls[0][0].where.OR).toEqual([{ snoozedUntil: null }, { snoozedUntil: { lte: now } }]);
    await setNotificationSnooze("club-a", "user-a", "notice", "hour");
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "notice", tenantId: "club-a", recipientUserId: "user-a", deliveries: { some: { channel: "IN_APP", status: "SENT" } }, AND: [{ type: { notIn: ["TARGET_ASSIGNED", "STRATEGY_ASSIGNED"] } }, { entityType: null }, { AND: [{ type: { notIn: ["REQUIREMENT_ASSIGNED", "REQUIREMENT_REMINDER", "REQUIREMENT_OVERDUE", "REQUIREMENT_CHANGED", "REQUIREMENT_CANCELLED"] } }, { OR: [{ entityType: null }, { entityType: { not: "REQUIREMENT" } }] }] }] },
      data: { snoozedUntil: new Date("2026-12-30T12:00:00Z") },
    });
    await setNotificationSnooze("club-a", "user-a", "notice", "clear");
    expect(mocks.updateMany.mock.lastCall?.[0].data).toEqual({ snoozedUntil: null });
    mocks.updateMany.mockResolvedValue({ count: 0 });
    await expect(setNotificationSnooze("club-a", "user-a", "foreign", "day")).rejects.toBeInstanceOf(NotificationAccessError);
  });
});
