import {chromium} from "playwright";
import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {build} from "esbuild";
import {recoverSponsorRecordStatus,sponsorRecoveryNamespace} from "@/lib/communication/sponsor/sponsor-record-status-recovery";
import { handleSponsorRecordCommand } from "@/lib/communication/sponsor/sponsor-record-command";
vi.mock("@/auth",()=>({auth:async()=>({user:{id:"actor-a",activeTenantId:"club-a"}})}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:async()=>({id:"club-a",key:"club"})}));
import {scanSponsorRecordUpload} from "@/lib/communication/sponsor/sponsor-record-upload-scan";
import { recordUploadScope } from "@/lib/communication/record-upload-scope";
import {processRecordReplyFromResend,resumeVerifiedRecordScans} from "@/lib/communication/providers/resend/record-reply-processing";
import { deliverSponsorRecordBatch, inspectSponsorRecordBatch } from "@/lib/communication/sponsor/sponsor-record-delivery-batch";
import { dispatchNewRecordBatch } from "@/lib/communication/record-delivery-batch";
import {createHash} from "node:crypto";
import {afterEach,expect,it,vi} from "vitest";
import {previewSponsorRecordDelivery,reserveSponsorRecordDelivery} from "@/lib/communication/sponsor/sponsor-record-delivery-reservation";
import {dispatchReservedSponsorRecordAttempt} from "@/lib/communication/sponsor/sponsor-record-delivery-dispatch";
import {createRecordDocumentResendTransport,createRecordTextResendTransport} from "@/lib/communication/providers/resend/record-text-transport";
import {recoverRecordDeliveryFromResend} from "@/lib/communication/record-delivery-recovery";
import {verifyResendRecordReplyEvidence} from "@/lib/communication/providers/resend/record-reply-evidence";
import {persistInboundEmailReply} from "@/lib/communication/inbound-email-service";
import {importVerifiedRecordInboundAttachments} from "@/lib/communication/record-inbound-attachment-import";
import {scanQuarantinedRecordAttachment} from "@/lib/communication/record-inbound-attachment-scan";
import {listAuthorizedRecordMessageHistory} from "@/lib/communication/record-message-history";
import type {NormalizedInboundEmail} from "@/lib/communication/inbound-email-types";

// Keep actual service boundaries. Only the DB, actor review, provider signature,
// private storage and network are doubles. Never import a configured mailer.
const mocks=vi.hoisted(()=>({
  prisma:{ $transaction:vi.fn(),communicationMessage:{findFirst:vi.fn(),findMany:vi.fn()},
    sponsorOrganisation:{findFirst:vi.fn()},communicationAttachment:{findFirst:vi.fn()} },
  receivingGet:vi.fn(),sender:vi.fn(),review:vi.fn(),guard:vi.fn(),verify:vi.fn(),
}));
vi.mock("resend",()=>({Resend:class {emails={receiving:{get:mocks.receivingGet}}}}));
vi.mock("@/lib/db/prisma",()=>({prisma:mocks.prisma}));
vi.mock("@/lib/communication/email-sender-service",()=>({resolveTenantEmailSender:mocks.sender}));
vi.mock("@/lib/communication/sponsor/sponsor-record-message-review",()=>({reviewSponsorRecordMessage:mocks.review}));
vi.mock("@/lib/communication/sponsor/sponsor-record-delivery-guard",()=>({canClaimSponsorRecordDelivery:mocks.guard,hasSponsorRecordSendAuthority:mocks.guard}));
vi.mock("@/lib/communication/providers/resend/webhook-verification",()=>({
  verifyResendWebhookPayload:mocks.verify,getResendWebhookEventId:()=>"evt-sent",
}));
vi.mock("@/lib/communication/thread-service",()=>({getCommunicationThreadByInboundToken:vi.fn()}));
vi.mock("@/lib/communication/audit-integration",()=>({recordCommunicationAuditEvent:vi.fn()}));

const scope={tenantId:"club-a",targetId:"sponsor-a",targetType:"SPONSOR_ORGANISATION" as const};
const actorUserId="actor-a";
const thread={...scope,id:"thread-a"};
const sender={id:"identity-a",tenantId:scope.tenantId,scopeKind:"TENANT_WIDE",displayName:"Club",emailAddress:"club@example.test"};
// The recovery fixture dispatches the first canonical envelope and leaves billing unclaimed.
const company="a-company@example.test",billing="billing@example.test";
const request={tenantId:scope.tenantId,tenantKey:"club",sponsorOrganisationId:scope.targetId,
  actorUserId,idempotencyKey:"synthetic-roundtrip-key",subject:"Sponsoring",bodyText:"Anbei der Entwurf.",
  selectedEmails:[billing,company],attachmentIds:["file-a"]};
const hash=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const bytes=Buffer.from("abc");
const sentId="11111111-1111-4111-8111-111111111111";
const receivedId="22222222-2222-4222-8222-222222222222";
const sentFile="33333333-3333-4333-8333-333333333333";
const receivedFile="44444444-4444-4444-8444-444444444444";
function list(id:string,email:string,filename:string){
  const prefix=email===sentId?"sending-iep/":"";
  return {object:"list",has_more:false,data:[{id,filename,content_type:"text/plain",size:3,
    content_id:null,content_disposition:"attachment",expires_at:new Date(Date.now()+60_000).toISOString(),
    download_url:"https://cdn.resend.app/"+prefix+email+"/attachments/"+id+"?signature=test"}]};
}
const download=(text:string)=>async(url:string)=>{
  const response=new Response(text,{headers:{"content-type":"text/plain"}});
  Object.defineProperty(response,"url",{value:url});
  return response;
};

// Reconstruct each relation from the writes of the previous phase. There
// are no pre-fabricated provider IDs, routes, manifests or history rows.
type MessageFixture = {
  id:string; tenantId:string; threadId:string; status:string; direction:string;
  toAddresses:string[]; replyToAddress:string|null; attachments?:unknown;
  inReplyTo?:string|null; references?:Array<string|null>|null;
  bodyHtml:string|null; sentAt:Date|null; providerMessageId:string|null;
  providerEventId:string|null; messageIdHeader:string|null; createdAt:Date;
};
type DefaultedMessageFields = "bodyHtml"|"sentAt"|"providerMessageId"|"providerEventId"|"messageIdHeader"|"createdAt";
type MessageFixtureInput=Omit<MessageFixture,DefaultedMessageFields>&Partial<Pick<MessageFixture,DefaultedMessageFields>>;
type LinkFixture={tenantId:string;messageId:string;attachmentId:string;sortOrder:number};
type AttachmentFixture={
  id:string;tenantId:string;createdByUserId:string|null;sourceType:string;lifecycleStatus:string;scanStatus:string;
  sanitizedFilename:string;contentType:string;storageKey:string;sizeBytes:number;checksumSha256:string;
  ingestionMetadata?:unknown;
};
type MessageUpdateWhere = {
  id:string;status:string;tenantId:string;attachments?:{equals:unknown};attachmentLinks?:unknown;
  inReplyTo?:string|null;references?:{equals:Array<string|null>};replyToAddress:string|null;toAddresses:{equals:string[]};
};
type AttachmentWhere={
  id:string|{in:string[]};tenantId:string;createdByUserId?:string|null;sourceType?:string;
  scanStatus?:string;lifecycleStatus?:string;checksumSha256?:string;ingestionMetadata?:{equals:unknown};
  messageLinks?:{some:{messageId:string;tenantId:string;message:{threadId:string;thread:{targetId:string}}}};
};

