import { beforeEach, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  stage: false, lookup: vi.fn(), participant: vi.fn(), existing: vi.fn(), transaction: vi.fn(),
  permission: vi.fn(), thread: vi.fn(), create: vi.fn(), snapshots: vi.fn(), message: vi.fn(), update: vi.fn(),
  resolve: vi.fn(), buildSnapshots: vi.fn(), audit: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  communicationCenterConversation: { findFirst: f.lookup },
  communicationCenterConversationParticipant: { findFirst: f.participant },
  communicationCenterMessage: { findFirst: f.existing }, $transaction: f.transaction,
} }));
vi.mock("@/lib/env", () => ({ getRuntimeEnvironment: () => ({ isAcceptance: f.stage }) }));
vi.mock("@/lib/communication/direct/direct-message-service", () => ({
  assertConversationAllowsReplies: async () => ({ channel: "SCE", repliesAllowed: true }),
}));
vi.mock("@/lib/communication/inbox/reply-permission", () => ({ assertCurrentInboxReplyPermission: f.permission }));
vi.mock("@/lib/communication/inbox/inbox-audit", () => ({ recordCommunicationCenterAudit: f.audit }));
vi.mock("@/lib/communication/outbound-email-service", () => ({ plainTextToSafeHtml: () => "<p>Fixture</p>" }));
vi.mock("@/lib/communication/platform/recipient-resolution/resolve-recipients", () => ({ resolveCommunicationRecipientsForDispatch: f.resolve }));
vi.mock("@/lib/communication/sponsor/publish-recipient-snapshot-data", () => ({ buildCampaignPublishSnapshotCreateMany: f.buildSnapshots }));
vi.mock("@/lib/teams/team-document-auth", () => ({ resolvePersonIdForUser: async () => "person-sender" }));

import { replyToSceDirectConversation } from "@/lib/communication/direct/direct-reply-service";
import { inboxReplyOutcome } from "@/lib/communication/inbox/inbox-reply-attempt";

const input = { tenantId: "club", conversationId: "thread", actorUserId: "coach", bodyText: "Fiktive Antwort", idempotencyKey: "request-1" };
const participant = (userId: string, isActive = true) => ({ userId, user: { isActive, tenantMemberships: [{ id: userId }] } });
const coach = participant("coach");
const firstGuardian = participant("guardian-a");
const secondGuardian = participant("guardian-b");
const root = {
  id: "parent", tenantId: "club", senderPersonId: "person-sender", createdByUserId: "coach",
  repliesAllowed: true, updatedAt: new Date("2026-12-26T10:00:00Z"),
};
const tx = {
  communicationCenterConversation: { findFirst: f.thread, update: f.update },
  platformCommunication: { create: f.create }, platformCommunicationRecipientSnapshot: { createMany: f.snapshots },
  communicationCenterMessage: { create: f.message },
};

function eligible(...ids: string[]) {
  f.buildSnapshots.mockResolvedValue({
    deliveryUserIds: ids, externalCount: 0,
    createManyData: ids.map(deliveryUserId => ({ communicationId: root.id, deliveryUserId, tenantId: input.tenantId })),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  f.stage = false;
  f.participant.mockResolvedValue({ id: "membership" });
  f.lookup.mockResolvedValue({ id: input.conversationId, matchedPersonId: "child", mailboxOrganization: "ARCHIVED", platformCommunication: root });
  f.thread.mockResolvedValue({ mailboxOrganization: "ARCHIVED", participants: [coach, firstGuardian, secondGuardian] });
  f.resolve.mockResolvedValue({ core: { metadata: { audienceFingerprint: "fixture", resolvedAt: "2026-12-26" } }, pipeline: { deliveryTargets: [] } });
  f.transaction.mockImplementation(async apply => apply(tx));
  f.create.mockResolvedValue({ id: "reply" });
  f.message.mockResolvedValue({ id: "thread-reply", status: "SENT" });
  eligible("guardian-a", "guardian-b");
});

it("records a reply for exactly the eligible, existing recipients in one transaction", async () => {
  const result = await replyToSceDirectConversation(input);
  expect(result).toEqual({ messageId: "thread-reply", status: "SENT" });
  expect(f.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(f.permission).toHaveBeenCalledWith("club", "coach");
  expect(f.permission).toHaveBeenCalledWith("club", "coach", tx);
  expect(f.thread).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
    tenantId: "club", id: "thread", channel: "SCE", matchedPersonId: "child", repliesAllowed: true,
    platformCommunication: { id: "parent", tenantId: "club", repliesAllowed: true, updatedAt: root.updatedAt },
  }) }));
  expect(f.snapshots).toHaveBeenCalledWith({ data: ["guardian-a", "guardian-b"].map(deliveryUserId => ({
    communicationId: "reply", deliveryUserId, tenantId: "club",
  })), skipDuplicates: true });
  expect(f.update).toHaveBeenCalledWith({ where: { id: "thread", tenantId: "club" }, data: expect.objectContaining({ mailboxOrganization: "INBOX" }) });
});

it.each([
  ["no eligible recipient", []],
  ["one guardian withdrew", ["guardian-a"]],
  ["a different guardian became eligible", ["guardian-a", "guardian-new"]],
  ["one guardian is added", ["guardian-a", "guardian-b", "guardian-new"]],
] as const)("keeps the draft unsent when %s", async (_reason, ids) => {
  eligible(...ids);
  await expect(replyToSceDirectConversation(input)).rejects.toMatchObject({ code: "REPLY_AUDIENCE_CHANGED" });
  expect(inboxReplyOutcome(false, 400, { code: "REPLY_AUDIENCE_CHANGED" }, false)).toBe("audience-changed");
  expect(f.create).not.toHaveBeenCalled();
  expect(f.message).not.toHaveBeenCalled();
  expect(f.update).not.toHaveBeenCalled();
});

it("rejects access lost mid-reply and an inactive account even when the resolver still includes it", async () => {
  f.thread.mockResolvedValueOnce({ mailboxOrganization: "INBOX", participants: [firstGuardian, secondGuardian] });
  await expect(replyToSceDirectConversation(input)).rejects.toMatchObject({ code: "FORBIDDEN" });
  f.thread.mockResolvedValueOnce({ mailboxOrganization: "INBOX", participants: [coach, firstGuardian, participant("guardian-b", false)] });
  await expect(replyToSceDirectConversation(input)).rejects.toMatchObject({ code: "REPLY_AUDIENCE_CHANGED" });
  expect(f.create).not.toHaveBeenCalled();
});

it("keeps the service blocked on STAGE even without the outer inbox route", async () => {
  f.stage = true;
  await expect(replyToSceDirectConversation(input)).rejects.toMatchObject({ code: "OUTBOUND_DISABLED" });
  expect(f.participant).not.toHaveBeenCalled();
  expect(f.transaction).not.toHaveBeenCalled();
});


it("a reply grant revoked after preview prevents transactional publication and snapshots", async () => {
  f.permission.mockResolvedValueOnce(undefined).mockRejectedValueOnce(Object.assign(new Error("Forbidden"),{code:"FORBIDDEN"}));
  await expect(replyToSceDirectConversation(input)).rejects.toMatchObject({code:"FORBIDDEN"});
  expect(f.create).not.toHaveBeenCalled();
  expect(f.message).not.toHaveBeenCalled();
  expect(f.snapshots).not.toHaveBeenCalled();
});
