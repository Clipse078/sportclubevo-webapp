import { afterEach,beforeEach,describe,expect,it,vi } from "vitest";
import { planRecordDelivery } from "@/lib/communication/record-delivery-plan";
import { recoverRecordDeliveryFromResend } from "@/lib/communication/record-delivery-recovery";
import { parseVerifiedRecordSentEvent,retrievedRecordSentEmailMatches } from "@/lib/communication/providers/resend/record-delivery-receipt";
const mocks=vi.hoisted(()=>({verify:vi.fn(),eventId:vi.fn(),read:vi.fn(),sponsor:vi.fn(),update:vi.fn(),audit:vi.fn(),transaction:vi.fn(),retrieve:vi.fn()}));
vi.mock("@/lib/communication/providers/resend/webhook-verification",()=>({verifyResendWebhookPayload:mocks.verify,getResendWebhookEventId:mocks.eventId}));
vi.mock("@/lib/audit/audit-record",()=>({writeAuditRecord:mocks.audit}));
vi.mock("@/lib/db/prisma",()=>({prisma:{communicationMessage:{findFirst:mocks.read},$transaction:mocks.transaction}}));
const scope={tenantId:"club-a",targetType:"SPONSOR_ORGANISATION" as const,targetId:"sponsor-a",actorUserId:"actor-a"};
const plan=planRecordDelivery({...scope,idempotencyKey:"valid-request-id-123",recipients:["known@example.com"],subject:"Sponsoring",bodyText:"Can we discuss?",formattedFrom:"Club <club@example.com>"});
const id=plan.attempts[0].id;
const reply="reply+sce2-"+"a".repeat(48)+"@reply.example.com";
const now=new Date("2026-12-23T22:00:00Z");
const sentAt=new Date("2026-12-23T22:00:05Z");
const event={type:"email.sent",created_at:sentAt.toISOString(),data:{email_id:"email-001",message_id:"<email-001@example.com>",from:plan.formattedFrom,to:["known@example.com"],subject:plan.subject,tags:{sce_record_attempt:id}}};
const baseRow={id,tenantId:scope.tenantId,threadId:"thread-a",createdByUserId:scope.actorUserId,createdAt:now,
  thread:{id:"thread-a",tenantId:scope.tenantId,targetType:scope.targetType,targetId:scope.targetId},
  status:"QUEUED",subject:plan.subject,bodyText:plan.bodyText,bodyHtml:null,fromAddress:plan.formattedFrom,toAddresses:["known@example.com"],replyToAddress:reply,
  providerMessageId:null,providerEventId:null,messageIdHeader:null,sentAt:null,attachmentLinks:[]};
const evidence={email:{object:"email",id:event.data.email_id,message_id:event.data.message_id,from:plan.formattedFrom,to:["known@example.com"],
  subject:plan.subject,text:plan.bodyText,html:null,cc:[],bcc:[],reply_to:[reply],scheduled_at:null,last_event:"sent",tags:[{name:"sce_record_attempt",value:id}]},
  attachments:{object:"list",has_more:false,data:[]}};
