import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseResendMessageIdentity, retrieveResendMessageIdentity } from "@/lib/email/resend-message-identity";
import { reconcileAcceptedOutboundMessageIdentity } from "@/lib/communication/inbox/outbound-message-identity-service";

const mocks=vi.hoisted(()=>({ findFirst:vi.fn(), updateMany:vi.fn(), get:vi.fn(), send:vi.fn(), configured:vi.fn() }));
vi.mock("@/lib/db/prisma",()=>({prisma:{communicationCenterMessage:{findFirst:mocks.findFirst,updateMany:mocks.updateMany}}}));
vi.mock("resend",()=>({Resend: class { emails={get:mocks.get,send:mocks.send} }}));
vi.mock("@/lib/server/external-side-effect-policy",()=>({isExternalSideEffectConfigured:mocks.configured}));
const provider={id:"resend-id",message_id:"<actual@example.net>",from:"Club <club@example.com>",to:["partner@example.com"]};
const identity={providerMessageId:"resend-id",internetMessageId:"<actual@example.net>",fromAddress:"club@example.com",toAddress:"partner@example.com"};
const row={id:"m-1",providerMessageId:"resend-id",messageIdHeader:"<comm-center.12345.abc@sportclubevo.local>",mailboxId:"mailbox-a",fromAddress:"club@example.com",toAddresses:["partner@example.com"],ccAddresses:null,mailbox:{emailAddress:"club@example.com"},conversation:{mailboxId:"mailbox-a"}};
const input={tenantId:"club-a",messageId:"m-1"};

describe("accepted outbound internet Message-ID reconciliation",()=>{
  beforeEach(()=>{
    vi.resetAllMocks(); mocks.findFirst.mockResolvedValueOnce(row).mockResolvedValueOnce(null);
    mocks.updateMany.mockResolvedValue({count:1}); mocks.get.mockResolvedValue({data:provider,error:null});
    mocks.configured.mockReturnValue(true);
    vi.stubEnv("RESEND_API_KEY", "mock-identity-key");
  });
  afterEach(()=>vi.unstubAllEnvs());
  it("parses the provider ID, true message_id and single immutable envelope only",()=>{
    expect(parseResendMessageIdentity(provider,"resend-id")).toEqual(identity);
    for(const wrong of [{...provider,id:"other"},{...provider,message_id:null},{...provider,message_id:"<a@b>\r\nBcc: x@y"},{...provider,to:["a@example.com","b@example.com"]},{...provider,message_id:row.messageIdHeader},{...provider,cc:["copy@example.com"]},{...provider,bcc:["hidden@example.com"]},{...provider,cc:"invalid"}]) expect(parseResendMessageIdentity(wrong,"resend-id")).toBeNull();
  });
  it("retrieves provider identity via GET without calling send",async()=>{
    expect(await retrieveResendMessageIdentity("resend-id")).toEqual(identity);
    expect(mocks.get).toHaveBeenCalledWith("resend-id");
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("keeps an accepted message sent if provider metadata is unavailable",async()=>{
    mocks.get.mockRejectedValueOnce(new Error("temporary metadata timeout"));
    expect(await reconcileAcceptedOutboundMessageIdentity(input)).toBe("NOT_AVAILABLE");
    expect(mocks.updateMany).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
  });
  it("reconciles only exact tenant, sent row, mailbox, provider id and old local placeholder",async()=>{
    expect(await reconcileAcceptedOutboundMessageIdentity(input)).toBe("RECONCILED");
    expect(mocks.findFirst).toHaveBeenNthCalledWith(1,expect.objectContaining({where:expect.objectContaining({tenantId:"club-a",id:"m-1",direction:"OUTBOUND",status:"SENT",mailbox:{is:{tenantId:"club-a"}},conversation:{is:{tenantId:"club-a",channel:"EMAIL"}}})}));
    expect(mocks.updateMany).toHaveBeenCalledWith({where:{tenantId:"club-a",id:"m-1",mailboxId:"mailbox-a",status:"SENT",direction:"OUTBOUND",providerMessageId:"resend-id",messageIdHeader:row.messageIdHeader},data:{messageIdHeader:identity.internetMessageId}});
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it.each([{...identity,toAddress:"other@example.com"},{...identity,fromAddress:"other@example.com"},{...identity,providerMessageId:"other"}])("rejects mismatched provider envelope",async wrong=>{
    expect(await reconcileAcceptedOutboundMessageIdentity(input,async()=>wrong)).toBe("MISMATCH");
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
  it.each([{...row,ccAddresses:["copy@example.com"]},{...row,fromAddress:"other@example.com"}])("does not fetch an unsafe stored envelope",async wrong=>{
    mocks.findFirst.mockReset().mockResolvedValueOnce(wrong);
    expect(await reconcileAcceptedOutboundMessageIdentity(input)).toBe("MISMATCH");
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it("rejects different conversation and message mailboxes before provider lookup",async()=>{
    mocks.findFirst.mockReset().mockResolvedValueOnce({...row,conversation:{mailboxId:"mailbox-b"}});
    expect(await reconcileAcceptedOutboundMessageIdentity(input)).toBe("NOT_ELIGIBLE");
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it("does not overwrite an actual header",async()=>{
    mocks.findFirst.mockReset().mockResolvedValueOnce({...row,messageIdHeader:identity.internetMessageId});
    expect(await reconcileAcceptedOutboundMessageIdentity(input)).toBe("ALREADY_IDENTIFIED");
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it("does not merge a collision with another tenant-local mailbox copy",async()=>{
    mocks.findFirst.mockReset().mockResolvedValueOnce(row).mockResolvedValueOnce({id:"other"});
    expect(await reconcileAcceptedOutboundMessageIdentity(input)).toBe("CONFLICT");
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
});
