import { createHash } from "node:crypto";
import {beforeEach,expect,it,vi} from "vitest";
import {importVerifiedRecordInboundAttachments} from "@/lib/communication/record-inbound-attachment-import";
import type {VerifiedRecordInboundAttachmentInput} from "@/lib/communication/record-inbound-attachment-preparation";

const mocks=vi.hoisted(()=>({
  transaction:vi.fn(),prepare:vi.fn(),context:vi.fn(),createMany:vi.fn(),findMany:vi.fn(),
  updateMany:vi.fn(),links:vi.fn(),audit:vi.fn(),upload:vi.fn(),download:vi.fn(),delete:vi.fn(),
}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:mocks.transaction}}));
vi.mock("@/lib/communication/record-inbound-attachment-preparation",()=>({
  prepareVerifiedRecordInboundAttachments:mocks.prepare,
  readVerifiedRecordInboundAttachmentContext:mocks.context,
}));
const digest=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const fixtureFile=(id:string,name:string,text:string)=>{
  const buffer=new TextEncoder().encode(text);
  return {providerAttachmentId:id,originalFilename:name,sanitizedFilename:name,contentType:"text/plain" as const,
    sizeBytes:buffer.length,checksumSha256:digest(buffer),buffer};
};
const files=[fixtureFile("11111111-1111-4111-8111-111111111111","first.txt","first"),fixtureFile("22222222-2222-4222-8222-222222222222","second.txt","second")];
const receipt={tenantId:"tenant-a",threadId:"thread-a",messageId:"message-a"};
const scope={targetId:"sponsor-a",metadata:[]};
const input:VerifiedRecordInboundAttachmentInput={receipt,email:{
  provider:"resend",providerMessageId:"33333333-3333-4333-8333-333333333333",providerEventId:"event-a",
  fromAddress:"sponsor@example.com",toAddresses:["reply@example.com"],ccAddresses:[],bccAddresses:[],subject:"Reply",bodyText:"Files",
  bodyHtml:null,messageIdHeader:null,inReplyTo:null,references:null,receivedAt:new Date(),attachments:null,recordReplyEvidence:"RESEND_DMARC_BOUND",
},listReceivedAttachments:vi.fn(),download:vi.fn()};
const args={...input,storage:{upload:mocks.upload,download:mocks.download,delete:mocks.delete}};

type AttachmentFixture = {
  id:string; tenantId:string; storageKey:string; sourceType:string; lifecycleStatus:string; scanStatus:string;
  createdByUserId:string|null; checksumSha256:string; ingestionMetadata:{inboundMessageId:string;providerMessageId:string};
  _count:{messageLinks:number;platformCommunicationLinks:number;communicationCenterMessageLinks:number;personalSignatureAssetLinks:number;clubMeldungLinks:number};
};
let rows:AttachmentFixture[];
let links:{tenantId:string;messageId:string;attachmentId:string;sortOrder:number}[];
let audits:Record<string,unknown>[];
let objects:Map<string,Uint8Array>;
const tx={
  communicationAttachment:{createMany:mocks.createMany,findMany:mocks.findMany,updateMany:mocks.updateMany},
  communicationMessageAttachment:{createMany:mocks.links},auditLog:{create:mocks.audit},
};
beforeEach(()=>{
  vi.resetAllMocks();rows=[];links=[];audits=[];objects=new Map();
  mocks.prepare.mockResolvedValue({kind:"PREPARED",targetId:scope.targetId,files});
  mocks.context.mockImplementation(async()=>links.length?null:scope);
  mocks.transaction.mockImplementation(async callback=>{
    const snapshot=structuredClone({rows,links,audits});
    try{return await callback(tx)}catch(error){({rows,links,audits}=snapshot);throw error}
  });
  mocks.createMany.mockImplementation(async({data})=>{
    let count=0;
    for(const file of data)if(!rows.some(row=>row.id===file.id||row.storageKey===file.storageKey)){
      rows.push({...file,sourceDocumentId:null,sourceDocumentVersionId:null,_count:{
        messageLinks:0,platformCommunicationLinks:0,communicationCenterMessageLinks:0,personalSignatureAssetLinks:0,clubMeldungLinks:0,
      }});count++;
    }
    return {count};
  });
  mocks.findMany.mockImplementation(async({where})=>rows.filter(row=>row.tenantId===where.tenantId&&where.id.in.includes(row.id)));
  mocks.updateMany.mockImplementation(async({where,data})=>{
    let count=0;for(const row of rows)if(row.tenantId===where.tenantId&&where.id.in.includes(row.id)&&row.lifecycleStatus===where.lifecycleStatus&&row.scanStatus===where.scanStatus&&row.sourceType===where.sourceType){Object.assign(row,data);count++}return {count};
  });
  mocks.links.mockImplementation(async({data})=>{links.push(...data);return {count:data.length}});
  mocks.audit.mockImplementation(async({data})=>{audits.push(data);return {id:"audit-id"}});
  mocks.upload.mockImplementation(async({storageKey,buffer})=>{
    if(objects.has(storageKey))throw new Error("immutable exists");
    objects.set(storageKey,buffer);
    return {storageKey,sizeBytes:buffer.byteLength,checksumSha256:digest(buffer)};
  });
  mocks.download.mockImplementation(async({storageKey,contentType})=>{
    const bytes=objects.get(storageKey);
    if(!bytes)throw new Error("not found");
    return {stream:new ReadableStream({start(c){c.enqueue(bytes);c.close()}}),sizeBytes:bytes.length,contentType};
  });
});

