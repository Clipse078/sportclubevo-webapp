import { describe, expect, it, vi, beforeEach } from "vitest";
import { notificationFilterHref, notificationFilterWhere, parseNotificationFilter } from "../inbox-filter";
import { listNotificationsForUser } from "../read-service";

const mocks = vi.hoisted(() => ({
  findMany: vi.fn(), count: vi.fn(), readable: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { notification: {
  findMany: mocks.findMany, count: mocks.count,
} } }));
vi.mock("../assignment-access", () => ({ readableAssignmentWhere: mocks.readable }));

describe("notification inbox filters", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findMany.mockResolvedValue([]);
    mocks.count.mockResolvedValue(41);
    mocks.readable.mockResolvedValue({ type: { notIn: ["TARGET_ASSIGNED", "STRATEGY_ASSIGNED"] } });
  });

  it("parses only supported views and retains the view in pagination links", () => {
    expect(parseNotificationFilter("assigned")).toBe("ASSIGNED");
    expect(parseNotificationFilter("mentions")).toBe("MENTIONS");
    expect(parseNotificationFilter(["mentions"])).toBe("ALL");
    expect(parseNotificationFilter("private")).toBe("ALL");
    expect(notificationFilterHref("MENTIONS", 3)).toBe("/dashboard/notifications?view=mentions&page=3");
    expect(notificationFilterHref("ASSIGNED")).toBe("/dashboard/notifications?view=assigned");
  });

  it("classifies distinct assignment and mention events without classifying deadlines or replies as mentions", () => {
    const assigned = notificationFilterWhere("ASSIGNED").type;
    const mentions = notificationFilterWhere("MENTIONS").type;
    expect(assigned).toEqual({ in: [
      "TASK_ASSIGNED", "SUBTASK_ASSIGNED", "TARGET_ASSIGNED", "STRATEGY_ASSIGNED",
      "REQUIREMENT_ASSIGNED", "PLAYER_RELEASE_ASSIGNED", "MELDUNG_ASSIGNED",
    ] });
    expect(mentions).toEqual({ in: [
      "TASK_MENTION", "INTERNAL_COMMENT_MENTION", "MELDUNG_MENTION", "TENANT_DOCUMENTATION_MENTION",
    ] });
    expect(notificationFilterWhere("UNREAD")).toEqual({ readAt: null });
    expect(notificationFilterWhere("ALL")).toEqual({});
  });

  it.each(["ASSIGNED", "MENTIONS"] as const)("applies %s to both count and page, ANDed with live visibility and recipient delivery", async filter => {
    const result = await listNotificationsForUser({ tenantId: "club-a", userId: "user-a", filter, page: 2 });
    const where = {
      tenantId: "club-a", recipientUserId: "user-a",
      deliveries: { some: { channel: "IN_APP", status: "SENT" } },
      ...notificationFilterWhere(filter),
      AND: [{ type: { notIn: ["TARGET_ASSIGNED", "STRATEGY_ASSIGNED"] } }],
    };
    expect(mocks.readable).toHaveBeenCalledWith("club-a", "user-a", expect.objectContaining(notificationFilterWhere(filter)));
    expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({ where, skip: 20, take: 20 }));
    expect(mocks.count).toHaveBeenCalledWith({ where });
    expect(result).toEqual({ items: [], totalCount: 41, pageCount: 3 });
  });
});
