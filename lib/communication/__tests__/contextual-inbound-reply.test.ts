import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  legacy: vi.fn(), resolve: vi.fn(), find: vi.fn(), create: vi.fn(), audit: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { communicationMessage: { findFirst: mocks.find, create: mocks.create } } }));
vi.mock("@/lib/communication/thread-service", () => ({ getCommunicationThreadByInboundToken: mocks.legacy }));
vi.mock("@/lib/communication/audit-integration", () => ({ recordCommunicationAuditEvent: mocks.audit }));
vi.mock("@/lib/communication/recipient-reply-capability", async (original) => ({
  ...await original<typeof import("@/lib/communication/recipient-reply-capability")>(),
  resolveRecipientReplyThread: mocks.resolve,
}));
import { persistInboundEmailReply } from "@/lib/communication/inbound-email-service";
import type { NormalizedInboundEmail } from "@/lib/communication/inbound-email-types";

const address = "reply+sce2-" + "a".repeat(48) + "@reply.example.com";
const thread = { id: "t1", tenantId: "club-a", targetType: "SPONSOR_ORGANISATION", targetId: "s1" };
const email: NormalizedInboundEmail = { recordReplyEvidence: "RESEND_DMARC_BOUND", provider: "resend", providerMessageId: "provider-m1", providerEventId: "event1", fromAddress: "partner@example.com", toAddresses: [address], ccAddresses: [], bccAddresses: [], subject: "Antwort", bodyText: "Danke", bodyHtml: null, messageIdHeader: "<reply@example.com>", inReplyTo: null, references: null, receivedAt: new Date(), attachments: null };

describe("Managed record reply inbound persistence", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("EMAIL_INBOUND_DOMAIN", "reply.example.com");
    mocks.resolve.mockResolvedValue(thread);
    mocks.legacy.mockResolvedValue(thread);
    mocks.find.mockResolvedValue(null);
    mocks.create.mockResolvedValue({ id: "msg1" });
  });
  it("persists an authorized capability reply in the existing record thread", async () => {
    expect(await persistInboundEmailReply(email)).toEqual({ ok: true, kind: "PERSISTED", messageId: "msg1", threadId: "t1", tenantId: "club-a" });
    expect(mocks.resolve).toHaveBeenCalledWith({ address, fromAddress: email.fromAddress, provider: "resend" });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tenantId: "club-a", threadId: "t1", direction: "INBOUND", bodyText: "Danke", toAddresses: [] }) }));
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "club-a", targetType: "SPONSOR_ORGANISATION", targetId: "s1", kind: "EMAIL_RECEIVED" }));
    expect(mocks.legacy).not.toHaveBeenCalled();
  });
  it("refuses unverified provider normalization before any capability lookup", async () => {
    expect(await persistInboundEmailReply({ ...email, recordReplyEvidence: undefined })).toEqual({ ok: true, kind: "UNKNOWN_TOKEN" });
    expect(mocks.resolve).not.toHaveBeenCalled();
    expect(mocks.find).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("refuses legacy sponsor tokens including private comment anchors", async () => {
    expect(await persistInboundEmailReply({ ...email, toAddresses: ["reply+legacy@reply.example.com"] })).toEqual({ ok: true, kind: "UNKNOWN_TOKEN" });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("never falls back after a recipient match failure or wrong domain", async () => {
    mocks.resolve.mockResolvedValue(null);
    expect(await persistInboundEmailReply(email)).toEqual({ ok: true, kind: "UNKNOWN_TOKEN" });
    expect(await persistInboundEmailReply({ ...email, toAddresses: [address.replace("reply.example.com", "wrong.example.com")] })).toEqual({ ok: true, kind: "UNKNOWN_TOKEN" });
    expect(mocks.legacy).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("retains idempotency and refuses cross-thread provider collisions", async () => {
    mocks.find.mockResolvedValueOnce({ id: "other", tenantId: "club-b", threadId: "t2" }).mockResolvedValueOnce({ id: "same", tenantId: "club-a", threadId: "t1" });
    expect((await persistInboundEmailReply(email)).kind).toBe("IDEMPOTENCY_CONFLICT");
    expect((await persistInboundEmailReply(email)).kind).toBe("DUPLICATE");
    expect(mocks.create).not.toHaveBeenCalled();
  });
});