it("reserves all bytes before storage and links only quarantined files in original order, with atomic status-only audit",async()=>{
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"QUARANTINED",count:2});
  expect(mocks.transaction).toHaveBeenCalledTimes(2);
  expect(mocks.transaction.mock.calls.every(call=>call[1].isolationLevel==="Serializable")).toBe(true);
  expect(rows.map(r=>[r.tenantId,r.sourceType,r.lifecycleStatus,r.scanStatus,r.createdByUserId])).toEqual(Array(2).fill(["tenant-a","INBOUND","QUARANTINED","PENDING",null]));
  expect(links).toEqual(rows.map((r,sortOrder)=>({tenantId:"tenant-a",messageId:"message-a",attachmentId:r.id,sortOrder})));
  expect(mocks.createMany.mock.invocationCallOrder[0]).toBeLessThan(mocks.upload.mock.invocationCallOrder[0]);
  expect(mocks.upload.mock.invocationCallOrder.at(-1)!).toBeLessThan(mocks.links.mock.invocationCallOrder[0]);
  expect(mocks.context).toHaveBeenCalledWith(args,tx);
  expect(audits).toEqual([expect.objectContaining({tenantId:"tenant-a",actorUserId:null,entityId:"message-a",action:"RECORD_INBOUND_ATTACHMENTS_QUARANTINED",
    afterJson:{count:2,lifecycleStatus:"QUARANTINED",scanStatus:"PENDING"}})]);
  expect(JSON.stringify(audits)).not.toMatch(/first.txt|second.txt|sponsor@example|communication\/tenant-a/);
  expect(mocks.delete).not.toHaveBeenCalled();
});

it("skips all writes for no files or unverified preparation",async()=>{
  mocks.prepare.mockResolvedValueOnce({kind:"UNAVAILABLE"}).mockResolvedValueOnce({kind:"PREPARED",files:[],targetId:scope.targetId});
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"UNAVAILABLE"});
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"NO_FILES"});
  expect(mocks.transaction).not.toHaveBeenCalled();expect(mocks.upload).not.toHaveBeenCalled();
});

it.each([null,{...scope,targetId:"foreign-sponsor"}])("rejects changed sponsor before reservation",async context=>{
  mocks.context.mockResolvedValueOnce(context);
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"UNAVAILABLE"});
  expect(mocks.createMany).not.toHaveBeenCalled();expect(mocks.upload).not.toHaveBeenCalled();
});

it("recovers a partial immutable upload without deleting or changing the first object",async()=>{
  mocks.upload.mockImplementationOnce(async ({storageKey,buffer})=>{
    objects.set(storageKey,buffer);return {storageKey,sizeBytes:buffer.byteLength,checksumSha256:digest(buffer)};
  }).mockRejectedValueOnce(new Error("temporary storage failure"));
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"RETRY"});
  expect(rows).toHaveLength(2);expect(rows.every(row=>row.lifecycleStatus==="STAGED")).toBe(true);
  expect(objects.size).toBe(1);expect(links).toHaveLength(0);expect(audits).toHaveLength(0);
  const reservedIds=rows.map(r=>r.id);
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"QUARANTINED",count:2});
  expect(rows.map(r=>r.id)).toEqual(reservedIds);expect(objects.size).toBe(2);
  expect(mocks.download).toHaveBeenCalledWith(expect.objectContaining({storageKey:rows[0].storageKey}));
  expect(mocks.delete).not.toHaveBeenCalled();
});