const reviewKey = Buffer.alloc(32,23);
async function confirmFixture() {
  const preview = await previewSponsorRecordDelivery(request, reviewKey);
  if (preview.kind !== "PREVIEW") throw Error("Expected a review");
  return {reviewKey, confirmation:preview.confirmation};
}
function setup(){
  vi.stubEnv("EMAIL_INBOUND_DOMAIN","reply.example.test");
  mocks.sender.mockResolvedValue({...sender,senderIdentityId:sender.id,source:"TENANT",
    providerStatus:"VERIFIED",formattedFrom:"Club <club@example.test>"});
  mocks.guard.mockResolvedValue(true);
  mocks.review.mockResolvedValue({...scope,...request,kind:"REVIEWED",
    recipients:request.selectedEmails.map(email=>({email}))});
  const messages:MessageFixture[]=[],links:LinkFixture[]=[],audits:Record<string,unknown>[]=[];
  const files:AttachmentFixture[]=[{id:"file-a",tenantId:scope.tenantId,createdByUserId:actorUserId,sourceType:"UPLOAD",
    lifecycleStatus:"READY",scanStatus:"CLEAN",sanitizedFilename:"file.txt",contentType:"text/plain",
    storageKey:"communication/club-a/file-a/file.txt",sizeBytes:3,checksumSha256:hash(bytes)}];
  files[0]!.ingestionMetadata=recordUploadScope({...scope,actorUserId},request.selectedEmails,{
    id:"file-a",sanitizedFilename:"file.txt",contentType:"text/plain",sizeBytes:3,checksumSha256:hash(bytes),
  });
  function insert(data:MessageFixtureInput){
    messages.push({bodyHtml:null,sentAt:null,providerMessageId:null,providerEventId:null,messageIdHeader:null,
      createdAt:new Date(),...data});
    return {id:data.id};
  }
  function project(row:MessageFixture){
    return {...row,thread,attachmentLinks:links.filter(link=>link.messageId===row.id)
      .map(link=>({...link,attachment:files.find(file=>file.id===link.attachmentId)}))};
  }
  const {communicationMessage,sponsorOrganisation}=mocks.prisma;
  sponsorOrganisation.findFirst.mockImplementation(({where})=>
    where.tenantId===scope.tenantId&&where.id===scope.targetId?{id:scope.targetId}:null);
  communicationMessage.findFirst.mockImplementation(({where})=>{
    const row=messages.find(item=>where.id?item.id===where.id:item.providerMessageId===where.providerMessageId);
    return row?project(row):null;
  });
  communicationMessage.findMany.mockImplementation(({where})=>{
    if(where.replyToAddress){
      expect(Object.keys(where)).toEqual(["replyToAddress"]);
      return messages.filter(row=>row.replyToAddress===where.replyToAddress).slice(0,2).map(project);
    }
    if(where.tenantId!==scope.tenantId||where.thread.targetId!==scope.targetId)return [];
    if(where.messageIdHeader) {
      return messages.filter(row=>row.threadId===where.threadId&&row.direction==="INBOUND"&&
        where.messageIdHeader.in.includes(row.messageIdHeader)).map(project);
    }
    if(where.id)return messages.filter(row=>row.id.startsWith(where.id.startsWith)).map(project);
    expect(where.status.not).toBe("DRAFT");
    return messages.filter(row=>row.status!==where.status.not).reverse().map(project);
  });
  function matchesReceipt(file:AttachmentFixture,where:AttachmentWhere){
    const expected=where.messageLinks?.some;
    if(!expected)throw Error("Expected receipt-scoped attachment relation");
    const source=messages.find(row=>row.id===expected.messageId);
    const refs=links.filter(link=>link.attachmentId===file.id);
    return file.id===where.id && file.tenantId===where.tenantId && file.scanStatus===where.scanStatus &&
      file.lifecycleStatus===where.lifecycleStatus && file.sourceType===where.sourceType &&
      refs.length===1 && refs[0].messageId===source?.id && source?.threadId===expected.message.threadId &&
      source?.tenantId===expected.tenantId && expected.message.thread.targetId===scope.targetId;
  }
  mocks.prisma.communicationAttachment.findFirst.mockImplementation(({where})=>
    files.find(file=>matchesReceipt(file,where))??null);
  const tx={
    sponsorOrganisation,tenantCommunicationSenderIdentity:{findMany:()=>[sender]},
    communicationThread:{upsert:()=>thread},
    communicationMessage:{...communicationMessage,create:({data}:{data:MessageFixtureInput})=>insert(data),
      createMany:({data}:{data:MessageFixtureInput[]})=>{data.forEach(insert);return {count:data.length}},
      updateMany:({where,data}:{where:MessageUpdateWhere;data:Partial<MessageFixture>})=>{
        const row=messages.find(m=>m.id===where.id&&m.status===where.status&&m.tenantId===where.tenantId);
        if(!row)return {count:0};
        if(row.attachments){
          if(!where.attachments)throw Error("Expected exact attachment evidence");
          expect(where.attachments.equals).toEqual(row.attachments);
        }
        else expect(where.attachmentLinks).toEqual({none:{}});
        expect(where.inReplyTo).toEqual(row.inReplyTo??null);
        if(row.inReplyTo)expect(where.references).toEqual({equals:[row.inReplyTo]});
        expect(where.replyToAddress).toBe(row.replyToAddress);
        expect(where.toAddresses.equals).toEqual(row.toAddresses);
        Object.assign(row,data);
        return {count:1};
      }},
    communicationMessageAttachment:{createMany:({data}:{data:LinkFixture[]})=>{links.push(...data);return {count:data.length}}},
    communicationAttachment:{
      findFirst:({where}:{where:AttachmentWhere})=>files.find(f=>f.id===where.id&&f.tenantId===where.tenantId&&
        f.createdByUserId===where.createdByUserId&&f.sourceType==="UPLOAD"&&f.scanStatus==="PENDING"&&
        f.ingestionMetadata===null&&!links.some(link=>link.attachmentId===f.id))??null,
      createMany:({data}:{data:AttachmentFixture[]})=>{files.push(...data);return {count:data.length}},
      findMany:({where}:{where:Omit<AttachmentWhere,"id">&{id:{in:string[]}}})=>files.filter(f=>where.id.in.includes(f.id)&&f.tenantId===where.tenantId)
        .map(f=>({...f,sourceDocumentId:null,sourceDocumentVersionId:null,_count:{messageLinks:0,clubMeldungLinks:0},
          messageLinks:links.filter(l=>l.attachmentId===f.id).map(l=>({...l,message:{...messages.find(m=>m.id===l.messageId),thread}}))})),
      updateMany:({where,data}:{where:AttachmentWhere;data:Partial<AttachmentFixture>})=>{
        if(where.sourceType==="UPLOAD"){
          const file=files.find(f=>f.id===where.id&&f.tenantId===where.tenantId&&f.createdByUserId===where.createdByUserId&&
            f.scanStatus===where.scanStatus && f.ingestionMetadata===null && f.checksumSha256===where.checksumSha256);
          if(!file)return {count:0};
          Object.assign(file,data);
          return {count:1};
        }
        if(typeof where.id==="string"){
          const file=files.find(f=>matchesReceipt(f,where));
          if(!file)return {count:0};
          if(!where.ingestionMetadata)throw Error("Expected exact ingestion metadata");
          expect(where.ingestionMetadata.equals).toEqual(file.ingestionMetadata);
          expect(where.checksumSha256).toBe(file.checksumSha256);
          Object.assign(file,data);
          return {count:1};
        }
        const ids=where.id.in;
        const rows=files.filter(f=>ids.includes(f.id)&&f.lifecycleStatus===where.lifecycleStatus);
        rows.forEach(f=>Object.assign(f,data));
        return {count:rows.length};
      }},
    auditLog:{create:({data}:{data:Record<string,unknown>})=>{audits.push(data);return {id:"audit-"+audits.length}}},
  };
  mocks.prisma.$transaction.mockImplementation((fn,opts)=>{
    expect(opts.isolationLevel).toBe("Serializable");
    return fn(tx);
  });
  const objects=new Map<string,Uint8Array>([[files[0].storageKey,bytes]]);
  const storage={
    download:vi.fn(async({storageKey}:{storageKey:string})=>{
      const stored=objects.get(storageKey);
      if(!stored)throw new Error("Unknown private object");
      return {sizeBytes:stored.length,contentType:"text/plain",
        stream:new ReadableStream<Uint8Array>({start(c){c.enqueue(stored);c.close()}})};
    }),
    upload:vi.fn(async({buffer,storageKey}:{buffer:Uint8Array;storageKey:string})=>{
      objects.set(storageKey,buffer.slice());
      return {storageKey,checksumSha256:hash(buffer),sizeBytes:buffer.byteLength};
    }),
    delete:vi.fn(),
  };
  return {messages,audits,files,links,storage};
}

afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()});

it("recovers a lost confirmation, binds the reply, and releases incoming documents only after verified scanning",async()=>{
  const {messages,audits,files,links,storage}=setup();
  const reservation=await reserveSponsorRecordDelivery(request);
  if(reservation.kind!=="RESERVED")throw new Error("Expected a reservation");
  expect(messages).toHaveLength(2);
  expect(links).toHaveLength(2);
  expect(new Set(messages.map(m=>m.replyToAddress)).size).toBe(2);
  expect((await listAuthorizedRecordMessageHistory(scope)).messages).toEqual([]);
  const attemptId=reservation.attempts.find(a=>a.recipient===company)!.id;
  const textOnly=vi.fn();
  const send=vi.fn().mockRejectedValue(new Error("Synthetic response lost"));
  const dispatch=()=>dispatchReservedSponsorRecordAttempt({...request,attemptId},textOnly,
    {storage,sendWithDocuments:createRecordDocumentResendTransport(send)});
  expect(await dispatch()).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
  expect(await dispatch()).toEqual({kind:"STATUS_ONLY",status:"QUEUED"});
  expect(send).toHaveBeenCalledOnce();
  expect(textOnly).not.toHaveBeenCalled();
  const [out]=send.mock.calls[0];
  expect(out).toMatchObject({to:company,idempotencyKey:attemptId,requireExactFrom:true,
    attachments:[{filename:"file.txt",content:bytes,contentDisposition:"attachment"}]});
  expect(JSON.stringify(out)).not.toContain(billing);
  const envelope={id:receivedId,from:company,to:[out.replyTo]};
  const verified=verifyResendRecordReplyEvidence(envelope,{...envelope,authentication:{dmarc:"pass",dkim:"pass"}});
  if(verified.kind!=="VERIFIED")throw new Error("Expected a verified reply");
  const email:NormalizedInboundEmail={provider:"resend",providerEventId:"evt-in",providerMessageId:receivedId,
    fromAddress:verified.fromAddress,toAddresses:[verified.replyAddress],ccAddresses:[],bccAddresses:[],
    subject:"Re: "+out.subject,bodyText:"Bestätigt.\n> "+out.replyTo,bodyHtml:null,messageIdHeader:"<answer@example.test>",
    references:["<unrelated@example.test>"],inReplyTo:"<unrelated@example.test>",receivedAt:new Date(),recordReplyEvidence:"RESEND_DMARC_BOUND",
    attachments:[{id:receivedFile,filename:"antwort.txt",contentType:"text/plain",contentDisposition:"attachment",
      contentId:null,size:3}]};
  expect((await persistInboundEmailReply(email)).kind).toBe("UNKNOWN_TOKEN");
  expect(audits).toHaveLength(0);

  const sent={from:out.from,to:[out.to],message_id:"<synthetic@example.test>",subject:out.subject};
  mocks.verify.mockReturnValue({type:"email.sent",created_at:new Date().toISOString(),
    data:{...sent,email_id:sentId,tags:{sce_record_attempt:out.tags[0].value}}});
  const recover=(body:string)=>recoverRecordDeliveryFromResend({
    rawPayload:"fixture",headers:new Headers(),webhookSecret:"fixture",downloadSentAttachment:download(body),
    retrieveSentEvidence:async id=>({email:{...sent,id,object:"email",text:out.text,html:null,
      reply_to:[out.replyTo],cc:[],bcc:[],scheduled_at:null,last_event:"sent",tags:out.tags},
      attachments:list(sentFile,id,out.attachments[0].filename)}),
  });
  expect(await recover("bad")).toEqual({kind:"RETRY"});
  expect(audits).toHaveLength(0);
  expect(await recover("abc")).toEqual({kind:"CONFIRMED"});
  expect(await recover("abc")).toEqual({kind:"ALREADY_CONFIRMED"});
  expect(await dispatch()).toEqual({kind:"STATUS_ONLY",status:"SENT"});
  expect(messages.find(m=>m.toAddresses[0]===billing)?.status).toBe("DRAFT");
  expect((await persistInboundEmailReply({...email,fromAddress:billing})).kind).toBe("UNKNOWN_TOKEN");
  const unclaimed=messages.find(m=>m.toAddresses[0]===billing)!;
  const originalRoute=unclaimed.replyToAddress;
  unclaimed.replyToAddress=out.replyTo;
  expect((await persistInboundEmailReply(email)).kind).toBe("UNKNOWN_TOKEN");
  expect(messages).toHaveLength(2);
  unclaimed.replyToAddress=originalRoute;
  const receipt=await persistInboundEmailReply(email);
  if(receipt.kind!=="PERSISTED")throw new Error("Expected persisted reply");
  expect(await persistInboundEmailReply({...email,providerEventId:"evt-replay"})).toMatchObject({
    kind:"DUPLICATE",messageId:receipt.messageId});
  expect(messages).toHaveLength(3);
  const before=await listAuthorizedRecordMessageHistory(scope);
  expect(before.messages[1]?.attachments?.[0]).toMatchObject({filename:"antwort.txt",downloadAvailable:false,
    unavailableReason:"Datei noch nicht importiert"});

  const listReceivedAttachments=vi.fn(async(id:string)=>list(receivedFile,id,"antwort.txt"));
  const input={storage,email,receipt,listReceivedAttachments,download:download("xyz")};
  expect(await importVerifiedRecordInboundAttachments({...input,receipt:{...receipt,tenantId:"club-b"}}))
    .toEqual({kind:"UNAVAILABLE"});
  expect(listReceivedAttachments).not.toHaveBeenCalled();
  expect(await importVerifiedRecordInboundAttachments(input)).toEqual({kind:"QUARANTINED",count:1});
  expect(await importVerifiedRecordInboundAttachments(input)).toEqual({kind:"UNAVAILABLE"});
  expect(storage.upload).toHaveBeenCalledOnce();
  expect(files).toHaveLength(2);
  expect(files[1]).toMatchObject({lifecycleStatus:"QUARANTINED",scanStatus:"PENDING",
    checksumSha256:hash(Buffer.from("xyz"))});
  const timeline=await listAuthorizedRecordMessageHistory(scope);
  expect(timeline.messages).toMatchObject([
    {direction:"OUTBOUND",status:"SENT",toAddresses:[company],attachments:[{filename:"file.txt"}]},
    {direction:"INBOUND",status:"RECEIVED",toAddresses:null,bodyText:"Bestätigt.\n> [Antwortadresse]",
      attachments:[{id:files[1].id,filename:"antwort.txt",downloadAvailable:false,previewAvailable:false,unavailableReason:"Sicherheitsprüfung ausstehend"}]},
  ]);
  expect((await listAuthorizedRecordMessageHistory({...scope,tenantId:"club-b"})).messages).toEqual([]);
  expect((await listAuthorizedRecordMessageHistory({...scope,targetId:"sponsor-b"})).messages).toEqual([]);
  expect(audits.map(row=>row.action)).toEqual(["EMAIL_SENT","EMAIL_RECEIVED","RECORD_INBOUND_ATTACHMENTS_QUARANTINED"]);
  expect(JSON.stringify(audits)).not.toMatch(/example.test|Bestätigt|\.txt/);
  for(const secret of [sentId,sentFile,receivedId,receivedFile,out.replyTo,billing,"signature=","communication/club-a"]){
    expect(JSON.stringify({audits,timeline})).not.toContain(secret);
  }
  expect(send).toHaveBeenCalledOnce();

  // Use the actual import result, stored bytes and normalized receipt for
  // the scan. Neither a foreign target nor a stale verdict unlocks a file.
  const scanTarget={...receipt,sponsorId:scope.targetId,attachmentId:files[1].id};
  const scanner={providerId:"fixture",scan:vi.fn(async({requestId,bytes:stored}:{requestId:string;bytes:Uint8Array})=>{
    expect(Buffer.from(stored).toString()).toBe("xyz");
    return {providerId:"fixture",requestId,checksumSha256:hash(stored),outcome:"CLEAN" as const};
  })};
  expect(await scanQuarantinedRecordAttachment({...scanTarget,sponsorId:"sponsor-b"},storage,scanner)).toBe("UNAVAILABLE");
  expect(scanner.scan).not.toHaveBeenCalled();
  const resume = (value:{receipt:typeof receipt;email:NormalizedInboundEmail}) =>
    resumeVerifiedRecordScans(value,{storage,scanner},1);
  for (const changed of [
    {receipt:{...receipt,tenantId:"club-b"},email},
    {receipt:{...receipt,threadId:"other-thread"},email},
    {receipt,email:{...email,fromAddress:billing}},
    {receipt,email:{...email,bodyText:"stale"}},
    {receipt,email:{...email,recordReplyEvidence:undefined}},
    {receipt,email:{...email,attachments:[{...email.attachments![0]!,id:sentFile}]}},
  ]) expect(await resume(changed)).toBe("REVIEW_REQUIRED");
  expect(scanner.scan).not.toHaveBeenCalled();
  expect(await resume({receipt,email})).toBe("RECORDED");
  expect(await resume({receipt,email})).toBe("RECORDED");
  expect(listReceivedAttachments).toHaveBeenCalledOnce();
  expect(storage.upload).toHaveBeenCalledOnce();
  expect(await scanQuarantinedRecordAttachment(scanTarget,storage,scanner)).toBe("UNAVAILABLE");
  expect(scanner.scan).toHaveBeenCalledOnce();
  const cleared=await listAuthorizedRecordMessageHistory(scope);
  expect(cleared.revision).not.toBe(timeline.revision);
  expect(timeline.revision).not.toBe(before.revision);
  expect(cleared.messages[1]?.attachments).toMatchObject([{id:files[1].id,filename:"antwort.txt",
    downloadAvailable:true,scanStatus:"CLEAN"}]);
  expect(audits.filter(item=>item.action==="RECORD_INBOUND_ATTACHMENT_SCANNED")).toHaveLength(1);
  expect(JSON.stringify({audits,cleared})).not.toContain(files[1].storageKey);

  // Reply to the actual receipt. Never forward private routing addresses,
  // incoming files, inbound References or the other original recipient.
  const followUp={...request,subject:"Re: Sponsoring",bodyText:"Vielen Dank!",attachmentIds:[],
    selectedEmails:[company],replyToMessageId:receipt.messageId,idempotencyKey:"synthetic-followup-01"};
  const reviewed={...scope,...followUp,kind:"REVIEWED",recipients:[{email:company}]};
  mocks.review.mockResolvedValue(reviewed);
  const reserved=await reserveSponsorRecordDelivery(followUp);
  if(reserved.kind!=="RESERVED")throw new Error("Expected a reply reservation");
  const next=messages.at(-1)!;
  expect(next).toMatchObject({threadId:receipt.threadId,status:"DRAFT",inReplyTo:email.messageIdHeader,
    references:[email.messageIdHeader],toAddresses:[company]});
  expect(next.replyToAddress).not.toBe(out.replyTo);
  expect(await reserveSponsorRecordDelivery(followUp)).toEqual({...reserved, created:false});
  await expect(reserveSponsorRecordDelivery({...followUp,replyToMessageId:undefined})).rejects.toMatchObject({code:"INVALID_INPUT"});
  mocks.review.mockResolvedValue({...reviewed,recipients:[{email:company},{email:billing}]});
  await expect(reserveSponsorRecordDelivery({...followUp,selectedEmails:[company,billing]})).rejects.toMatchObject({code:"INVALID_INPUT"});
  mocks.review.mockResolvedValue({...reviewed,recipients:[{email:billing}]});
  await expect(reserveSponsorRecordDelivery({...followUp,selectedEmails:[billing]})).rejects.toMatchObject({code:"INVALID_INPUT"});
  mocks.review.mockResolvedValue(reviewed);
  expect(messages).toHaveLength(4);

  const sendReply=vi.fn().mockResolvedValue({from:out.from,providerMessageId:"reply-accepted"});
  const answer=()=>dispatchReservedSponsorRecordAttempt({...followUp,attemptId:next.id},createRecordTextResendTransport(sendReply));
  const source=messages.find(m=>m.id===receipt.messageId)!;
  source.messageIdHeader="<changed@example.test>";
  await expect(answer()).rejects.toMatchObject({code:"INVALID_INPUT"});
  source.messageIdHeader=email.messageIdHeader;
  next.references=["<unrelated@example.test>",email.messageIdHeader];
  await expect(answer()).rejects.toMatchObject({code:"INVALID_INPUT"});
  next.references=[email.messageIdHeader];
  expect(sendReply).not.toHaveBeenCalled();
  expect(next.status).toBe("DRAFT");
  expect(await answer()).toEqual({kind:"ACCEPTED",status:"SENT"});
  expect(await answer()).toEqual({kind:"STATUS_ONLY",status:"SENT"});
  expect(sendReply).toHaveBeenCalledOnce();
  const payload=sendReply.mock.calls[0]![0];
  expect(payload).toMatchObject({to:company,replyThread:{inReplyTo:email.messageIdHeader,references:[email.messageIdHeader]}});
  expect(payload.attachments).toBeUndefined();
  expect(JSON.stringify(payload)).not.toMatch(/unrelated|antwort.txt|billing@/);
  expect(JSON.stringify(payload)).not.toContain(out.replyTo);
  const history=await listAuthorizedRecordMessageHistory(scope);
  expect(history.messages.map(row=>row.direction)).toEqual(["OUTBOUND","INBOUND","OUTBOUND"]);
  expect(JSON.stringify({history,audits})).not.toContain(email.messageIdHeader);
  expect(JSON.stringify({history,audits})).not.toContain(next.replyToAddress);
});

