import { describe, expect, it } from "vitest";
import { matchReservedRecordDelivery, planRecordDelivery } from "@/lib/communication/record-delivery-plan";
const base={tenantId:"club-a",targetType:"SPONSOR_ORGANISATION" as const,targetId:"sponsor-a",actorUserId:"actor-a",
  idempotencyKey:"client-request-id-123",subject:"Question",bodyText:"Hello",formattedFrom:"Club <club@example.com>",
  recipients:["b@example.com","a@example.com"]};
const plan=planRecordDelivery(base);
const reserved=plan.attempts.map(attempt=>({id:attempt.id,direction:"OUTBOUND",channel:"EMAIL",status:"DRAFT",createdByUserId:base.actorUserId,subject:base.subject,bodyText:base.bodyText,fromAddress:base.formattedFrom,toAddresses:[attempt.email],provider:"resend",attachmentLinks:[]}));

describe("immutable record delivery plan",()=>{
  it("normalizes, deduplicates and orders recipients, with one distinct provider idempotency key per attempt",()=>{
    const reordered=planRecordDelivery({...base,recipients:["A@example.com","b@example.com","a@example.com"]});
    expect(reordered).toEqual(plan);
    expect(plan.attempts.map(attempt=>attempt.email)).toEqual(["a@example.com","b@example.com"]);
    expect(new Set(plan.attempts.map(attempt=>attempt.id)).size).toBe(2);
    expect(plan.attempts[0]!.id.length).toBeLessThan(256);
    expect(plan.batchPrefix).not.toContain(base.actorUserId);
  });
  it("isolates the same action key by tenant, actor and record",()=>{
    for(const patch of [{tenantId:"club-b"},{targetId:"sponsor-b"},{actorUserId:"actor-b"},{targetType:"REGISTRATION" as const},{idempotencyKey:"another-request-key"}]){
      expect(planRecordDelivery({...base,...patch}).batchPrefix).not.toBe(plan.batchPrefix);
    }
  });
  it("rejects partial or changed payloads under the same key",()=>{
    expect(matchReservedRecordDelivery(plan,base.actorUserId,[]).kind).toBe("NOT_RESERVED");
    expect(matchReservedRecordDelivery(plan,base.actorUserId,reserved).kind).toBe("RESERVED");
    expect(matchReservedRecordDelivery(plan,base.actorUserId,reserved.slice(0,1)).kind).toBe("CONFLICT");
    for(const patch of [{bodyText:"changed"},{subject:"changed"},{formattedFrom:"another@example.com"},{recipients:["a@example.com","c@example.com"]},{recipients:["a@example.com"]}]){
      expect(matchReservedRecordDelivery(planRecordDelivery({...base,...patch}),base.actorUserId,reserved).kind).toBe("CONFLICT");
    }
    expect(matchReservedRecordDelivery(plan,base.actorUserId,[{...reserved[0]!,attachmentLinks:[{id:"file"}]},reserved[1]!]).kind).toBe("CONFLICT");
  });
  it("binds ordered attachment IDs to every reserved attempt and rejects a changed selection under the same key",()=>{
    const documents=planRecordDelivery({...base,attachmentIds:["file-b","file-a"]});
    const withFiles=reserved.map(row=>({...row,attachmentLinks:[{attachmentId:"file-b",sortOrder:0},{attachmentId:"file-a",sortOrder:1}]}));
    expect(documents.batchPrefix).toBe(plan.batchPrefix);
    expect(matchReservedRecordDelivery(documents,base.actorUserId,withFiles).kind).toBe("RESERVED");
    expect(matchReservedRecordDelivery(plan,base.actorUserId,withFiles).kind).toBe("CONFLICT");
    expect(matchReservedRecordDelivery(documents,base.actorUserId,reserved).kind).toBe("CONFLICT");
    expect(matchReservedRecordDelivery(planRecordDelivery({...base,attachmentIds:["file-a","file-b"]}),base.actorUserId,withFiles).kind).toBe("CONFLICT");
    expect(matchReservedRecordDelivery(documents,base.actorUserId,[withFiles[0]!,{...withFiles[1]!,attachmentLinks:[{attachmentId:"file-b",sortOrder:0}]}]).kind).toBe("CONFLICT");
  });
  it("reports accepted and unresolved existing states without creating new attempts",()=>{
    expect(matchReservedRecordDelivery(plan,base.actorUserId,[{...reserved[0]!,status:"SENT"},{...reserved[1]!,status:"QUEUED"}])).toMatchObject({kind:"RESERVED",attempts:[{status:"SENT"},{status:"QUEUED"}]});
  });
});

