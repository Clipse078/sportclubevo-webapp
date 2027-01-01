import { withoutFields } from "../../../shared/without-fields";
import { recordUploadScope } from "../../record-upload-scope";
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { scanSponsorRecordUpload as scan } from "../sponsor-record-upload-scan";

const mocks=vi.hoisted(()=>({
  tx:vi.fn(),authorize:vi.fn(),read:vi.fn(),write:vi.fn(),audit:vi.fn(),
}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:mocks.tx}}));
vi.mock("@/lib/communication/sponsor/sponsor-record-delivery-guard",()=>({canClaimSponsorRecordDelivery:mocks.authorize}));
const tx={communicationAttachment:{findFirst:mocks.read,updateMany:mocks.write},auditLog:{create:mocks.audit}};
const target={tenantId:"t1",tenantKey:"club",actorUserId:"actor",targetId:"s1",attachmentId:"upload",
  selectedEmails:["billing@example.test"]};
const bytes=Buffer.from("example");
const digest=(data:Uint8Array)=>createHash("sha256").update(data).digest("hex");
const file={ingestionMetadata:null,id:"upload",tenantId:"t1",createdByUserId:"actor",sourceType:"UPLOAD",storageKey:"communication/t1/upload/doc.txt",
  sanitizedFilename:"doc.txt",sizeBytes:bytes.length,checksumSha256:digest(bytes),contentType:"text/plain",lifecycleStatus:"READY",scanStatus:"PENDING"};
const storage={download:vi.fn(),upload:vi.fn(),delete:vi.fn()};
const scanner={providerId:"fixture",scan:vi.fn()};
const run=()=>scan(target,storage,scanner);
const evidence=({requestId,bytes:data}:{requestId:string;bytes:Uint8Array})=>
  ({requestId,checksumSha256:digest(data),providerId:"fixture",outcome:"CLEAN"});