it("rejects mismatched existing immutable bytes without publishing any files",async()=>{
  mocks.upload.mockImplementationOnce(async({storageKey,buffer})=>{
    objects.set(storageKey,new Uint8Array(buffer.length).fill(42));throw new Error("ambiguous prior write");
  });
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"RETRY"});
  expect(rows.every(r=>r.lifecycleStatus==="STAGED")).toBe(true);expect(links).toHaveLength(0);
  expect(mocks.delete).not.toHaveBeenCalled();expect(mocks.upload).toHaveBeenCalledTimes(1);
});

it("rejects incorrect returned storage identity before linking",async()=>{
  mocks.upload.mockResolvedValueOnce({storageKey:"foreign/key",sizeBytes:files[0].sizeBytes,checksumSha256:files[0].checksumSha256});
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"RETRY"});
  expect(mocks.links).not.toHaveBeenCalled();expect(mocks.delete).not.toHaveBeenCalled();
});

it.each(["tenant","checksum","foreign-link","state","metadata"])("fails closed on %s reservation collision",async kind=>{
  mocks.upload.mockRejectedValueOnce(new Error("retry later"));
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"RETRY"});
  const row=rows[0];
  if(kind==="tenant")row.tenantId="tenant-b";
  if(kind==="checksum")row.checksumSha256="corrupt";
  if(kind==="foreign-link")row._count.platformCommunicationLinks=1;
  if(kind==="state")row.lifecycleStatus="READY";
  if(kind==="metadata")row.ingestionMetadata.inboundMessageId="other-message";
  const previous=mocks.upload.mock.calls.length;
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"UNAVAILABLE"});
  expect(mocks.upload).toHaveBeenCalledTimes(previous);expect(links).toHaveLength(0);
});

it("rechecks scope following the external upload and keeps all files inaccessible when the message changes",async()=>{
  mocks.context.mockResolvedValueOnce(scope).mockResolvedValueOnce(null);
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"UNAVAILABLE"});
  expect(rows.every(r=>r.lifecycleStatus==="STAGED")).toBe(true);expect(links).toHaveLength(0);
  expect(objects.size).toBe(2);expect(mocks.delete).not.toHaveBeenCalled();
});

it("rolls back all links and quarantine states when the audit write fails, then recovers on replay",async()=>{
  mocks.audit.mockRejectedValueOnce(new Error("audit offline"));
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"RETRY"});
  expect(rows.every(r=>r.lifecycleStatus==="STAGED")).toBe(true);
  expect(links).toHaveLength(0);expect(audits).toHaveLength(0);expect(objects.size).toBe(2);
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"QUARANTINED",count:2});
  expect(rows).toHaveLength(2);expect(links).toHaveLength(2);expect(audits).toHaveLength(1);
  expect(mocks.delete).not.toHaveBeenCalled();
});

it("a replay with existing links cannot overwrite the accepted batch",async()=>{
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"QUARANTINED",count:2});
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"UNAVAILABLE"});
  expect(mocks.upload).toHaveBeenCalledTimes(2);expect(audits).toHaveLength(1);expect(links).toHaveLength(2);
});

it("stops a stalled immutable recovery read without linking, deleting or auditing partial content",async()=>{
  vi.useFakeTimers();
  try{
    const cancel=vi.fn();
    const stream=new ReadableStream<Uint8Array>({start(c){c.enqueue(files[0].buffer)},cancel});
    mocks.upload.mockRejectedValueOnce(new Error("lost response"));
    mocks.download.mockResolvedValueOnce({sizeBytes:files[0].sizeBytes,contentType:"text/plain",stream});
    const result=importVerifiedRecordInboundAttachments(args);
    await vi.advanceTimersByTimeAsync(15_001);
    expect(await result).toEqual({kind:"RETRY"});
    expect(cancel).toHaveBeenCalledOnce();
    expect(stream.locked).toBe(false);
    expect(rows.map(row=>row.lifecycleStatus)).toEqual(["STAGED","STAGED"]);
    expect(links).toHaveLength(0);
    expect(audits).toHaveLength(0);
    expect(mocks.delete).not.toHaveBeenCalled();
  }finally{vi.useRealTimers()}
});

