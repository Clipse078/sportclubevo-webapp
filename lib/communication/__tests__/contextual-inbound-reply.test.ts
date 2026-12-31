import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  transaction: vi.fn(), legacy: vi.fn(), resolve: vi.fn(), find: vi.fn(), create: vi.fn(), audit: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction:mocks.transaction, communicationMessage: { findFirst: mocks.find, create: mocks.create } } }));
vi.mock("@/lib/communication/thread-service", () => ({ getCommunicationThreadByInboundToken: mocks.legacy }));
vi.mock("@/lib/communication/audit-integration", () => ({ recordCommunicationAuditEvent: vi.fn() }));
vi.mock("@/lib/audit/audit-record",()=>({writeAuditRecord:mocks.audit}));
vi.mock("@/lib/communication/recipient-reply-capability", async (original) => ({
  ...await original<typeof import("@/lib/communication/recipient-reply-capability")>(),
  resolveRecipientReplyThread: mocks.resolve,
}));
import { recordInboundIdentity } from "@/lib/communication/record-inbound-identity";
import { persistInboundEmailReply } from "@/lib/communication/inbound-email-service";
import type { NormalizedInboundEmail } from "@/lib/communication/inbound-email-types";

const address = "reply+sce2-" + "a".repeat(48) + "@reply.example.com";
const thread = { id: "t1", tenantId: "club-a", targetType: "SPONSOR_ORGANISATION", targetId: "s1" };
const email: NormalizedInboundEmail = { recordReplyEvidence: "RESEND_DMARC_BOUND", provider: "resend", providerMessageId: "provider-m1", providerEventId: "event1", fromAddress: "partner@example.com", toAddresses: [address], ccAddresses: [], bccAddresses: [], subject: "Antwort", bodyText: "Danke", bodyHtml: null, messageIdHeader: "<reply@example.com>", inReplyTo: null, references: null, receivedAt: new Date(), attachments: null };

const tx={communicationMessage:{findFirst:mocks.find,create:mocks.create}};
const messageId=recordInboundIdentity({tenantId:"club-a",threadId:"t1"},address,email.fromAddress!,email.providerMessageId);
const existing={id:messageId,tenantId:"club-a",threadId:"t1",direction:"INBOUND",channel:"EMAIL",status:"RECEIVED",fromAddress:email.fromAddress};
describe("Managed record reply inbound persistence", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("EMAIL_INBOUND_DOMAIN", "reply.example.com");
    mocks.transaction.mockImplementation(async callback=>callback(tx));
    mocks.resolve.mockResolvedValue(thread);
    mocks.legacy.mockResolvedValue(thread);
    mocks.find.mockResolvedValue(null);
    mocks.create.mockResolvedValue({ id: "msg1" });
  });
  it("persists an authorized capability reply in the existing record thread", async () => {
    expect(await persistInboundEmailReply(email)).toEqual({ ok: true, kind: "PERSISTED", messageId, threadId: "t1", tenantId: "club-a" });
    expect(mocks.resolve).toHaveBeenCalledWith({ address, fromAddress: email.fromAddress, provider: "resend" },tx);
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tenantId: "club-a", threadId: "t1", direction: "INBOUND", bodyText: "Danke", toAddresses: [] }) }));
    expect(mocks.transaction.mock.calls[0][1]).toEqual({isolationLevel:"Serializable"});
    expect(mocks.audit).toHaveBeenCalledWith(tx,expect.objectContaining({tenantId:"club-a",moduleKey:"sponsoring",
      entityType:"SponsorOrganisation",entityId:"s1",action:"EMAIL_RECEIVED",afterJson:{threadId:"t1",communicationEntityId:messageId,status:"RECEIVED"}}));
    expect(JSON.stringify(mocks.audit.mock.calls[0][1])).not.toMatch(/partner@|reply\+|Danke|provider-m1/);
    expect(mocks.legacy).not.toHaveBeenCalled();
  });
  it("refuses unverified provider normalization before any capability lookup", async () => {
    expect(await persistInboundEmailReply({ ...email, recordReplyEvidence: undefined })).toEqual({ ok: true, kind: "UNKNOWN_TOKEN" });
    expect(mocks.resolve).not.toHaveBeenCalled();
    expect(mocks.find).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each(["ccAddresses","bccAddresses"] as const)("never persists copied replies with %s",async field=>{
    expect(await persistInboundEmailReply({...email,[field]:["third@example.com"]})).toEqual({ok:true,kind:"UNKNOWN_TOKEN"});
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.legacy).not.toHaveBeenCalled();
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
    mocks.find.mockResolvedValueOnce({ id: "other", tenantId: "club-b", threadId: "t2" }).mockResolvedValueOnce(existing);
    expect((await persistInboundEmailReply(email)).kind).toBe("IDEMPOTENCY_CONFLICT");
    expect((await persistInboundEmailReply(email)).kind).toBe("DUPLICATE");
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it.each(["other-recipient","other-capability","other-provider-id","outbound","wrong-status","wrong-channel"])(
    "does not return an unrelated same-thread message for %s",async kind=>{
      const row={...existing};
      const candidate={...email};
      if(kind==="other-recipient")candidate.fromAddress="other@example.com";
      if(kind==="other-capability")candidate.toAddresses=[address.replace("aaaa","bbbb")];
      if(kind==="other-provider-id")candidate.providerMessageId="provider-m2";
      if(kind==="outbound")row.direction="OUTBOUND";
      if(kind==="wrong-status")row.status="DRAFT";
      if(kind==="wrong-channel")row.channel="SCE";
      mocks.find.mockResolvedValue(row);
      expect(await persistInboundEmailReply(candidate)).toEqual({ok:true,kind:"IDEMPOTENCY_CONFLICT"});
      expect(mocks.create).not.toHaveBeenCalled();
      expect(mocks.audit).not.toHaveBeenCalled();
    });
  it("refuses missing event evidence and ambiguous routes",async()=>{
    for(const candidate of [{...email,providerEventId:null},{...email,toAddresses:[address,"third@example.com"]},
      {...email,provider:"other"},{...email,fromAddress:null}]){
      expect(await persistInboundEmailReply(candidate)).toEqual({ok:true,kind:"UNKNOWN_TOKEN"});
    }
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("propagates an audit error so the transaction can roll back the reply",async()=>{
    mocks.audit.mockRejectedValueOnce(new Error("audit offline"));
    await expect(persistInboundEmailReply(email)).rejects.toThrow("audit offline");
    expect(mocks.transaction).toHaveBeenCalledOnce();
  });
  it("on insert race repeats scoped resolution and returns the winner without a second write",async()=>{
    mocks.create.mockRejectedValueOnce({code:"P2002"});
    mocks.find.mockResolvedValueOnce(null).mockResolvedValueOnce(existing);
    expect(await persistInboundEmailReply(email)).toMatchObject({kind:"DUPLICATE",messageId});
    expect(mocks.resolve).toHaveBeenCalledTimes(2);
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("refuses to insert on an unmatched unique conflict",async()=>{
    mocks.create.mockRejectedValueOnce({code:"P2002"});
    expect(await persistInboundEmailReply(email)).toEqual({ok:true,kind:"IDEMPOTENCY_CONFLICT"});
    expect(mocks.create).toHaveBeenCalledOnce();
  });
});