const req={rawPayload:"synthetic",headers:new Headers(),webhookSecret:"fixture-only",retrieveSentEvidence:mocks.retrieve};
const tx={sponsorOrganisation:{findFirst:mocks.sponsor},communicationMessage:{updateMany:mocks.update}};
beforeEach(()=>{
  vi.resetAllMocks();
  vi.stubEnv("EMAIL_INBOUND_DOMAIN","reply.example.com");
  mocks.verify.mockReturnValue(event);
  mocks.eventId.mockReturnValue("evt-001");
  mocks.read.mockResolvedValue(baseRow);
  mocks.sponsor.mockResolvedValue({id:"sponsor-a"});
  mocks.update.mockResolvedValue({count:1});
  mocks.transaction.mockImplementation(async f=>f(tx));
  mocks.retrieve.mockResolvedValue(evidence);
});
afterEach(()=>vi.unstubAllEnvs());
describe("record sent receipt recovery (synthetic provider; no live transport)",()=>{
  it("atomically confirms the exact queued attempt and writes status-only audit",async()=>{
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"CONFIRMED"});
    expect(mocks.verify).toHaveBeenCalledWith({rawPayload:req.rawPayload,headers:req.headers,webhookSecret:req.webhookSecret});
    expect(mocks.retrieve).toHaveBeenCalledExactlyOnceWith("email-001");
    expect(mocks.sponsor).toHaveBeenCalledWith({where:{id:"sponsor-a",tenantId:"club-a"},select:{id:true}});
    expect(mocks.update.mock.calls[0]![0]).toMatchObject({where:{id,tenantId:"club-a",threadId:"thread-a",createdByUserId:"actor-a",
      thread:{tenantId:"club-a",targetType:"SPONSOR_ORGANISATION",targetId:"sponsor-a"},status:"QUEUED",providerMessageId:null,
      providerEventId:null,messageIdHeader:null,sentAt:null,toAddresses:{equals:["known@example.com"]},replyToAddress:reply,attachmentLinks:{none:{}}},
      data:{status:"SENT",providerMessageId:"email-001",providerEventId:"evt-001",messageIdHeader:event.data.message_id,sentAt}});
    expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(tx,expect.objectContaining({tenantId:"club-a",moduleKey:"sponsoring",entityType:"SponsorOrganisation",entityId:"sponsor-a",action:"EMAIL_SENT"}));
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toMatch(/reply\+|known@example.com|Can we discuss|email-001/);
    expect(mocks.transaction.mock.calls[0]![1]).toEqual({isolationLevel:"Serializable"});
  });
  it("does not retrieve or read an unverified webhook",async()=>{
    mocks.verify.mockImplementation(()=>{throw new Error("bad signature")});
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"IGNORED"});
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.retrieve).not.toHaveBeenCalled();
  });
  it.each(["email.delivered","email.failed","email.received"])("ignores %s rather than inventing send time",async type=>{
    mocks.verify.mockReturnValue({...event,type});
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"IGNORED"});
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it.each([
    {...event,data:{...event.data,tags:{sce_record_attempt:"foreign arbitrary id"}}},
    {...event,data:{...event.data,to:["known@example.com","other@example.com"]}},
    {...event,data:{...event.data,message_id:"<x>\r\nBcc: x@example.com"}},
    {...event,data:{...event.data,broadcast_id:"broadcast"}},
    {...event,created_at:"not a date"},
  ])("rejects malformed signed envelope",async invalid=>{
    mocks.verify.mockReturnValue(invalid);
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"IGNORED"});
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it.each([
    {...baseRow,tenantId:"club-b"},
    {...baseRow,threadId:"foreign-thread"},
    {...baseRow,bodyHtml:"<b>unexpected</b>"},
    {...baseRow,attachmentLinks:[{id:"file"}]},
    {...baseRow,toAddresses:["different@example.com"]},
    {...baseRow,createdAt:new Date("2026-12-23T22:10:00Z")},
  ])("rejects scope/payload drift before making a provider request",async row=>{
    mocks.read.mockResolvedValue(row);
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"IGNORED"});
    expect(mocks.retrieve).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it.each([
    {...evidence,email:{...evidence.email,id:"other-provider-id"}},
    {...evidence,email:{...evidence.email,tags:[...evidence.email.tags,...evidence.email.tags]}},
    {...evidence,email:{...evidence.email,text:"changed message"}},
    {...evidence,email:{...evidence.email,bcc:["another@example.com"]}},
    {...evidence,email:{...evidence.email,reply_to:["reply+sce2-"+"b".repeat(48)+"@reply.example.com"]}},
    {...evidence,email:{...evidence.email,last_event:"bounced"}},
    {...evidence,attachments:{...evidence.attachments,has_more:true}},
    {...evidence,attachments:{...evidence.attachments,data:[{id:"unknown-file"}]}},
  ])("never associates incomplete or mismatched retrieval proof",async fetched=>{
    mocks.retrieve.mockResolvedValue(fetched);
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"CONFLICT"});
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("does not overwrite a confirmed provider ID or regress delivered status",async()=>{
    mocks.read.mockResolvedValueOnce({...baseRow,status:"DELIVERED",providerMessageId:"email-001",sentAt});
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"ALREADY_CONFIRMED"});
    mocks.read.mockResolvedValueOnce({...baseRow,status:"SENT",providerMessageId:"different",sentAt});
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"CONFLICT"});
    expect(mocks.retrieve).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("returns retry on lost provider response, stale CAS or audit failure; no resend",async()=>{
    mocks.retrieve.mockRejectedValueOnce(new Error("unavailable"));
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"RETRY"});
    mocks.update.mockResolvedValueOnce({count:0});
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"RETRY"});
    expect(mocks.audit).not.toHaveBeenCalled();
    mocks.audit.mockRejectedValueOnce(new Error("audit unavailable"));
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"RETRY"});
    mocks.update.mockRejectedValueOnce({code:"P2002"});
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"CONFLICT"});
  });
  it("no target found gives no update; evidence parser works without client trust flags",async()=>{
    mocks.sponsor.mockResolvedValueOnce(null);
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"IGNORED"});
    expect(mocks.update).not.toHaveBeenCalled();
    const parsed=parseVerifiedRecordSentEvent(event,sentAt)!;
    expect(retrievedRecordSentEmailMatches(parsed,baseRow,evidence)).toBe(true);
  });
});