it("stops when actor authority changes between the file read and the claim",async()=>{
  const {storage,messages,audits}=setup();
  const reservation=await reserveSponsorRecordDelivery(request);
  if(reservation.kind!=="RESERVED")throw new Error("Expected a reservation");
  mocks.guard.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  const sendWithDocuments=vi.fn();
  await expect(dispatchReservedSponsorRecordAttempt({...request,attemptId:reservation.attempts[0].id},
    vi.fn(),{storage,sendWithDocuments})).rejects.toMatchObject({code:"TARGET_NOT_FOUND"});
  expect(storage.download).toHaveBeenCalledOnce();
  expect(sendWithDocuments).not.toHaveBeenCalled();
  expect(messages.map(m=>m.status)).toEqual(["DRAFT","DRAFT"]);
  expect(audits).toEqual([]);
});

it("inspects a missing request without reserving, writing or creating reply capabilities",async()=>{
  const {messages,links,audits,storage}=setup();
  expect(await inspectSponsorRecordBatch(request)).toEqual({kind:"UNAVAILABLE"});
  expect([messages,links,audits]).toEqual([[],[],[]]);
  expect(storage.download).not.toHaveBeenCalled();
});

it("runs explicitly confirmed profile commands with attachments and a read-only replay",async()=>{
  const {messages,storage,audits,links}=setup();
  const transport=vi.fn();
  const sendWithDocuments=vi.fn()
    .mockResolvedValueOnce({provider:"resend",providerMessageId:sentId})
    .mockResolvedValueOnce({provider:"resend",providerMessageId:receivedId});
  const server={reviewKey,transport,documents:{storage,sendWithDocuments}};
  const raw={draftId:request.idempotencyKey,attachmentIds:request.attachmentIds,subject:request.subject,
    selectedEmails:request.selectedEmails,bodyText:request.bodyText};
  const command=(action:string,extra={})=>handleSponsorRecordCommand(
    {tenantId:scope.tenantId,actorUserId},scope.targetId,{...raw,action,...extra},server);
  expect(await command("STATUS")).toEqual({kind:"UNAVAILABLE"});
  expect(await command("SEND")).toEqual({kind:"REJECTED"});
  const preview=await command("PREVIEW");
  if(preview.kind!=="PREVIEW")throw Error("Expected a confirmed document preview");
  expect([messages,links,audits]).toEqual([[],[],[]]);
  expect(storage.download).not.toHaveBeenCalled();
  const proof={confirmation:preview.confirmation};
  const counts={total:2,accepted:2,unresolved:0,unclaimed:0};
  expect(await command("SEND",proof)).toEqual({kind:"ACCEPTED",...counts});
  expect(await command("SEND",proof)).toEqual({kind:"STATUS_ONLY",...counts});
  expect(await command("STATUS")).toEqual({kind:"STATUS_ONLY",...counts});
  const restored=()=>recoverSponsorRecordStatus({tenantId:scope.tenantId,actorUserId},scope.targetId,
    {draftId:raw.draftId,total:2,statusReceipt:preview.statusReceipt},reviewKey);
  const downloads=storage.download.mock.calls.length;
  expect(await restored()).toEqual({kind:"STATUS_ONLY",...counts});
  expect(storage.download).toHaveBeenCalledTimes(downloads);
  const [removed]=links.splice(0,1);
  expect(await restored()).toEqual({kind:"UNAVAILABLE"});
  links.unshift(removed!);
  expect(await command("PREVIEW")).toEqual({kind:"REJECTED"});
  expect(sendWithDocuments).toHaveBeenCalledTimes(2);
  expect(sendWithDocuments.mock.calls.map(([m])=>m.to)).toEqual([company,billing]);
  expect(messages).toHaveLength(2);
  expect(links).toHaveLength(2);
  expect(audits).toHaveLength(2);
  expect(transport).not.toHaveBeenCalled();
});

