import { recordUploadScope } from "@/lib/communication/record-upload-scope";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { inspectRecordAttachmentFanout } from "@/lib/communication/record-attachment-fanout";
import { planRecordDelivery, requireRecordAttachmentIds } from "@/lib/communication/record-delivery-plan";

const scope={tenantId:"club-a",actorUserId:"actor-a",targetType:"SPONSOR_ORGANISATION" as const,targetId:"sponsor-a"};
const plan=planRecordDelivery({...scope,idempotencyKey:"synthetic-request-key",subject:"Fixture",bodyText:"Test",formattedFrom:"Club <club@example.test>",recipients:["a@example.test","b@example.test"]});
const ids=["attachment-b","attachment-a"];
const checksumSha256=createHash("sha256").update("pdf!").digest("hex");
function row(id:string, sortOrder:number, reserved=false) {
  return {
    id,tenantId:scope.tenantId,createdByUserId:scope.actorUserId,sourceType:"UPLOAD",
    storageKey:"communication/club-a/"+id+"/file.pdf",sanitizedFilename:"file.pdf",contentType:"application/pdf",
    ingestionMetadata:recordUploadScope(scope,plan.attempts.map(a=>a.email),{
      id,sanitizedFilename:"file.pdf",contentType:"application/pdf",sizeBytes:4,checksumSha256,
    }),
    sizeBytes:4,checksumSha256,lifecycleStatus:"READY",scanStatus:"CLEAN",
    _count:{communicationCenterMessageLinks:0,platformCommunicationLinks:0,personalSignatureAssetLinks:0,clubMeldungLinks:0},
    messageLinks:reserved?plan.attempts.map(attempt=>({tenantId:scope.tenantId,messageId:attempt.id,sortOrder,
      message:{tenantId:scope.tenantId,createdByUserId:scope.actorUserId,direction:"OUTBOUND",channel:"EMAIL",provider:"resend",toAddresses:[attempt.email],
        thread:{tenantId:scope.tenantId,targetType:scope.targetType,targetId:scope.targetId}}})):[],
  };
}
function fixture(rows:unknown[]){
  const findMany=vi.fn().mockResolvedValue(rows);
  const tx={communicationAttachment:{findMany}} as unknown as Prisma.TransactionClient;
  return {tx,findMany};
}
describe("record-native immutable attachment fan-out",()=>{
  it("rejects malformed, repeated or more than ten ids before querying",()=>{
    for(const values of [["a","a"],["../a"],[""],Array.from({length:11},(_,i)=>"file"+i)]) {
      expect(()=>requireRecordAttachmentIds(values)).toThrow();
    }
  });
  it.each(["sponsor","audience","removed","added","filename","content","scope","source","unbound","extra"])(
    "never accepts an upload scanned for another context (%s)",async change=>{
      const file=row(ids[0]!,0);
      const current={...scope};
      const candidates=structuredClone(plan);
      if(change==="sponsor") current.targetId="sponsor-b";
      if(change==="audience") candidates.attempts[1]!.email="other@example.test";
      if(change==="removed") candidates.attempts.pop();
      if(change==="added") candidates.attempts.push({id:plan.batchPrefix+"02",email:"c@example.test"});
      if(change==="filename"){
        file.sanitizedFilename="other.pdf";
        file.storageKey=file.storageKey.replace("file.pdf","other.pdf");
      }
      if(change==="content") file.checksumSha256="a".repeat(64);
      if(change==="scope") file.ingestionMetadata=recordUploadScope({...scope,tenantId:"club-b"},plan.attempts.map(a=>a.email),file);
      if(change==="source") file.sourceType="WORKSPACE_DOCUMENT_VERSION";
      if(change==="unbound") Object.assign(file,{ingestionMetadata:null});
      if(change==="extra") Object.assign(file.ingestionMetadata,{extra:"field"});
      const {tx}=fixture([file]);
      await expect(inspectRecordAttachmentFanout(tx,current,candidates,[file.id],"NEW")).rejects.toMatchObject({code:"INVALID_INPUT"});
    });
  it("skips any attachment query for a text-only record message",async()=>{
    const {tx,findMany}=fixture([]);
    expect(await inspectRecordAttachmentFanout(tx,scope,plan,[],"NEW")).toEqual({linksToCreate:[]});
    expect(findMany).not.toHaveBeenCalled();
  });
  it("uses one bounded scoped query, preserves requested sort order and plans every recipient link",async()=>{
    const {tx,findMany}=fixture([row(ids[1],1),row(ids[0],0)]);
    const result=await inspectRecordAttachmentFanout(tx,scope,plan,ids,"NEW");
    expect(findMany).toHaveBeenCalledOnce();
    expect(findMany.mock.calls[0]![0]).toMatchObject({where:{tenantId:"club-a",id:{in:ids}},take:3,
      select:{messageLinks:{take:26},_count:{select:{clubMeldungLinks:true,personalSignatureAssetLinks:true}}}});
    expect(findMany.mock.calls[0]![0].select.messageLinks.where).toBeUndefined();
    expect(result.linksToCreate).toEqual(ids.flatMap((attachmentId,sortOrder)=>plan.attempts.map(attempt=>({tenantId:scope.tenantId,
      messageId:attempt.id,attachmentId,sortOrder}))));
    expect(JSON.stringify(result)).not.toContain("storageKey");
  });
  it("accepts only the complete existing fan-out for a replay; never appends links",async()=>{
    const {tx}=fixture([row(ids[0],0,true),row(ids[1],1,true)]);
    expect(await inspectRecordAttachmentFanout(tx,scope,plan,ids,"RESERVED")).toEqual({linksToCreate:[]});
    await expect(inspectRecordAttachmentFanout(tx,scope,plan,ids,"NEW")).rejects.toMatchObject({code:"INVALID_INPUT"});
  });
  it.each(["foreign","ownerless","wrong-uploader","inbound","signature","generated","staged","pending","quarantined","invalid-hash","invalid-object","center","platform","signature-link","club-message","unrelated-link","total-limit"] as const)(
    "rejects %s attachment before any fan-out",async kind=>{
      const first=row(ids[0],0),bad=row(ids[1],1);
      if(kind==="foreign")bad.tenantId="club-b";
      if(kind==="ownerless")bad.createdByUserId=null as unknown as string;
      if(kind==="wrong-uploader")bad.createdByUserId="actor-b";
      if(kind==="inbound")bad.sourceType="INBOUND";
      if(kind==="signature")bad.sourceType="PERSONAL_SIGNATURE";
      if(kind==="generated")bad.sourceType="GENERATED_DOCUMENT";
      if(kind==="staged")bad.lifecycleStatus="STAGED";
      if(kind==="pending")bad.scanStatus="PENDING";
      if(kind==="quarantined")bad.scanStatus="QUARANTINED";
      if(kind==="invalid-hash")bad.checksumSha256="invalid";
      if(kind==="invalid-object")bad.storageKey=first.storageKey;
      if(kind==="center")bad._count.communicationCenterMessageLinks=1;
      if(kind==="platform")bad._count.platformCommunicationLinks=1;
      if(kind==="signature-link")bad._count.personalSignatureAssetLinks=1;
      if(kind==="club-message")bad._count.clubMeldungLinks=1;
      if(kind==="unrelated-link")bad.messageLinks=row(ids[1],1,true).messageLinks;
      const records=[first,bad];
      const selected=[...ids];
      if(kind==="total-limit"){first.sizeBytes=10*1024*1024;bad.sizeBytes=10*1024*1024;records.push(row("third",2));selected.push("third")}
      const {tx}=fixture(records);
      await expect(inspectRecordAttachmentFanout(tx,scope,plan,selected,"NEW")).rejects.toMatchObject({code:"INVALID_INPUT"});
    });
  it.each(["incomplete","duplicate","foreign-link","foreign-message","wrong-actor","wrong-channel","wrong-recipient","wrong-target","wrong-thread-tenant","changed-order","other-attempt"] as const)(
    "refuses %s replay, never partial reuse",async kind=>{
      const first=row(ids[0],0,true),bad=row(ids[1],1,true);
      const link=bad.messageLinks[0]!;
      if(kind==="incomplete")bad.messageLinks.pop();
      if(kind==="duplicate")bad.messageLinks[1]=link;
      if(kind==="foreign-link")link.tenantId="club-b";
      if(kind==="foreign-message")link.message.tenantId="club-b";
      if(kind==="wrong-actor")link.message.createdByUserId="other";
      if(kind==="wrong-channel")link.message.channel="SCE";
      if(kind==="wrong-recipient")link.message.toAddresses=["wrong@example.test"];
      if(kind==="wrong-target")link.message.thread.targetId="other";
      if(kind==="wrong-thread-tenant")link.message.thread.tenantId="club-b";
      if(kind==="changed-order")link.sortOrder=0;
      if(kind==="other-attempt")link.messageId="other-id";
      const {tx}=fixture([first,bad]);
      await expect(inspectRecordAttachmentFanout(tx,scope,plan,ids,"RESERVED")).rejects.toMatchObject({code:"INVALID_INPUT"});
    });
  it("refuses a private reply token even when the attachment path matches",async()=>{
    const file=row(ids[0],0);
    file.sanitizedFilename="sce2-"+"a".repeat(48)+".pdf";
    file.storageKey="communication/club-a/"+file.id+"/"+file.sanitizedFilename;
    const {tx}=fixture([file]);
    await expect(inspectRecordAttachmentFanout(tx,scope,plan,[file.id],"NEW")).rejects.toMatchObject({code:"INVALID_INPUT"});
  });
  it("rejects missing rows even if another selected file is valid",async()=>{
    const {tx}=fixture([row(ids[0],0)]);
    await expect(inspectRecordAttachmentFanout(tx,scope,plan,ids,"NEW")).rejects.toMatchObject({code:"INVALID_INPUT"});
  });
});
