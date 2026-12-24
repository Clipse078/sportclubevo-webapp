import {readRecordDocumentProgress} from '@/lib/communication/record-inbound-attachment-preparation';
import {recordInboundIdentity,recordInboundAttachmentId} from "@/lib/communication/record-inbound-identity";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import type {NormalizedInboundEmail} from "@/lib/communication/inbound-email-types";
import {prepareVerifiedRecordInboundAttachments} from "@/lib/communication/record-inbound-attachment-preparation";
const mocks=vi.hoisted(()=>({resolve:vi.fn(),find:vi.fn(),list:vi.fn(),download:vi.fn(),prepare:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{communicationMessage:{findFirst:mocks.find}}}));
vi.mock("@/lib/communication/recipient-reply-capability",()=>({resolveRecipientReplyThread:mocks.resolve}));
vi.mock("@/lib/communication/providers/resend/received-record-attachments",async original=>{
  const mod=await original<typeof import("@/lib/communication/providers/resend/received-record-attachments")>();
  return {...mod,prepareReceivedRecordAttachmentBytes:mocks.prepare};
});
const receipt={tenantId:"tenant-a",threadId:"thread-a",messageId:"message-a"};
const thread={id:receipt.threadId,tenantId:receipt.tenantId,targetType:"SPONSOR_ORGANISATION",targetId:"sponsor-a"};
const address="reply+sce2-"+"a".repeat(48)+"@reply.example.com";
const email:NormalizedInboundEmail={provider:"resend",providerMessageId:"11111111-1111-4111-8111-111111111111",providerEventId:"evt-a",
  fromAddress:"sponsor@example.com",toAddresses:[address],ccAddresses:[],bccAddresses:[],
  subject:"  Re: Sponsoring ",bodyText:"Here is the document",bodyHtml:null,messageIdHeader:null,inReplyTo:null,references:null,receivedAt:new Date(),
  attachments:[{id:"22222222-2222-4222-8222-222222222222",filename:"file.txt",contentType:"text/plain",contentId:null,contentDisposition:"attachment",size:4}],
  recordReplyEvidence:"RESEND_DMARC_BOUND"};
receipt.messageId=recordInboundIdentity(receipt,address,email.fromAddress!,email.providerMessageId);
const row={tenantId:receipt.tenantId,threadId:receipt.threadId,providerEventId:"evt-original",attachments:email.attachments,
  subject:"Re: Sponsoring",bodyText:email.bodyText,bodyHtml:null,thread,attachmentLinks:[]};
