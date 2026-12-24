import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scanQuarantinedRecordAttachment as scan } from "@/lib/communication/record-inbound-attachment-scan";
import { recordInboundAttachmentId } from "@/lib/communication/record-inbound-identity";

const db = vi.hoisted(()=>({
  file:vi.fn(), message:vi.fn(), sponsor:vi.fn(), update:vi.fn(), audit:vi.fn(), transaction:vi.fn(),
}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  communicationAttachment:{findFirst:db.file},communicationMessage:{findFirst:db.message},
  sponsorOrganisation:{findFirst:db.sponsor},$transaction:db.transaction,
}}));
const tx = {
  sponsorOrganisation:{findFirst:db.sponsor},communicationMessage:{findFirst:db.message},
  communicationAttachment:{updateMany:db.update},auditLog:{create:db.audit},
};
const body=Buffer.from("synthetic data");
const hash=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
const providerMessageId="11111111-1111-4111-8111-111111111111";
const providerAttachmentId="22222222-2222-4222-8222-222222222222";
const scope={tenantId:"club",sponsorId:"sponsor",threadId:"thread",messageId:"record-inbound-"+"c".repeat(64)};
const target={...scope,attachmentId:recordInboundAttachmentId(scope,providerMessageId,providerAttachmentId)};
const ingestionMetadata={provider:"resend",inboundMessageId:scope.messageId,providerMessageId,providerAttachmentId};
const file={
  id:target.attachmentId,tenantId:"club",lifecycleStatus:"QUARANTINED",scanStatus:"PENDING",
  storageKey:"communication/club/"+target.attachmentId+"/file.txt",sanitizedFilename:"file.txt",
  contentType:"text/plain",sizeBytes:body.length,checksumSha256:hash(body),ingestionMetadata,
};
const storage={upload:vi.fn(),delete:vi.fn(),download:vi.fn()};
const scanner={providerId:"fixture",scan:vi.fn()};
const execute=()=>scan(target,storage,scanner);
function evidence({requestId,bytes}:{requestId:string;bytes:Uint8Array}){
  return {providerId:"fixture",requestId,outcome:"CLEAN",checksumSha256:hash(bytes)};
}
beforeEach(()=>{
  vi.resetAllMocks();
  db.sponsor.mockResolvedValue({id:scope.sponsorId});
  db.message.mockResolvedValue({id:scope.messageId});
  db.file.mockResolvedValue(file);
  db.transaction.mockImplementation(async(fn,opts)=>{
    expect(opts.isolationLevel).toBe("Serializable");
    return fn(tx);
  });
  db.update.mockResolvedValue({count:1});
  storage.download.mockImplementation(async()=>({sizeBytes:file.sizeBytes,contentType:file.contentType,
    stream:new ReadableStream<Uint8Array>({start(c){c.enqueue(body);c.close()}})}));
  scanner.scan.mockImplementation(async input=>evidence(input));
});
afterEach(()=>vi.useRealTimers());

