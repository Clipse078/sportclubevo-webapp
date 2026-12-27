import { beforeEach, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  acceptance: false,
  initial: vi.fn(), last: vi.fn(), existing: vi.fn(), reserve: vi.fn(), persist: vi.fn(),
  refresh: vi.fn(), recoverMailbox: vi.fn(), permission: vi.fn(), transport: vi.fn(), audit: vi.fn(),
  readiness: vi.fn(), signature: vi.fn(), attachments: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: {
  tenant: {findFirst: async () => ({key:"test-club"})},
  communicationCenterConversation: { findFirst: fake.initial, update: fake.refresh },
  communicationCenterMessage: { findFirst: fake.existing, create: fake.reserve, update: fake.persist },
} }));
vi.mock("@/lib/env", () => ({ getRuntimeEnvironment: () => ({ isAcceptance: fake.acceptance }) }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  readFreshRecordSources: fake.permission,
}));
vi.mock("@/lib/communication/direct/direct-message-service", () => ({
  assertConversationAllowsReplies: async () => ({ channel: "EMAIL", repliesAllowed: true }),
}));
vi.mock("@/lib/communication/inbox/inbox-audit", () => ({ recordCommunicationCenterAudit: fake.audit }));
vi.mock("@/lib/communication/inbox/mailbox-organization-service", () => ({
  reactivateCommunicationCenterConversationToInboxOnReply: fake.recoverMailbox,
}));
vi.mock("@/lib/communication/platform-email/email-readiness-service", () => ({ evaluatePlatformEmailReadiness: fake.readiness }));
vi.mock("@/lib/communication/outbound-email-service", () => ({ plainTextToSafeHtml: () => "<p>Fixture</p>" }));
vi.mock("@/lib/communication/email-sender-service", () => ({
  resolveTenantEmailSender: async () => ({ displayName: "Testverein", emailAddress: "club@example.test", formattedFrom: "club@example.test" }),
}));
vi.mock("@/lib/communication/sender-identity/delivery-email-sender-service", () => ({ resolveDeliveryEmailSender: vi.fn() }));
vi.mock("@/lib/communication/personal-signature/personal-signature-service", () => ({
  applyPersonalSignatureToOutbound: fake.signature, personalSignatureFreezeJson: () => undefined,
}));
vi.mock("@/lib/communication/personal-signature/signature-email-delivery", () => ({
  renderEmailBodyHtmlFromFreeze: vi.fn(), loadSignatureCidMailAttachments: vi.fn(),
}));
vi.mock("@/lib/communication/attachment-service", () => ({
  attachSelectionToCommunicationCenterMessage: vi.fn(), loadCommunicationCenterMessageAttachmentsForDelivery: fake.attachments,
}));
vi.mock("@/lib/email/outbound-email-transport", () => ({
  sendOutboundEmail: fake.transport,
  OutboundEmailTransportError: class extends Error {},
}));

import { INBOX_REPLY_PERMISSIONS } from "@/lib/communication/inbox/authorization";
import { inboxReplyOutcome } from "@/lib/communication/inbox/inbox-reply-attempt";
import { getCommunicationCenterReplyAttemptStatus, replyToCommunicationCenterConversation } from "@/lib/communication/inbox/reply-service";

const input = {
  tenantId: "test-club", conversationId: "thread-1", actorUserId: "operator", bodyText: "Fiktive Antwort",
  idempotencyKey: "request-1", expectedInboundMessageId: "inbound-1",
};
const inbound = {
  id: "inbound-1", direction: "INBOUND", fromAddress: "family@example.test", mailboxId: "mailbox-1",
  messageIdHeader: "<parent@example.test>", references: [],
};
const mailbox = { tenantId: input.tenantId, emailAddress: "club@example.test" };
const conversation = {
  id: input.conversationId, channel: "EMAIL", mailboxId: "mailbox-1", mailbox, messages: [inbound],
  mailboxOrganization: "INBOX", subject: "Fiktive Nachricht", threadRootMessageId: null, platformCommunicationId: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  fake.acceptance = false;
  fake.initial.mockImplementation(async args => "include" in args ? conversation : fake.last());
  fake.last.mockResolvedValue({ mailbox, messages: [inbound] });
  fake.signature.mockImplementation(async ({ messageBody }) => ({ bodyText: messageBody, freeze: null }));
  fake.readiness.mockResolvedValue({ ready: true });
  fake.permission.mockResolvedValue({ tenant: [INBOX_REPLY_PERMISSIONS[0]], platform: [], denied:new Set() });
  fake.reserve.mockResolvedValue({ id: "outbound-1" });
  fake.transport.mockResolvedValue({ messageId: "mock-provider-id" });
  fake.attachments.mockResolvedValue([]);
});

