import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newRecipientReplyAddress, parseRecipientReplyAddress, resolveRecipientReplyThread } from "@/lib/communication/recipient-reply-capability";
const db = vi.hoisted(() => ({ messages: vi.fn(), sponsor: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { communicationMessage: { findMany: db.messages }, sponsorOrganisation: { findFirst: db.sponsor } } }));

const domain = "reply.example.com";
const address = `reply+sce2-${"a".repeat(48)}@${domain}`;
const thread = { id: "t1", tenantId: "club-a", targetType: "SPONSOR_ORGANISATION", targetId: "s1", inboundReplyToken: "legacy", createdAt: new Date(), updatedAt: new Date(), createdByUserId: null };
const outbound = {id:"record-delivery-"+"b".repeat(64)+"-00",
  status:"SENT",channel:"EMAIL",direction:"OUTBOUND",provider:"resend",sentAt:new Date(),providerMessageId:"sent_a", tenantId: "club-a", threadId: "t1", toAddresses: ["partner@example.com"], thread };
const input = { address, fromAddress: "Partner <PARTNER@example.com>", provider: "resend" };

describe("Recipient-specific managed reply capability", () => {
  afterEach(()=>vi.unstubAllEnvs());
  beforeEach(() => { vi.stubEnv("EMAIL_INBOUND_DOMAIN",domain); vi.resetAllMocks(); db.messages.mockResolvedValue([outbound]); db.sponsor.mockResolvedValue({ id: "s1" }); });

  it("generates distinct opaque addresses and accepts exactly the configured inbound domain", () => {
    const first = newRecipientReplyAddress(domain)!;
    const second = newRecipientReplyAddress(domain)!;
    expect(first).not.toBe(second);
    expect(first.split("@")[0].length).toBeLessThanOrEqual(64);
    expect(parseRecipientReplyAddress([first], domain)).toEqual({ kind: "CAPABILITY", address: first });
    expect(parseRecipientReplyAddress([first], "wrong.example.com")).toEqual({ kind: "INVALID" });
    expect(newRecipientReplyAddress("")).toBeNull();
  });

  it("rejects malformed, mixed and duplicate capabilities without legacy fallback", () => {
    for (const to of [[address, address], [address, "reply+legacy@example.com"], ["reply+sce2-bad@reply.example.com"], [address.replace(domain,"wrong.example.com")]]) {
      expect(parseRecipientReplyAddress(to, domain)).toEqual({ kind: "INVALID" });
    }
    expect(parseRecipientReplyAddress(["reply+legacy@example.com"], domain)).toEqual({ kind: "LEGACY" });
  });

  it("matches necessarily a recorded single-recipient delivery and tenant target", async () => {
    expect(await resolveRecipientReplyThread(input)).toEqual(thread);
    expect(db.messages).toHaveBeenCalledWith(expect.objectContaining({
      where: { replyToAddress: address },
      take: 2,
    }));
    expect(db.sponsor).toHaveBeenCalledWith({ where: { id: "s1", tenantId: "club-a", tenant:{status:"ACTIVE"} }, select: { id: true } });
  });

  it.each([
    { rows: [] },
    { rows: [outbound,{...outbound,status:"DRAFT",tenantId:"other"}] },
    ...[{status:"DRAFT"},{status:"QUEUED"},{channel:"SCE"},{direction:"INBOUND"},
      {provider:"imap"},{providerMessageId:""},{providerMessageId:"not a provider id"},
      {sentAt:null},{id:"legacy"}].map(change=>({rows:[{...outbound,...change}]})),
    { rows: [outbound, outbound] },
    { rows: [{ ...outbound, tenantId: "foreign" }] },
    { rows: [{ ...outbound, threadId: "different" }] },
    { rows: [{ ...outbound, toAddresses: ["another@example.com"] }] },
    { rows: [{ ...outbound, toAddresses: ["partner@example.com", "another@example.com"] }] },
  ])("rejects missing, ambiguous or mismatched immutable delivery (%j)", async ({ rows }) => {
    db.messages.mockResolvedValue(rows);
    expect(await resolveRecipientReplyThread(input)).toBeNull();
    expect(db.sponsor).not.toHaveBeenCalled();
  });

  it("checks the configured route before lookup and never projects the legacy token",async()=>{
    for(const route of [address.toUpperCase(),address+"x","reply+old@"+domain,"Person <"+address+">"]){
      expect(await resolveRecipientReplyThread({...input,address:route})).toBeNull();
    }
    expect(db.messages).not.toHaveBeenCalled();
    db.messages.mockResolvedValue([{...outbound,status:"DELIVERED"}]);
    expect(await resolveRecipientReplyThread(input)).toEqual(thread);
    expect(Object.keys(db.messages.mock.calls[0][0].select.thread.select).sort()).toEqual(["id","targetId","targetType","tenantId"]);
  });

  it("rejects spoofed sender, wrong provider and deleted sponsor", async () => {
    expect(await resolveRecipientReplyThread({ ...input, fromAddress: "other@example.com" })).toBeNull();
    expect(await resolveRecipientReplyThread({ ...input, provider: "imap" })).toBeNull();
    db.sponsor.mockResolvedValue(null);
    expect(await resolveRecipientReplyThread(input)).toBeNull();
  });
});