it("shows document metadata only and blocks a changed but freshly cleared file",async()=>{
  const {files,messages,storage,links,audits}=setup();
  const preview=await previewSponsorRecordDelivery(request,reviewKey);
  expect(preview).toMatchObject({kind:"PREVIEW",from:"Club <club@example.test>",recipients:[company,billing],
    files:[{filename:"file.txt",sizeBytes:3,contentType:"text/plain"}],isReply:false});
  if(preview.kind!=="PREVIEW")throw Error("Expected preview");
  expect(JSON.stringify(preview)).not.toMatch(/communication\/|reply\+|checksum|storageKey|file-a|actor-a|identity-a|synthetic-roundtrip/);
  const file=files[0]!;
  file.checksumSha256=hash(Buffer.from("xyz"));
  file.ingestionMetadata=recordUploadScope({...scope,actorUserId},request.selectedEmails,{
    id:"file-a",sanitizedFilename:"file.txt",contentType:"text/plain",sizeBytes:3,checksumSha256:file.checksumSha256,
  });
  expect((await previewSponsorRecordDelivery(request,reviewKey)).kind).toBe("PREVIEW");
  const transport=vi.fn();
  await expect(deliverSponsorRecordBatch(request,{
    reviewKey,confirmation:preview.confirmation,intent:"SEND",transport,documents:{storage,sendWithDocuments:transport},
  })).rejects.toMatchObject({code:"INVALID_INPUT"});
  expect([messages,links,audits]).toEqual([[],[],[]]);
  expect(storage.download).not.toHaveBeenCalled();
  expect(transport).not.toHaveBeenCalled();
});

it("requires explicit send intent and a complete document transport before reserving",async()=>{
  const {messages,links,storage}=setup();
  const transport=vi.fn();
  const confirmation=await confirmFixture();
  expect(await deliverSponsorRecordBatch(request,{...confirmation,intent:"SEND",transport})).toEqual({kind:"REJECTED"});
  expect(await deliverSponsorRecordBatch(request,{
    ...confirmation,intent:"PREVIEW" as never,transport,documents:{storage,sendWithDocuments:transport},
  })).toEqual({kind:"REJECTED"});
  expect(messages).toHaveLength(0);
  expect(links).toHaveLength(0);
  expect(transport).not.toHaveBeenCalled();
});