it("blocks a new email reply without the reviewed inbound message before inspecting delivery configuration", async () => {
  for (const expectedInboundMessageId of [undefined, "old-inbound"]) {
    await expect(replyToCommunicationCenterConversation({ ...input, expectedInboundMessageId }))
      .rejects.toMatchObject({ code: "REPLY_TARGET_CHANGED" });
  }
  expect(fake.readiness).not.toHaveBeenCalled();
  expect(fake.reserve).not.toHaveBeenCalled();
  expect(fake.transport).not.toHaveBeenCalled();
});

it("stops before any delivery preparation on STAGE while retaining an actor-scoped read-only status", async () => {
  fake.acceptance = true;
  for (const channel of ["EMAIL", "SCE"]) {
    fake.initial.mockResolvedValueOnce({ ...conversation, channel });
    await expect(replyToCommunicationCenterConversation(input)).rejects.toMatchObject({ code: "OUTBOUND_DISABLED" });
  }
  fake.existing.mockResolvedValueOnce({ id: "outbound-1", status: "SENT" });
  expect(await getCommunicationCenterReplyAttemptStatus(input)).toEqual({ messageId: "outbound-1", status: "SENT" });
  expect(fake.existing).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({
    tenantId: input.tenantId, conversationId: input.conversationId, createdByUserId: input.actorUserId,
    conversation: expect.objectContaining({ tenantId: input.tenantId }),
  }) }));
  expect(fake.signature).not.toHaveBeenCalled();
  expect(fake.reserve).not.toHaveBeenCalled();
  expect(fake.transport).not.toHaveBeenCalled();
});

it.each([
  { mailbox, messages: [{ ...inbound, id: "new-inbound", fromAddress: "new@example.test" }] },
  { mailbox, messages: [{ ...inbound, fromAddress: "other@example.test" }] },
  { mailbox: { ...mailbox, emailAddress: "other-inbox@example.test" }, messages: [inbound] },
  null,
])("fails closed if the reviewed inbox target changes during reply preparation (%j)", async last => {
  fake.last.mockResolvedValueOnce(last);
  const result = await replyToCommunicationCenterConversation({ ...input, attachmentIds: ["fixture-attachment"] });
  expect(result).toMatchObject({ status: "FAILED", deliveryError: "REPLY_TARGET_CHANGED" });
  expect(inboxReplyOutcome(true, 200, result, false)).toBe("target-changed");
  expect(fake.transport).not.toHaveBeenCalled();
  expect(fake.audit).toHaveBeenLastCalledWith(expect.objectContaining({
    action: "communication.inbox.reply.failed", metadata: { messageId: "outbound-1", code: "REPLY_TARGET_CHANGED" },
  }));
});

it("rechecks the authenticated author's reply permissions before transport", async () => {
  fake.permission.mockResolvedValueOnce({ tenant: [INBOX_REPLY_PERMISSIONS[0]], denied:new Set() }).mockResolvedValueOnce({ tenant: [INBOX_REPLY_PERMISSIONS[0]], denied:new Set() }).mockResolvedValueOnce({ tenant: [], platform: [], denied:new Set() });
  const result = await replyToCommunicationCenterConversation(input);
  expect(result).toMatchObject({ status: "FAILED", deliveryError: "FORBIDDEN" });
  expect(fake.permission).toHaveBeenCalledWith(expect.anything(), { userId: input.actorUserId, tenantId: input.tenantId, tenantKey: "test-club" });
  expect(fake.transport).not.toHaveBeenCalled();
});

it("passes only the one reviewed address to a mocked transport inside the same tenant and mailbox scope", async () => {
  expect(await replyToCommunicationCenterConversation(input)).toMatchObject({ status: "SENT" });
  expect(fake.initial).toHaveBeenLastCalledWith(expect.objectContaining({ where: expect.objectContaining({
    id: input.conversationId, tenantId: input.tenantId, mailboxId: inbound.mailboxId, channel: "EMAIL", repliesAllowed: true,
    mailboxOrganization: { not: "TRASHED" }, mailbox: { tenantId: input.tenantId, status: "ACTIVE" },
  }) }));
  expect(fake.transport).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    to: inbound.fromAddress, from: mailbox.emailAddress, requireExactFrom: true,
  }));
});


it("rejects direct service reads and dispatch before record access after an explicit reply denial", async () => {
  fake.permission.mockResolvedValue({ tenant: ["communication.inbox.manage","users.manage_memberships"],
    platform: [], denied: new Set([INBOX_REPLY_PERMISSIONS[0]]) });
  await expect(replyToCommunicationCenterConversation(input)).rejects.toMatchObject({code:"FORBIDDEN"});
  await expect(getCommunicationCenterReplyAttemptStatus(input)).rejects.toMatchObject({code:"FORBIDDEN"});
  expect(fake.initial).not.toHaveBeenCalled();
  expect(fake.existing).not.toHaveBeenCalled();
  expect(fake.reserve).not.toHaveBeenCalled();
  expect(fake.transport).not.toHaveBeenCalled();
});
