import { createHash } from "node:crypto";
import { documentStamp } from "@/lib/communication/record-document-set";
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
    mocks.read.mockResolvedValueOnce({...baseRow,status:"SENT",providerMessageId:"email-001",sentAt,
      messageIdHeader:"<different@example.com>"});
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"CONFLICT"});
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


describe("signed receipt recovery for recipient-bound documents",()=>{
  function fixture(){
    const emailId="11111111-1111-4111-8111-111111111111";
    const providerFile="22222222-2222-4222-8222-222222222222";
    const url=`https://cdn.resend.app/sending-iep/${emailId}/attachments/${providerFile}?signature=test`;
    const file={id:"file-a",tenantId:scope.tenantId,createdByUserId:scope.actorUserId,sourceType:"UPLOAD",
      storageKey:"communication/club-a/file-a/file.txt",sanitizedFilename:"file.txt",contentType:"text/plain",
      sizeBytes:3,checksumSha256:createHash("sha256").update("abc").digest("hex"),lifecycleStatus:"READY",scanStatus:"CLEAN"};
    const link={tenantId:scope.tenantId,messageId:id,attachmentId:file.id,sortOrder:0,attachment:file};
    const binding={...scope,attemptId:id,recipient:"known@example.com",replyTo:reply};
    const row={...baseRow,attachmentLinks:[link],attachments:documentStamp(binding,[file])};
    const item={id:providerFile,filename:"file.txt",content_type:"text/plain",size:3,content_disposition:"attachment",content_id:null,
      expires_at:new Date(Date.now()+60_000).toISOString(),download_url:url};
    const retrieved={email:{...evidence.email,id:emailId},attachments:{...evidence.attachments,data:[item]}};
    const download=vi.fn().mockImplementation(async()=>{
      const res=new Response("abc",{headers:{"content-type":"text/plain"}});
      Object.defineProperty(res,"url",{value:url});
      return res;
    });
    mocks.read.mockResolvedValue(row);
    mocks.verify.mockReturnValue({...event,data:{...event.data,email_id:emailId}});
    mocks.retrieve.mockResolvedValue(retrieved);
    return {row,link,file,retrieved,download,binding,item,request:{...req,downloadSentAttachment:download}};
  }
  it("confirms only the exact bound files and records a private status audit",async()=>{
    const f=fixture();
    expect(await recoverRecordDeliveryFromResend(f.request)).toEqual({kind:"CONFIRMED"});
    expect(f.download).toHaveBeenCalledOnce();
    expect(mocks.update.mock.calls[0][0].where).toMatchObject({
      attachments:{equals:f.row.attachments},attachmentLinks:{every:{OR:[{tenantId:"club-a",attachmentId:"file-a",messageId:id,sortOrder:0}]}},
      AND:[{attachmentLinks:{some:{attachment:{is:{checksumSha256:f.file.checksumSha256,createdByUserId:"actor-a",tenantId:"club-a"}}}}}],
    });
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toMatch(/signature=|file.txt|file-a|example.com|recordDocumentSetV1/);
    expect(mocks.audit).toHaveBeenCalledOnce();
  });
  it.each(["tenant","link","attempt","actor","source","order","hash","stamp","swap","removed","extra","scan","recipient","route"])(
    "rejects %s drift before provider retrieval", async kind=>{
      const f=fixture();
      if(kind==="tenant")f.file.tenantId="club-b";
      if(kind==="link")f.link.tenantId="club-b";
      if(kind==="attempt")f.link.messageId="different";
      if(kind==="actor")f.file.createdByUserId="other";
      if(kind==="source")f.file.sourceType="INBOUND";
      if(kind==="order")f.link.sortOrder=1;
      if(kind==="hash")f.file.checksumSha256="b".repeat(64);
      if(kind==="stamp")f.row.attachments.recordDocumentSetV1="a".repeat(64);
      if(kind==="swap")f.link.attachmentId="file-b";
      if(kind==="removed")f.row.attachmentLinks=[];
      if(kind==="extra")f.row.attachmentLinks.push({...f.link,sortOrder:1});
      if(kind==="scan")f.file.scanStatus="QUARANTINED";
      if(kind==="recipient")f.row.attachments=documentStamp({...f.binding,recipient:"another@example.com"},[f.file]);
      if(kind==="route")f.row.replyToAddress=reply.replace("aaaa","bbbb");
      expect(await recoverRecordDeliveryFromResend(f.request)).toEqual({kind:"IGNORED"});
      expect(mocks.retrieve).not.toHaveBeenCalled();
      expect(mocks.transaction).not.toHaveBeenCalled();
    });
  it.each(["bcc","wrong-body","wrong-tag","extra","incomplete","wrong-path","provider-id","name"])(
    "rejects %s evidence without fetching a document",async kind=>{
      const f=fixture();
      if(kind==="bcc")Object.assign(f.retrieved.email,{bcc:["third@example.com"]});
      if(kind==="wrong-body")f.retrieved.email.text="different";
      if(kind==="wrong-tag")f.retrieved.email.tags=[];
      if(kind==="extra")f.retrieved.attachments.data.push(f.item);
      if(kind==="incomplete")f.retrieved.attachments.has_more=true;
      if(kind==="wrong-path")f.item.download_url=f.item.download_url.replace("/sending-iep","");
      if(kind==="provider-id")f.retrieved.email.id="wrong";
      if(kind==="name")f.item.filename="different.txt";
      expect(await recoverRecordDeliveryFromResend(f.request)).toEqual({kind:"RETRY"});
      expect(f.download).not.toHaveBeenCalled();
      expect(mocks.transaction).not.toHaveBeenCalled();
    });
  it("never confirms missing, stalled or altered bytes and never falls back to text",async()=>{
    const f=fixture();
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"RETRY"});
    f.download.mockRejectedValueOnce(new Error("interrupted"));
    expect(await recoverRecordDeliveryFromResend(f.request)).toEqual({kind:"RETRY"});
    const corrupt=new Response("xyz");
    Object.defineProperty(corrupt,"url",{value:f.item.download_url});
    f.download.mockResolvedValueOnce(corrupt);
    expect(await recoverRecordDeliveryFromResend(f.request)).toEqual({kind:"RETRY"});
    expect(mocks.update).not.toHaveBeenCalled();
  });
  it("a changed association during retrieval loses the conditional write and cannot audit success",async()=>{
    const f=fixture();
    mocks.update.mockResolvedValueOnce({count:0});
    expect(await recoverRecordDeliveryFromResend(f.request)).toEqual({kind:"RETRY"});
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});