it("leaves a timed-out write staged, ignores late success and recovers on verified replay",async()=>{
  vi.useFakeTimers();
  try {
    let finish!: () => void;
    mocks.upload.mockImplementationOnce(({storageKey,buffer})=>new Promise(resolve=>{
      finish=()=>{
        objects.set(storageKey,buffer);
        resolve({storageKey,sizeBytes:buffer.byteLength,checksumSha256:digest(buffer)});
      };
    }));
    const result=importVerifiedRecordInboundAttachments(args);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await result).toEqual({kind:"RETRY"});
    finish();
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.download).not.toHaveBeenCalled();
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(rows.map(row=>row.lifecycleStatus)).toEqual(["STAGED","STAGED"]);
    expect([links.length,audits.length]).toEqual([0,0]);
    expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"QUARANTINED",count:2});
    expect(mocks.download).toHaveBeenCalledOnce();
    expect([links.length,audits.length]).toEqual([2,1]);
    expect(mocks.delete).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  } finally {vi.useRealTimers()}
});

it("shares the remaining file budget with a delayed recovery open and cancels its late stream",async()=>{
  vi.useFakeTimers();
  try {
    const cancel=vi.fn();
    let open!:()=>void;
    mocks.upload.mockImplementationOnce(()=>new Promise((_,reject)=>setTimeout(()=>reject(new Error("lost response")),14_000)));
    mocks.download.mockImplementationOnce(()=>new Promise(resolve=>{
      open=()=>resolve({sizeBytes:files[0].sizeBytes,contentType:"text/plain",stream:new ReadableStream({cancel})});
    }));
    const result=importVerifiedRecordInboundAttachments(args);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await result).toEqual({kind:"RETRY"});
    open();
    await vi.advanceTimersByTimeAsync(1);
    expect(cancel).toHaveBeenCalledOnce();
    expect(mocks.upload).toHaveBeenCalledOnce();
    expect([links.length,audits.length]).toEqual([0,0]);
    expect(vi.getTimerCount()).toBe(0);
  } finally {vi.useRealTimers()}
});

it("rejects a mismatched recovery MIME before reading even identical bytes",async()=>{
  const cancel=vi.fn();
  mocks.upload.mockRejectedValueOnce(new Error("lost response"));
  mocks.download.mockResolvedValueOnce({sizeBytes:files[0].sizeBytes,contentType:"application/pdf",
    stream:new ReadableStream({start(c){c.enqueue(files[0].buffer)},cancel})});
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"RETRY"});
  expect(cancel).toHaveBeenCalledOnce();
  expect([links.length,audits.length]).toEqual([0,0]);
});

it("caps cumulative storage waits at thirty seconds and does not start the next upload",async()=>{
  vi.useFakeTimers();
  try {
    const batch=[...files,fixtureFile("33333333-3333-4333-8333-333333333333","third.txt","third"),
      fixtureFile("44444444-4444-4444-8444-444444444444","fourth.txt","fourth")];
    mocks.prepare.mockResolvedValueOnce({kind:"PREPARED",targetId:scope.targetId,files:batch});
    mocks.upload.mockImplementation(({storageKey,buffer})=>new Promise(resolve=>setTimeout(()=>
      resolve({storageKey,sizeBytes:buffer.length,checksumSha256:digest(buffer)}),11_000)));
    const result=importVerifiedRecordInboundAttachments(args);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await result).toEqual({kind:"RETRY"});
    await vi.advanceTimersByTimeAsync(4_000);
    expect(mocks.upload).toHaveBeenCalledTimes(3);
    expect([links.length,audits.length]).toEqual([0,0]);
    expect(rows.every(row=>row.lifecycleStatus==="STAGED")).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  } finally {vi.useRealTimers()}
});

it("pins the verified receipt and provider message before the first asynchronous lookup",async()=>{
  const original={...args,receipt:{...receipt},email:structuredClone(input.email)};
  const result=importVerifiedRecordInboundAttachments(original);
  original.receipt.messageId="changed";
  original.receipt.tenantId="other";
  original.email.providerMessageId="different";
  expect(await result).toEqual({kind:"QUARANTINED",count:2});
  expect(links.every(link=>link.messageId===receipt.messageId&&link.tenantId===receipt.tenantId)).toBe(true);
  expect(rows.every(row=>row.ingestionMetadata.providerMessageId===input.email.providerMessageId)).toBe(true);
});

it("passes a temporary manifest interruption back without reserving or storing files",async()=>{
  mocks.prepare.mockResolvedValueOnce({kind:"RETRY"});
  expect(await importVerifiedRecordInboundAttachments(args)).toEqual({kind:"RETRY"});
  expect(mocks.transaction).not.toHaveBeenCalled();
  expect(mocks.upload).not.toHaveBeenCalled();
});