it("delivers once per recipient using separate document envelopes and returns only counts",async()=>{
  const {messages,links,storage,audits}=setup();
  const transport=vi.fn();
  const sendWithDocuments=vi.fn()
    .mockResolvedValueOnce({provider:"resend",providerMessageId:sentId})
    .mockResolvedValueOnce({provider:"resend",providerMessageId:receivedId});
  const delivery={...await confirmFixture(),intent:"SEND" as const,transport,documents:{storage,sendWithDocuments}};
  const summary={total:2,accepted:2,unclaimed:0,unresolved:0};
  expect(await deliverSponsorRecordBatch(request,delivery)).toEqual({kind:"ACCEPTED",...summary});
  expect(await deliverSponsorRecordBatch(request,delivery)).toEqual({kind:"STATUS_ONLY",...summary});
  expect(await inspectSponsorRecordBatch(request)).toEqual({kind:"STATUS_ONLY",...summary});
  expect(sendWithDocuments).toHaveBeenCalledTimes(2);
  expect(transport).not.toHaveBeenCalled();
  expect(messages.map(m=>m.status)).toEqual(["SENT","SENT"]);
  expect(links).toHaveLength(2);
  expect(audits).toHaveLength(2);
  const envelopes=sendWithDocuments.mock.calls.map(([envelope])=>envelope);
  expect(envelopes.map(e=>e.to)).toEqual([company,billing]);
  expect(new Set(envelopes.map(e=>e.replyTo)).size).toBe(2);
  expect(new Set(envelopes.map(e=>e.idempotencyKey)).size).toBe(2);
  for (const e of envelopes) {
    expect(e.attachments.map((a:{filename:string})=>a.filename)).toEqual(["file.txt"]);
    expect(JSON.stringify(e)).not.toContain(e.to===billing?company:billing);
  }
  mocks.guard.mockResolvedValue(false);
  await expect(inspectSponsorRecordBatch(request)).rejects.toMatchObject({code:"SEND_FORBIDDEN"});
});

it("stops on ambiguous acceptance and never claims the remaining draft on replay",async()=>{
  const {messages,storage,audits}=setup();
  const transport=vi.fn();
  const sendWithDocuments=vi.fn().mockRejectedValue(new Error("Synthetic timeout"));
  const delivery={...await confirmFixture(),intent:"SEND" as const,transport,documents:{storage,sendWithDocuments}};
  const counts={total:2,accepted:0,unclaimed:1,unresolved:1};
  expect(await deliverSponsorRecordBatch(request,delivery)).toEqual({kind:"CHECK_STATUS",...counts});
  expect(await deliverSponsorRecordBatch(request,delivery)).toEqual({kind:"STATUS_ONLY",...counts});
  expect(await inspectSponsorRecordBatch(request)).toEqual({kind:"STATUS_ONLY",...counts});
  expect(sendWithDocuments).toHaveBeenCalledOnce();
  expect(messages.map(m=>m.status)).toEqual(["QUEUED","DRAFT"]);
  expect(audits).toHaveLength(0);
  expect(transport).not.toHaveBeenCalled();
});

it("halts when authority is revoked after the first provider confirmation",async()=>{
  const {messages,storage,audits}=setup();
  const sendWithDocuments=vi.fn().mockImplementation(async()=>{
    mocks.guard.mockResolvedValue(false);
    return {provider:"resend",providerMessageId:sentId};
  });
  expect(await deliverSponsorRecordBatch(request,{
    ...await confirmFixture(),intent:"SEND",transport:vi.fn(),documents:{storage,sendWithDocuments},
  })).toEqual({kind:"CHECK_STATUS",total:2,accepted:1,unresolved:1,unclaimed:0});
  expect(messages.map(m=>m.status)).toEqual(["SENT","DRAFT"]);
  expect(sendWithDocuments).toHaveBeenCalledOnce();
  expect(audits).toHaveLength(1);
});

it("never resumes pre-existing drafts, even when no recipient was claimed",async()=>{
  const {storage}=setup();
  const confirmation=await confirmFixture();
  await reserveSponsorRecordDelivery(request);
  const transport=vi.fn();
  expect(await deliverSponsorRecordBatch(request,{
    ...confirmation,intent:"SEND",transport,documents:{storage,sendWithDocuments:transport},
  })).toEqual({kind:"STATUS_ONLY",total:2,accepted:0,unresolved:0,unclaimed:2});
  expect(transport).not.toHaveBeenCalled();
  expect(storage.download).not.toHaveBeenCalled();
});

it("rejects an inconsistent set of new attempts before any claim",async()=>{
  const dispatch=vi.fn();
  const id="record-delivery-"+"a".repeat(64)+"-00";
  const row={id,status:"DRAFT"};
  for(const attempts of [[],[row,row],[{...row,status:"QUEUED"}],[{...row,id:"invalid"}],
    [row,{...row,id:id.replace("aaaa","bbbb").replace(/00$/,"01")}]]){
    expect(await dispatchNewRecordBatch({created:true,attempts},dispatch)).toEqual({kind:"REJECTED"});
  }
  expect(dispatch).not.toHaveBeenCalled();
});

it.each(["missing-time","missing-provider","reused-provider","invalid-reply","shared-reply"])(
  "does not report acceptance with inconsistent evidence (%s)",async issue=>{
    const { messages }=setup();
    await reserveSponsorRecordDelivery(request);
    Object.assign(messages[0],{status:"SENT",sentAt:new Date(),providerMessageId:sentId});
    Object.assign(messages[1],{status:"DELIVERED",sentAt:new Date(),providerMessageId:receivedId});
    if(issue==="missing-time") messages[0]!.sentAt=null;
    if(issue==="missing-provider") messages[0]!.providerMessageId=null;
    if(issue==="reused-provider") messages[1]!.providerMessageId=sentId;
    if(issue==="invalid-reply") messages[0]!.replyToAddress=billing;
    if(issue==="shared-reply") messages[1]!.replyToAddress=messages[0]!.replyToAddress;
    await expect(inspectSponsorRecordBatch(request)).rejects.toMatchObject({code:"INVALID_INPUT"});
  },
);

it("permits only status reads while the first request is awaiting provider confirmation",async()=>{
  const { messages, storage }=setup();
  let acknowledge!: () => void;
  let signal!: () => void;
  const waiting=new Promise<void>(resolve=>{signal=resolve});
  const response=new Promise<void>(resolve=>{acknowledge=resolve});
  const sendWithDocuments=vi.fn()
    .mockImplementationOnce(async()=>{
      signal();
      await response;
      return {provider:"resend",providerMessageId:sentId};
    })
    .mockResolvedValueOnce({provider:"resend",providerMessageId:receivedId});
  const delivery={...await confirmFixture(),intent:"SEND" as const,transport:vi.fn(),documents:{storage,sendWithDocuments}};
  const first=deliverSponsorRecordBatch(request,delivery);
  await waiting;
  try {
    const expected={kind:"STATUS_ONLY",total:2,accepted:0,unresolved:1,unclaimed:1};
    expect(await inspectSponsorRecordBatch(request)).toEqual(expected);
    expect(await deliverSponsorRecordBatch(request,delivery)).toEqual(expected);
    expect(sendWithDocuments).toHaveBeenCalledOnce();
    expect(messages.map(m=>m.status)).toEqual(["QUEUED","DRAFT"]);
  } finally {
    acknowledge();
  }
  expect(await first).toEqual({kind:"ACCEPTED",total:2,accepted:2,unresolved:0,unclaimed:0});
  expect(sendWithDocuments).toHaveBeenCalledTimes(2);
});