it("requires independent exact parent evidence to recover a threaded claim", async()=>{
  const parent="<source@example.com>";
  mocks.read.mockResolvedValue({...baseRow,inReplyTo:parent,references:[parent]});
  for(const headers of [undefined,{},{"In-Reply-To":parent},{References:parent,"In-Reply-To":"<other@test>"},
    {References:parent,"In-Reply-To":parent,"in-reply-to":parent},{References:"<extra@test> "+parent,"In-Reply-To":parent}]){
    mocks.retrieve.mockResolvedValueOnce({...evidence,email:{...evidence.email,headers}});
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"CONFLICT"});
  }
  expect(mocks.update).not.toHaveBeenCalled();
  mocks.retrieve.mockResolvedValueOnce({...evidence,email:{...evidence.email,headers:{"in-reply-to":parent,References:parent}}});
  expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"CONFIRMED"});
  expect(mocks.update.mock.calls[0]![0].where).toMatchObject({inReplyTo:parent,references:{equals:[parent]}});
});

it("never attaches a provider reply to a new unthreaded record", async()=>{
  mocks.retrieve.mockResolvedValue({...evidence,email:{...evidence.email,headers:{References:"<foreign@example.test>"}}});
  expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"CONFLICT"});
  expect(mocks.update).not.toHaveBeenCalled();
});

it.each(["<a\u0000b@test.local>", "<a..b@example.org>", "<reply+private@example.org>", "<ok@bad_domain.org>", " <id@example.com>"])(
  "rejects a noncanonical receipt Message-ID before any record lookup %#", async message_id=>{
    mocks.verify.mockReturnValue({...event,data:{...event.data,message_id}});
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"IGNORED"});
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.retrieve).not.toHaveBeenCalled();
  },
);

it("keeps queued status after provider evidence times out, even on late success",async()=>{
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-23T22:01:00Z"));
    let finish!:()=>void;
    mocks.retrieve.mockImplementationOnce(()=>new Promise(resolve=>{finish=()=>resolve(evidence)}));
    const result=recoverRecordDeliveryFromResend(req);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await result).toEqual({kind:"RETRY"});
    finish();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(await recoverRecordDeliveryFromResend(req)).toEqual({kind:"CONFIRMED"});
    expect(mocks.audit).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  } finally {vi.useRealTimers()}
});
