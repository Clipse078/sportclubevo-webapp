import { beforeEach, expect, it, vi } from "vitest";
import { notifyTargetOwner, prepareAssignmentRecipient } from "../target-producer";
import { getNotificationHeaderSummary } from "../read-service";
import type { AssignmentRecipient } from "../assignment-access";

const db = vi.hoisted(() => ({
  count: vi.fn(), candidate: vi.fn(), person: vi.fn(), actor: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { notification: { count: db.count, findFirst: db.candidate }, person: { findFirst: db.person } } }));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ resolveLiveTenantActor: db.actor }));

const event = { tenantId: "club", targetId: "goal", actorUserId: "sender",
  previousPersonId: null, personId: "person", eventId: "v1" };
const recipient: AssignmentRecipient = {
  tenantId: "club", personId: "person", userId: "receiver",
  actor: { tenantId: "club", userId: "receiver", permissionKeys: ["targets.view"],
    roleKeys: [], orgUnitIds: [], targetGroupIds: [] },
};
const create = vi.fn(), deliver = vi.fn(), preferences = vi.fn(), target = vi.fn();
const tx = {
  target: { findFirst: target },
  userNotificationPreference: { findMany: preferences },
  notification: { create }, notificationDelivery: { createMany: deliver },
} as unknown as Parameters<typeof notifyTargetOwner>[0];

beforeEach(() => {
  vi.resetAllMocks();
  db.actor.mockResolvedValue(recipient.actor);
  db.person.mockResolvedValue({ userId: "receiver" });
  db.candidate.mockResolvedValue({ id: "existing" });
  target.mockResolvedValue({ responsiblePerson: { userId: "receiver" } });
  preferences.mockResolvedValue([]);
  create.mockResolvedValue({ id: "new" });
});

it("preflights live authority outside the transaction then writes one unread in-app delivery", async () => {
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
  const prepared = await prepareAssignmentRecipient("club", "person", "sender");
  expect(prepared).toEqual(recipient);
  expect(db.actor).toHaveBeenCalledWith("club", "receiver");
  db.actor.mockClear();
  await notifyTargetOwner(tx, event, prepared);
  expect(db.actor).not.toHaveBeenCalled();
  expect(target).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
    tenantId: "club", id: "goal", AND: [expect.objectContaining({ OR: expect.any(Array) })],
  }) }));
  expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({
    tenantId: "club", recipientUserId: "receiver", type: "TARGET_ASSIGNED",
    href: "/vereinsleitung/targets/goal", assignmentTargetId: "goal", entityType: "TARGET", entityId: "goal",
  }) });
  expect((await badge()).unreadCount).toBe(3);
});

it("respects in-app opt-out even with outbound preferences", async () => {
  preferences.mockResolvedValue([{ userId: "receiver", inAppEnabled: false, emailEnabled: true, pushEnabled: true }]);
  await notifyTargetOwner(tx, event, recipient);
  expect(create).not.toHaveBeenCalled();
});

it("does not notify on denied live or changed record access", async () => {
  db.actor.mockResolvedValue(null);
  await notifyTargetOwner(tx, event, await prepareAssignmentRecipient("club", "person", "sender"));
  expect(create).not.toHaveBeenCalled();
  target.mockResolvedValue(null);
  await notifyTargetOwner(tx, event, recipient);
  expect(create).not.toHaveBeenCalled();
});

it("rejects a mismatched actor and a changed person-account link", async () => {
  db.actor.mockResolvedValue({ ...recipient.actor, tenantId: "other" });
  expect(await prepareAssignmentRecipient("club", "person", "sender")).toBeNull();
  await notifyTargetOwner(tx, event, { ...recipient, personId: "other" });
  expect(target).not.toHaveBeenCalled();
  target.mockResolvedValue({ responsiblePerson: { userId: "other" } });
  await notifyTargetOwner(tx, event, recipient);
  expect(create).not.toHaveBeenCalled();
});

it("propagates delivery failure to the assignment transaction", async () => {
  deliver.mockRejectedValue(new Error("delivery failed"));
  await expect(notifyTargetOwner(tx, event, recipient)).rejects.toThrow("delivery failed");
});