it.each(["CLEAN","INFECTED","UNSCANNABLE"] as const)(
  "resumes a quarantined reply after a scanner interruption, settles %s only once",async outcome=>{
    const {messages,audits,files,storage}=setup();
    vi.stubEnv("RESEND_RECEIVING_API_KEY","fixture");
    vi.stubEnv("VERCEL_TARGET_ENV","");
    vi.stubEnv("ACCEPTANCE_ENABLED_EXTERNAL_PROVIDERS","");
    const reservation=await reserveSponsorRecordDelivery(request);
    if(reservation.kind!=="RESERVED") throw new Error("Expected a reservation");
    const attemptId=reservation.attempts.find(a=>a.recipient===company)!.id;
    const send=vi.fn().mockResolvedValue({from:"Club <club@example.test>",providerMessageId:sentId});
    const dispatched=await dispatchReservedSponsorRecordAttempt({...request,attemptId},vi.fn(),
      {storage,sendWithDocuments:createRecordDocumentResendTransport(send)});
    expect(dispatched.kind).toBe("ACCEPTED");
    const [out]=send.mock.calls[0];
    const envelope={from:company,to:[out.replyTo],cc:[],bcc:[],subject:"Re: Sponsoring",
      attachments:[{id:receivedFile,filename:"antwort.txt",content_type:"text/plain",size:3,content_disposition:"attachment"}]};
    mocks.verify.mockReturnValue({type:"email.received",data:{...envelope,email_id:receivedId}});
    const data={...envelope,id:receivedId,text:"Bestätigt.",authentication:{dmarc:"pass",dkim:"pass"}};
    mocks.receivingGet.mockResolvedValue({data});
    const listReceivedAttachments=vi.fn(async(id:string)=>list(receivedFile,id,"antwort.txt"));
    const documents={storage,listReceivedAttachments,download:vi.fn(download("xyz"))};
    const input={rawPayload:"fixture",headers:new Headers(),webhookSecret:"fixture"};
    const scanner={providerId:"fixture",scan:vi.fn(async({requestId,bytes:stored}:{requestId:string;bytes:Uint8Array})=>{
      expect(Buffer.from(stored).toString()).toBe("xyz");
      const evidence={providerId:"fixture",requestId,checksumSha256:hash(stored)};
      if(outcome==="UNSCANNABLE")return {...evidence,outcome,reasonClass:"FIXTURE_UNSCANNABLE"};
      if(outcome==="INFECTED")return {...evidence,outcome};
      return {...evidence,outcome};
    })};
    // Exercise provider normalization through the real processor before the
    // good copy. A malformed extra file used to disappear during filtering.
    for (const change of [
      {authentication:{dmarc:"fail",dkim:"pass"}},
      {attachments:[...envelope.attachments,{id:""}]},
      {attachments:[...envelope.attachments,...envelope.attachments]},
    ]) {
      mocks.receivingGet.mockResolvedValueOnce({data:{...data,...change}});
      expect(await processRecordReplyFromResend(input,documents)).toBe("REVIEW_REQUIRED");
    }
    expect(messages.filter(m=>m.direction==="INBOUND")).toHaveLength(0);
    expect(audits.map(a=>a.action)).toEqual(["EMAIL_SENT"]);
    expect(listReceivedAttachments).not.toHaveBeenCalled();
    expect(documents.download).not.toHaveBeenCalled();
    expect(storage.upload).not.toHaveBeenCalled();
    expect(await processRecordReplyFromResend(input,documents)).toBe("SCAN_PENDING");
    expect(files[1]).toMatchObject({lifecycleStatus:"QUARANTINED",scanStatus:"PENDING"});
    mocks.receivingGet.mockResolvedValueOnce({data:{...data,text:"Changed receipt"}});
    expect(await processRecordReplyFromResend(input,{...documents,scanner})).toBe("REVIEW_REQUIRED");
    expect(scanner.scan).not.toHaveBeenCalled();
    scanner.scan.mockRejectedValueOnce(new Error("synthetic timeout"));
    expect(await processRecordReplyFromResend(input,{...documents,scanner})).toBe("SCAN_PENDING");
    const status=outcome==="CLEAN"?"RECORDED":"BLOCKED";
    expect(await processRecordReplyFromResend(input,{...documents,scanner})).toBe(status);
    expect(await processRecordReplyFromResend(input,{...documents,scanner})).toBe(status);
    expect(scanner.scan).toHaveBeenCalledTimes(2);
    expect(messages.filter(m=>m.direction==="INBOUND")).toHaveLength(1);
    expect(audits.map(a=>a.action)).toEqual(["EMAIL_SENT","EMAIL_RECEIVED","RECORD_INBOUND_ATTACHMENTS_QUARANTINED","RECORD_INBOUND_ATTACHMENT_SCANNED"]);
    for (const call of [send,storage.upload,documents.download,listReceivedAttachments]) expect(call).toHaveBeenCalledOnce();
    const history=await listAuthorizedRecordMessageHistory(scope);
    expect(history.messages.at(-1)?.attachments?.[0]?.downloadAvailable).toBe(outcome==="CLEAN");
  },
);