const noLinks={messageLinks:{none:{}},platformCommunicationLinks:{none:{}},communicationCenterMessageLinks:{none:{}},
  clubMeldungLinks:{none:{}},personalSignatureAssetLinks:{none:{}}};
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.authorize.mockResolvedValue(true);
  mocks.tx.mockImplementation(async(fn,options)=>{
    expect(options).toEqual({isolationLevel:"Serializable"});
    return fn(tx);
  });
  mocks.read.mockResolvedValue(file);
  mocks.write.mockResolvedValue({count:1});
  storage.download.mockImplementation(async()=>({sizeBytes:bytes.length,contentType:file.contentType,
    stream:new ReadableStream<Uint8Array>({start(c){c.enqueue(bytes);c.close()}})}));
  scanner.scan.mockImplementation(evidence);
});
describe("single sponsor upload before reservation",()=>{
  it("checks current permissions and contact evidence before and after reading verified bytes",async()=>{
    expect(await run()).toBe("CLEARED");
    expect(mocks.tx).toHaveBeenCalledTimes(2);
    for (const call of mocks.authorize.mock.calls) {
      expect(call).toEqual([tx,{tenantId:"t1",tenantKey:"club",targetId:"s1",actorUserId:"actor"},target.selectedEmails]);
    }
    expect(mocks.authorize).toHaveBeenCalledTimes(2);
    expect(mocks.read.mock.calls[0][0].where).toMatchObject({...noLinks,id:"upload",tenantId:"t1",createdByUserId:"actor",
      sourceType:"UPLOAD",sourceDocumentId:null,sourceDocumentVersionId:null,lifecycleStatus:"READY",scanStatus:"PENDING"});
    const original=withoutFields(file,"ingestionMetadata");
    const receipt=recordUploadScope({...target,targetType:"SPONSOR_ORGANISATION"},target.selectedEmails,file);
    expect(mocks.write.mock.calls[0][0]).toMatchObject({where:{...noLinks,...original,ingestionMetadata:{equals:expect.anything()}},
      data:{scanStatus:"CLEAN",lifecycleStatus:"READY",ingestionMetadata:receipt}});
    expect(JSON.stringify(receipt)).not.toContain(target.selectedEmails[0]);
    expect(scanner.scan).toHaveBeenCalledOnce();
    expect(Object.keys(scanner.scan.mock.calls[0][0]).sort()).toEqual(["bytes","contentType","requestId","signal"]);
    expect(mocks.audit).toHaveBeenCalledOnce();
    const audit=JSON.stringify(mocks.audit.mock.calls);
    expect(audit).toContain("RECORD_OUTBOUND_ATTACHMENT_SCANNED");
    for (const value of [file.checksumSha256,file.storageKey,file.sanitizedFilename,target.selectedEmails[0]]) expect(audit).not.toContain(value);
    expect(storage.upload).not.toHaveBeenCalled();
  });
  it("requires a trusted adapter and an explicit bounded selection",async()=>{
    expect(await scan(target,storage)).toBe("UNAVAILABLE");
    expect(await scan(target,storage,{...scanner,providerId:"unconfigured"})).toBe("UNAVAILABLE");
    for(const selectedEmails of [[],Array(26).fill("x@example.test"),["sce2-"+"a".repeat(48)+"@example.test"]]){
      expect(await scan({...target,selectedEmails},storage,scanner)).toBe("UNAVAILABLE");
    }
    expect(mocks.tx).not.toHaveBeenCalled();
  });
  it("denies access without reading any file",async()=>{
    mocks.authorize.mockResolvedValue(false);
    expect(await run()).toBe("UNAVAILABLE");
    expect(mocks.read).not.toHaveBeenCalled();
    expect(storage.download).not.toHaveBeenCalled();
  });
  it.each([{ingestionMetadata:{prior:"source"}},{tenantId:"t2"},{createdByUserId:"other"},{id:"other"},{sourceType:"INBOUND"},
    {sourceType:"WORKSPACE_DOCUMENT_VERSION"},{lifecycleStatus:"STAGED"},{scanStatus:"CLEAN"},
    {storageKey:"communication/t2/upload/doc.txt"}])("rejects stale or unrelated uploads %o",async override=>{
    mocks.read.mockResolvedValueOnce({...file,...override});
    expect(await run()).toBe("UNAVAILABLE");
    expect(storage.download).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
  });
  it("never passes substituted bytes to the scanner",async()=>{
    mocks.read.mockResolvedValueOnce({...file,checksumSha256:"1".repeat(64)});
    expect(await run()).toBe("RETRY");
    expect(scanner.scan).not.toHaveBeenCalled();
    expect(mocks.write).not.toHaveBeenCalled();
  });
  it.each([{requestId:"other"},{providerId:"other"},{checksumSha256:"0".repeat(64)},{outcome:"FAILED"}])(
    "keeps the scan pending on unverified evidence %o",async override=>{
      scanner.scan.mockImplementationOnce(input=>({...evidence(input),...override}));
      expect(await run()).toBe("RETRY");
      expect(mocks.write).not.toHaveBeenCalled();
      expect(mocks.audit).not.toHaveBeenCalled();
    });
  it.each([["INFECTED","QUARANTINED"],["UNSCANNABLE","FAILED"]])("quarantines %s",async(outcome,scanStatus)=>{
    scanner.scan.mockImplementationOnce(input=>({...evidence(input),outcome}));
    expect(await run()).toBe("BLOCKED");
    expect(mocks.write.mock.calls[0][0].data).toEqual({scanStatus,lifecycleStatus:"QUARANTINED"});
    expect(mocks.audit).toHaveBeenCalledOnce();
  });
  it("refuses a stale scan when recipients or permissions changed during I/O",async()=>{
    mocks.authorize.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await run()).toBe("UNAVAILABLE");
    expect(scanner.scan).toHaveBeenCalledOnce();
    expect(mocks.write).not.toHaveBeenCalled();
  });
  it("cannot clear a concurrently linked upload",async()=>{
    mocks.write.mockResolvedValueOnce({count:0});
    expect(await run()).toBe("UNAVAILABLE");
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("fails closed on audit failure",async()=>{
    mocks.audit.mockRejectedValueOnce(new Error("unavailable"));
    expect(await run()).toBe("RETRY");
  });
});