const args={receipt,email,listReceivedAttachments:mocks.list,download:mocks.download};
beforeEach(()=>{
  vi.resetAllMocks();vi.stubEnv("EMAIL_INBOUND_DOMAIN","reply.example.com");
  mocks.resolve.mockResolvedValue(thread);mocks.find.mockResolvedValue(row);
  mocks.list.mockResolvedValue({object:"list",has_more:false,data:[]});
  mocks.prepare.mockResolvedValue({kind:"PREPARED",files:[]});
});
afterEach(()=>vi.unstubAllEnvs());
it("binds a verified accepted parent and persisted inbound scope prior to any provider request",async()=>{
  expect(await prepareVerifiedRecordInboundAttachments(args)).toEqual({kind:"PREPARED",files:[],targetId:"sponsor-a"});
  expect(mocks.resolve).toHaveBeenCalledWith({address,fromAddress:"sponsor@example.com",provider:"resend"});
  expect(mocks.find.mock.calls[0]![0].where).toEqual({id:receipt.messageId,tenantId:"tenant-a",threadId:"thread-a",
    thread:{tenantId:"tenant-a",targetType:"SPONSOR_ORGANISATION",targetId:"sponsor-a",tenant:{status:"ACTIVE"}},provider:"resend",providerMessageId:email.providerMessageId,
    direction:"INBOUND",channel:"EMAIL",status:"RECEIVED",fromAddress:email.fromAddress});
  expect(mocks.list).toHaveBeenCalledWith(email.providerMessageId);
  expect(mocks.prepare).toHaveBeenCalledWith({emailId:email.providerMessageId,persistedVerifiedMetadata:row.attachments,
    providerList:{object:"list",has_more:false,data:[]},download:mocks.download});
});
it.each([
  {...email,recordReplyEvidence:undefined},
  {...email,providerMessageId:"../foreign"},
  {...email,providerEventId:null},
  {...email,ccAddresses:["third@example.com"]},
  {...email,bccAddresses:["third@example.com"]},
  {...email,toAddresses:["reply+old-token@reply.example.com"]},
])("rejects missing verified inbound evidence before lookup",async invalid=>{
  expect(await prepareVerifiedRecordInboundAttachments({...args,email:invalid})).toEqual({kind:"UNAVAILABLE"});
  expect(mocks.resolve).not.toHaveBeenCalled();
  expect(mocks.list).not.toHaveBeenCalled();
});
it.each([null,{...thread,tenantId:"tenant-b"},{...thread,id:"different-thread"}])("rejects mismatched accepted parent",async parent=>{
  mocks.resolve.mockResolvedValue(parent);
  expect(await prepareVerifiedRecordInboundAttachments(args)).toEqual({kind:"UNAVAILABLE"});
  expect(mocks.find).not.toHaveBeenCalled();expect(mocks.list).not.toHaveBeenCalled();
});
it.each([
  null,{...row,tenantId:"tenant-b"},{...row,thread:{...thread,targetId:"different-sponsor"}},
  {...row,providerEventId:null},{...row,bodyText:"changed"},{...row,attachmentLinks:[{id:"already imported"}]},
  {...row,attachments:[{...email.attachments![0],id:"different-id"}]},
])("rejects persisted mismatch or prior links before remote list",async invalid=>{
  mocks.find.mockResolvedValue(invalid);
  expect(await prepareVerifiedRecordInboundAttachments(args)).toEqual({kind:"UNAVAILABLE"});
  expect(mocks.list).not.toHaveBeenCalled();
  expect(mocks.prepare).not.toHaveBeenCalled();
});
it("provider list failure does not produce partial files",async()=>{
  mocks.list.mockRejectedValueOnce(new Error("provider unavailable"));
  expect(await prepareVerifiedRecordInboundAttachments(args)).toEqual({kind:"RETRY"});
  expect(mocks.prepare).not.toHaveBeenCalled();
});

it("rejects a different recipient capability in the same sponsor thread before opening storage",async()=>{
  const changed={...email,toAddresses:[address.replace("aaaa","bbbb")]};
  expect(await prepareVerifiedRecordInboundAttachments({...args,email:changed})).toEqual({kind:"UNAVAILABLE"});
  expect(mocks.resolve).not.toHaveBeenCalled();
  expect(mocks.list).not.toHaveBeenCalled();
});

it("requires an exact ordered set of inbound links before resuming a scan",async()=>{
  const id=recordInboundAttachmentId(receipt,email.providerMessageId,email.attachments![0]!.id);
  const attachment={id,tenantId:receipt.tenantId,sourceType:"INBOUND",lifecycleStatus:"QUARANTINED",scanStatus:"PENDING"};
  const link={attachmentId:id,tenantId:receipt.tenantId,sortOrder:0,attachment};
  expect(await readRecordDocumentProgress(args)).toEqual({kind:"UNLINKED"});
  for(const links of [[link,link],[{...link,sortOrder:1}],[{...link,tenantId:"foreign"}],[{...link,attachmentId:"wrong"}],
      ...[{id:"foreign"},{sourceType:"UPLOAD"},{tenantId:"other"},{lifecycleStatus:"READY"},{scanStatus:"CLEAN"}]
        .map(change=>[{...link,attachment:{...attachment,...change}}])]){
    mocks.find.mockResolvedValueOnce({...row,attachmentLinks:links});
    expect(await readRecordDocumentProgress(args)).toBeNull();
  }
  mocks.find.mockResolvedValue({...row,attachmentLinks:[link]});
  expect(await readRecordDocumentProgress(args)).toEqual({kind:"LINKED",sponsorId:thread.targetId,pending:[id],blocked:0});
  expect(mocks.list).not.toHaveBeenCalled();
});

it("a late provider list cannot start a file read after the lookup expires",async()=>{
  vi.useFakeTimers();
  try{
    let finish!:()=>void;
    mocks.list.mockImplementationOnce(()=>new Promise(resolve=>{
      finish=()=>resolve({object:"list",has_more:false,data:[]});
    }));
    const result=prepareVerifiedRecordInboundAttachments(args);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await result).toEqual({kind:"RETRY"});
    finish();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.prepare).not.toHaveBeenCalled();
    expect(mocks.download).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  } finally {vi.useRealTimers()}
});