it("requires the audience that actually cleared the private upload, including after a successful preflight",async()=>{
  const {messages,files,links,audits,storage}=setup();
  Object.assign(files[0]!,{scanStatus:"PENDING",ingestionMetadata:null});
  const verdict=await scanSponsorRecordUpload({
    ...scope,actorUserId,tenantKey:request.tenantKey,attachmentId:"file-a",selectedEmails:[billing,company],
  },storage,{
    providerId:"fixture",
    scan:async({requestId,bytes})=>({
      requestId,providerId:"fixture",checksumSha256:hash(bytes),outcome:"CLEAN" as const,
    }),
  });
  expect(verdict).toBe("CLEARED");
  expect(audits).toHaveLength(1);
  expect(JSON.stringify([audits,files[0]!.ingestionMetadata])).not.toMatch(/@example|file\.txt|communication\//);
  mocks.review.mockResolvedValueOnce({...scope,...request,kind:"REVIEWED",recipients:[{email:billing}]});
  await expect(reserveSponsorRecordDelivery({...request,selectedEmails:[billing]})).rejects.toMatchObject({code:"INVALID_INPUT"});
  expect(messages).toHaveLength(0);
  expect(links).toHaveLength(0);
  expect(await reserveSponsorRecordDelivery(request)).toMatchObject({kind:"RESERVED",created:true});
  expect(links).toHaveLength(2);
  expect(messages.every(row=>row.status==="DRAFT")).toBe(true);
  expect(storage.download).toHaveBeenCalledOnce();
});

it("does not count or audit a repeated provider receipt as a second acceptance",async()=>{
  const {messages,storage,audits}=setup();
  const sendWithDocuments=vi.fn().mockResolvedValue({provider:"resend",providerMessageId:sentId});
  const delivery={...await confirmFixture(),intent:"SEND" as const,transport:vi.fn(),documents:{storage,sendWithDocuments}};
  const counts={total:2,accepted:1,unclaimed:0,unresolved:1};
  expect(await deliverSponsorRecordBatch(request,delivery)).toEqual({kind:"CHECK_STATUS",...counts});
  expect(messages.map(m=>m.status)).toEqual(["SENT","QUEUED"]);
  expect(messages[1]!.providerMessageId).toBeNull();
  expect(audits).toHaveLength(1);
  expect(await deliverSponsorRecordBatch(request,delivery)).toEqual({kind:"STATUS_ONLY",...counts});
  expect(sendWithDocuments).toHaveBeenCalledTimes(2);
});

it.each(["timestamp","receipt","draft-receipt","thread"])("rejects inconsistent %s on inspection",async kind=>{
  const {messages}=setup();
  await reserveSponsorRecordDelivery(request);
  Object.assign(messages[0]!,{status:"SENT",sentAt:new Date(),providerMessageId:sentId});
  if(kind==="timestamp") messages[0]!.sentAt=new Date(NaN);
  if(kind==="receipt") messages[0]!.providerMessageId="   ";
  if(kind==="draft-receipt") messages[1]!.providerMessageId=receivedId;
  if(kind==="thread") messages[1]!.threadId="another-thread";
  await expect(inspectSponsorRecordBatch(request)).rejects.toMatchObject({code:"INVALID_INPUT"});
});

// Drive the real client through the server-only command, lookup, reservation,
// document fan-out and audit. Keep the actor, authorization, provider,
// private storage and database fixtures above. No application route or network.
const browserBinary=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(browserBinary))(
  "restores an interrupted profile command from the persisted attempts without a second dispatch",async()=>{
    const {messages,storage,audits,links}=setup();
    const transport=vi.fn();
    const sendWithDocuments=vi.fn()
      .mockResolvedValueOnce({provider:"resend",providerMessageId:sentId})
      .mockResolvedValueOnce({provider:"resend",providerMessageId:receivedId});
    const identity={tenantId:scope.tenantId,actorUserId};
    const namespace=sponsorRecoveryNamespace(identity,scope.targetId);
    const bundle=await build({bundle:true,write:false,platform:"browser",jsx:"automatic",
      alias:{"@":resolve(".")},define:{"process.env.NODE_ENV":'"production"'},
      stdin:{loader:"tsx",resolveDir:resolve("."),contents:`
        import {createRoot} from "react-dom/client";
        import {RecordAccessBoundary} from "@/components/admin/communication/shared/RecordMessageComposer";
        import {RecordDeliveryComposer} from "@/components/admin/communication/shared/RecordDeliveryComposer";
        createRoot(document.getElementById("root")).render(<RecordAccessBoundary>
          <RecordDeliveryComposer maxRecipients={25} documents={[{id:"file-a",filename:"file.txt",contentType:"text/plain",sizeBytes:3}]}
            loadRecipients={async()=>({ok:true,excludedCount:0,candidates:[
              {email:"billing@example.test",labels:["Rechnung"]},
              {email:"a-company@example.test",labels:["Firma"]}]})}
            recovery={{namespace:${JSON.stringify(namespace)},recover:window.lookup}}
            command={window.command}/>
        </RecordAccessBoundary>);
      `},
    });
    const browser=await chromium.launch({executablePath:browserBinary});
    try{
      const page=await browser.newPage({viewport:{width:390,height:844}});
      page.setDefaultTimeout(6000);
      const url="http://localhost:43584/";
      const errors:string[]=[];
      page.on("pageerror",e=>errors.push(e.message));
      await page.route("**/*",route=>{
        if(route.request().url()===url && route.request().isNavigationRequest())
          return route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><main id="root"></main></html>'});
        errors.push("Unexpected network request");
        return route.abort();
      });
      const actions:string[]=[];
      await page.exposeFunction("command",async (input:{action:string}&Record<string,unknown>)=>{
        actions.push(input.action);
        const result=await handleSponsorRecordCommand(identity,scope.targetId,input,
          {reviewKey,transport,documents:{storage,sendWithDocuments}});
        if(input.action==="SEND") throw Error("Lost acknowledgement");
        return result;
      });
      await page.exposeFunction("lookup",async (handle:Record<string,unknown>)=>{
        actions.push("RECOVER");
        if(Object.keys(handle).sort().join(",")!=="draftId,statusReceipt,total") throw Error("Unexpected recovery fields");
        return recoverSponsorRecordStatus(identity,scope.targetId,handle,reviewKey);
      });
      const mount=async()=>{
        await page.goto(url);
        await page.addScriptTag({content:bundle.outputFiles[0]!.text});
      };
      await mount();
      await page.getByRole("button",{name:"Nachricht verfassen"}).press("Enter");
      await page.getByRole("textbox",{name:"Nachricht",exact:true}).fill(request.bodyText);
      await page.getByRole("textbox",{name:"Betreff"}).fill(request.subject);
      for(const name of [/billing@example/,/a-company@example/,/file\.txt/])
        await page.getByRole("switch",{name}).press("Space");
      await page.getByRole("button",{name:"Nachricht prüfen"}).press("Enter");
      const review=page.getByRole("region",{name:"Versand prüfen"});
      await review.getByText("Einzelversand an 2 Adressen").waitFor();
      expect(await review.innerText()).toContain("file.txt");
      expect([messages,links,audits]).toEqual([[],[],[]]);
      expect(sendWithDocuments).not.toHaveBeenCalled();
      await review.getByRole("button",{name:"Nachricht jetzt senden"}).press("Enter");
      await review.getByText(/Versandstatus offen/).waitFor();
      expect(sendWithDocuments).toHaveBeenCalledTimes(2);
      expect(messages.map(row=>row.toAddresses)).toEqual([[company],[billing]]);
      expect(new Set(messages.map(row=>row.replyToAddress)).size).toBe(2);
      const reads=storage.download.mock.calls.length;
      await mount();
      const status=page.getByRole("region",{name:"Offener Versand"});
      await status.getByRole("button",{name:"Nur Status prüfen"}).press("Enter");
      await status.getByText(/Vom E-Mail-Dienst angenommen/).waitFor();
      expect(actions).toEqual(["PREVIEW","SEND","RECOVER"]);
      expect(storage.download).toHaveBeenCalledTimes(reads);
      expect(sendWithDocuments).toHaveBeenCalledTimes(2);
      expect(transport).not.toHaveBeenCalled();
      expect(links).toHaveLength(2);
      expect(audits).toHaveLength(2);
      await status.getByRole("button",{name:"Fertig"}).press("Enter");
      await page.getByRole("button",{name:"Nachricht verfassen"}).waitFor();
      expect(await page.evaluate(()=>sessionStorage.length)).toBe(0);
      expect(errors).toEqual([]);
    } finally {await browser.close()}
  },35_000,
);
