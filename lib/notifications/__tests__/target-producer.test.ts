import { beforeEach, expect, it, vi } from "vitest";
import { notifyTargetOwner } from "../target-producer";
import { getNotificationHeaderSummary } from "../read-service";

const db = vi.hoisted(() => ({
  count: vi.fn(), actor: vi.fn(), guard: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { notification: { count: db.count } } }));
vi.mock("@/lib/visibility/get-actor-context", () => ({ getActorContext: db.actor }));
vi.mock("@/lib/visibility/visibility-guards", () => ({ requireTargetAccess: db.guard }));

const event = { tenantId: "club", targetId: "goal", actorUserId: "sender",
  previousPersonId: null, personId: "person", eventId: "v1" };
const create = vi.fn(), deliver = vi.fn(), preferences = vi.fn();
const tx = {
  target: { findFirst: async () => ({ responsiblePerson: { userId: "receiver" } }) },
  userNotificationPreference: { findMany: preferences },
  notification: { create }, notificationDelivery: { createMany: deliver },
} as unknown as Parameters<typeof notifyTargetOwner>[0];

beforeEach(() => {
  vi.resetAllMocks();
  db.actor.mockResolvedValue({ tenantId: "club", userId: "receiver" });
  db.guard.mockResolvedValue({ ok: true });
  preferences.mockResolvedValue([]);
  create.mockResolvedValue({ id: "new" });
});

it("adds one unread in-app delivery with no outbound channels", async () => {
  let unread = 2;
  db.count.mockImplementation(({ where }) => {
    expect(where).toMatchObject({ recipientUserId: "receiver", tenantId: "club", readAt: null,
      deliveries: { some: { channel: "IN_APP", status: "SENT" } } });
    return unread;
  });
  deliver.mockImplementation(({ data }) => {
    expect(data.map((row: {channel:string;status:string}) => [row.channel,row.status])).toEqual([
      ["IN_APP","SENT"], ["EMAIL","SKIPPED"], ["PUSH","SKIPPED"],
    ]);
    unread++;
  });
  const badge = () => getNotificationHeaderSummary("club", "receiver", "badge");
  expect((await badge()).unreadCount).toBe(2);
  await notifyTargetOwner(tx, event);
  expect(db.guard).toHaveBeenCalledWith({ actor: { tenantId: "club", userId: "receiver" },
    id: "goal", access: "read" });
  expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({
    tenantId: "club", recipientUserId: "receiver", type: "TARGET_ASSIGNED",
    href: "/vereinsleitung/targets/goal",
  }) });
  expect((await badge()).unreadCount).toBe(3);
});

it("respects an in-app opt out even with outbound preferences", async () => {
  preferences.mockResolvedValue([{ userId: "receiver", inAppEnabled: false, emailEnabled: true, pushEnabled: true }]);
  await notifyTargetOwner(tx, event);
  expect(create).not.toHaveBeenCalled();
});

it("does not notify on denied access", async () => {
  db.guard.mockResolvedValue({ ok: false });
  await notifyTargetOwner(tx, event);
  expect(create).not.toHaveBeenCalled();
});

it("rejects a mismatched visibility actor", async () => {
  db.actor.mockResolvedValue({ tenantId: "other", userId: "receiver" });
  await notifyTargetOwner(tx, event);
  expect(db.guard).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
});

it("propagates a delivery failure to the assignment transaction", async () => {
  deliver.mockRejectedValue(new Error("delivery failed"));
  await expect(notifyTargetOwner(tx, event)).rejects.toThrow("delivery failed");
});