describe("server-only quarantine clearance",()=>{
  it("binds the exact private bytes and sole sponsor link, then audits the conditional transition",async()=>{
    expect(await execute()).toBe("CLEARED");
    const {where}=db.file.mock.calls[0]![0];
    expect(where).toMatchObject({id:target.attachmentId,tenantId:"club",sourceType:"INBOUND",
      lifecycleStatus:"QUARANTINED",scanStatus:"PENDING",createdByUserId:null,
      platformCommunicationLinks:{none:{}},communicationCenterMessageLinks:{none:{}},
      personalSignatureAssetLinks:{none:{}},clubMeldungLinks:{none:{}}});
    expect(where.messageLinks.some).toEqual(where.messageLinks.every);
    expect(where.messageLinks.some).toMatchObject({tenantId:"club",messageId:scope.messageId,
      message:{tenantId:"club",threadId:"thread",direction:"INBOUND",status:"RECEIVED",provider:"resend",
        thread:{tenantId:"club",targetType:"SPONSOR_ORGANISATION",targetId:"sponsor",tenant:{status:"ACTIVE"}}}});
    expect(db.sponsor).toHaveBeenCalledTimes(2);
    expect(db.message).toHaveBeenCalledTimes(2);
    expect(db.message.mock.calls[1]![0].where).toMatchObject({id:scope.messageId,providerMessageId});
    const request=scanner.scan.mock.calls[0]![0];
    expect(Object.keys(request).sort()).toEqual(["bytes","contentType","requestId","signal"]);
    expect(Buffer.from(request.bytes)).toEqual(body);
    expect(db.update).toHaveBeenCalledExactlyOnceWith({
      where:{...where,storageKey:file.storageKey,sanitizedFilename:"file.txt",contentType:file.contentType,
        sizeBytes:body.length,checksumSha256:file.checksumSha256,ingestionMetadata:{equals:ingestionMetadata}},
      data:{lifecycleStatus:"READY",scanStatus:"CLEAN"},
    });
    expect(db.audit).toHaveBeenCalledOnce();
    const audit=JSON.stringify(db.audit.mock.calls);
    expect(audit).toContain("RECORD_INBOUND_ATTACHMENT_SCANNED");
    for(const secret of [file.storageKey,file.sanitizedFilename,file.checksumSha256,providerMessageId,providerAttachmentId,body.toString()]){
      expect(audit).not.toContain(secret);
    }
  });
  it("does nothing without a configured provider",async()=>{
    expect(await scan(target,storage)).toBe("UNAVAILABLE");
    expect(await scan(target,storage,{...scanner,providerId:"unconfigured"})).toBe("UNAVAILABLE");
    expect(db.file).not.toHaveBeenCalled();
    expect(storage.download).not.toHaveBeenCalled();
  });
  it.each([null,{...file,tenantId:"other"},{...file,storageKey:"unrelated"},{...file,scanStatus:"CLEAN"},
    {...file,lifecycleStatus:"READY"},{...file,ingestionMetadata:null},
    {...file,ingestionMetadata:{...ingestionMetadata,inboundMessageId:"other"}},
    {...file,ingestionMetadata:{...ingestionMetadata,providerAttachmentId:providerMessageId}},
  ])("rejects a missing or changed reservation before touching storage %#",async row=>{
    db.file.mockResolvedValue(row);
    expect(await execute()).toBe("UNAVAILABLE");
    expect(storage.download).not.toHaveBeenCalled();
    expect(scanner.scan).not.toHaveBeenCalled();
  });
  it.each(["sponsor","message"] as const)("rechecks %s ownership after the scan",async key=>{
    db[key].mockResolvedValueOnce({id:"valid"}).mockResolvedValueOnce(null);
    expect(await execute()).toBe("UNAVAILABLE");
    expect(scanner.scan).toHaveBeenCalledOnce();
    expect(db.update).not.toHaveBeenCalled();
    expect(db.audit).not.toHaveBeenCalled();
  });
  it("does not scan mutated private content",async()=>{
    db.file.mockResolvedValue({...file,checksumSha256:"a".repeat(64)});
    expect(await execute()).toBe("RETRY");
    expect(scanner.scan).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
  });
  it.each([{providerId:"different"},{requestId:"previous"},{checksumSha256:"bad"},{outcome:"FAILED"},{outcome:"unknown"}])(
    "keeps invalid or incomplete verdicts pending %#",async change=>{
      scanner.scan.mockImplementationOnce(async input=>({...evidence(input),...change}));
      expect(await execute()).toBe("RETRY");
      expect(db.transaction).not.toHaveBeenCalled();
    });
  it.each([["INFECTED","QUARANTINED"],["UNSCANNABLE","FAILED"]])(
    "never publishes %s",async(outcome,scanStatus)=>{
      scanner.scan.mockImplementationOnce(async input=>({...evidence(input),outcome}));
      expect(await execute()).toBe("BLOCKED");
      expect(db.update.mock.calls[0]![0].data).toEqual({lifecycleStatus:"QUARANTINED",scanStatus});
      expect(db.audit).toHaveBeenCalledOnce();
    });
  it("refuses a provider change while scanning",async()=>{
    const changed={...scanner};
    changed.scan.mockImplementationOnce(async input=>{
      changed.providerId="replacement";
      return {...evidence(input),providerId:changed.providerId};
    });
    expect(await scan(target,storage,changed)).toBe("RETRY");
    expect(db.transaction).not.toHaveBeenCalled();
  });
  it("times out without accepting a late clean verdict",async()=>{
    vi.useFakeTimers();
    scanner.scan.mockImplementation(()=>new Promise(()=>{}));
    const pending=execute();
    await vi.advanceTimersByTimeAsync(30_001);
    expect(await pending).toBe("RETRY");
    expect(scanner.scan.mock.calls[0]![0].signal.aborted).toBe(true);
    expect(db.transaction).not.toHaveBeenCalled();
  });
  it("does not audit a concurrent stale update",async()=>{
    db.update.mockResolvedValueOnce({count:0});
    expect(await execute()).toBe("UNAVAILABLE");
    expect(db.audit).not.toHaveBeenCalled();
    expect(storage.delete).not.toHaveBeenCalled();
  });
});
