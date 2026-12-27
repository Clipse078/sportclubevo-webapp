import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES } from "@/lib/communication/attachment-constants";

const mocks = vi.hoisted(() => ({ authorize: vi.fn(), audit: vi.fn() }));
vi.mock("@/lib/communication/attachment-authorization", () => ({
  authorizeCommunicationAttachmentAccess: mocks.authorize,
}));
vi.mock("@/lib/audit/log-action", () => ({ logAction: mocks.audit }));

import { downloadCommunicationAttachment } from "@/lib/communication/attachment-download-service";

const content = new Uint8Array([1,2,3]);
const hash = (bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const record = {
  id: "attachment-a", tenantId: "tenant-a",
  storageKey: "communication/tenant-a/attachment-a/file.pdf",
  sanitizedFilename: "file.pdf", contentType: "application/pdf", sizeBytes: 3,
  lifecycleStatus: "READY", scanStatus: "PENDING", checksumSha256: hash(content),
};
const input={tenantId:"tenant-a",actorUserId:"user-a",attachmentId:"attachment-a"};
function fixture(chunks:Uint8Array[]=[content],sizeBytes=3){
  const cancel=vi.fn();
  let index=0;
  const stream=new ReadableStream<Uint8Array>({
    pull(controller){
      if(index===chunks.length)controller.close();
      else controller.enqueue(chunks[index++]!);
    },
    cancel,
  });
  const storage={upload:vi.fn(),download:vi.fn().mockResolvedValue({stream,contentType:record.contentType,sizeBytes}),delete:vi.fn()};
  return {storage,stream,cancel};
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorize.mockResolvedValue(record);
  mocks.audit.mockResolvedValue(undefined);
});
afterEach(()=>vi.useRealTimers());

describe("communication attachment verified download service", () => {
  it("verifies a legitimately associated immutable attachment before releasing bytes; legacy READY/PENDING policy unchanged", async () => {
    const {storage,stream}=fixture([new Uint8Array([1]),new Uint8Array([2,3])]);
    const result=await downloadCommunicationAttachment({...input,storage});
    expect(mocks.authorize).toHaveBeenCalledTimes(2);
    expect(mocks.authorize).toHaveBeenLastCalledWith({...input,tenantKey:undefined});
    expect(result).toMatchObject({filename:"file.pdf",contentType:"application/pdf",sizeBytes:3,inline:false});
    expect(result.stream).not.toBe(stream);
    expect(new Uint8Array(await new Response(result.stream).arrayBuffer())).toEqual(content);
    expect(result).not.toHaveProperty("storageKey");
    expect(mocks.audit).toHaveBeenCalledTimes(1);
  });
  it.each(["inline","attachment"] as const)("uses a safe %s filename for existing objects and audits", async disposition=>{
    const {storage}=fixture();
    const secret="d".repeat(48);
    const name="reply%252Bsce2-"+secret+"@example.test.pdf";
    const storageKey="communication/tenant-a/attachment-a/"+name;
    mocks.authorize.mockResolvedValue({...record,sanitizedFilename:name,storageKey,scanStatus:"CLEAN"});
    const result=await downloadCommunicationAttachment({...input,storage,disposition});
    expect(storage.download).toHaveBeenCalledWith(expect.objectContaining({storageKey}));
    expect(result.filename).toBe("Anhang.pdf");
    expect(mocks.audit).toHaveBeenCalledWith(expect.objectContaining({
      afterJson: expect.objectContaining({filename:"Anhang.pdf"}),
    }));
    expect(JSON.stringify(mocks.audit.mock.calls)).not.toContain(secret);
    expect(new Uint8Array(await new Response(result.stream).arrayBuffer())).toEqual(content);
  });
  it("withholds verified bytes after a late permission revocation or quarantine",async()=>{
    for (const result of [{code:"FORBIDDEN"},{...record,scanStatus:"QUARANTINED"}]){
      mocks.authorize.mockReset().mockResolvedValueOnce(record);
      if("code" in result) mocks.authorize.mockRejectedValueOnce(result);
      else mocks.authorize.mockResolvedValueOnce(result);
      await expect(downloadCommunicationAttachment({...input,storage:fixture().storage})).rejects.toMatchObject({code:"code" in result?"FORBIDDEN":"ATTACHMENT_UNAVAILABLE"});
      expect(mocks.audit).not.toHaveBeenCalled();
    }
  });
  it("blocks unauthorized users before Blob",async()=>{
    const {storage}=fixture();
    mocks.authorize.mockRejectedValue({code:"FORBIDDEN"});
    await expect(downloadCommunicationAttachment({...input,storage})).rejects.toMatchObject({code:"FORBIDDEN"});
    expect(storage.download).not.toHaveBeenCalled();
  });
  it.each(["STAGED","QUARANTINED","DELETED","UNKNOWN"])("denies %s lifecycle even when scan is PENDING or CLEAN",async lifecycleStatus=>{
    for(const scanStatus of ["PENDING","CLEAN"]){
      const {storage}=fixture();
      mocks.authorize.mockResolvedValueOnce({...record,lifecycleStatus,scanStatus});
      await expect(downloadCommunicationAttachment({...input,storage})).rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
      expect(storage.download).not.toHaveBeenCalled();
    }
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it.each(["QUARANTINED","FAILED","UNKNOWN"])("denies %s scan before download or preview",async scanStatus=>{
    for(const disposition of ["attachment","inline"] as const){
      const {storage}=fixture();
      mocks.authorize.mockResolvedValueOnce({...record,scanStatus});
      await expect(downloadCommunicationAttachment({...input,storage,disposition})).rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
      expect(storage.download).not.toHaveBeenCalled();
    }
  });
  it.each([
    {tenantId:"tenant-b"}, {id:"attachment-b"}, {storageKey:"communication/tenant-b/attachment-a/file.pdf"},
    {storageKey:"communication/tenant-a/attachment-b/file.pdf"}, {storageKey:"https://private.example.test/file"},
    {sizeBytes:0},{sizeBytes:MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES+1},{checksumSha256:"abc"},
  ])("rejects corrupted scope/object locator/size/hash %o before storage",async override=>{
    const {storage}=fixture();
    mocks.authorize.mockResolvedValueOnce({...record,...override});
    await expect(downloadCommunicationAttachment({...input,storage})).rejects.toMatchObject({code:"ATTACHMENT_UNAVAILABLE"});
    expect(storage.download).not.toHaveBeenCalled();
  });
  it("cancels on metadata size mismatch without disclosing bytes",async()=>{
    const {storage,cancel}=fixture([content],4);
    await expect(downloadCommunicationAttachment({...input,storage})).rejects.toMatchObject({code:"STORAGE_FAILED"});
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it.each([[new Uint8Array([1])],[new Uint8Array([1,2,3,4])],[new Uint8Array([3,2,1])]])(
    "rejects truncated, oversized or checksum-mismatched data before success audit",async chunk=>{
      const {storage}=fixture([chunk]);
      await expect(downloadCommunicationAttachment({...input,storage})).rejects.toMatchObject({code:"STORAGE_FAILED"});
      expect(mocks.audit).not.toHaveBeenCalled();
    });
  it("times out a stalled body and cancels without release",async()=>{
    vi.useFakeTimers();
    const cancel=vi.fn();
    const storage={upload:vi.fn(),delete:vi.fn(),download:vi.fn().mockResolvedValue({
      stream:new ReadableStream({cancel}),sizeBytes:3,contentType:record.contentType,
    })};
    const result=expect(downloadCommunicationAttachment({...input,storage})).rejects.toMatchObject({code:"STORAGE_FAILED"});
    await vi.advanceTimersByTimeAsync(15_001);
    await result;
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(mocks.audit).not.toHaveBeenCalled();
  });
  it("can verify one full size-limited immutable file",async()=>{
    const bytes=new Uint8Array(MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES).fill(42);
    const chunks=Array.from({length:10},(_,i)=>bytes.subarray(i*1024*1024,(i+1)*1024*1024));
    mocks.authorize.mockResolvedValue({...record,sizeBytes:bytes.length,checksumSha256:hash(bytes)});
    const {storage}=fixture(chunks,bytes.length);
    const result=await downloadCommunicationAttachment({...input,storage});
    expect(result.sizeBytes).toBe(bytes.length);
    expect(hash(new Uint8Array(await new Response(result.stream).arrayBuffer()))).toBe(hash(bytes));
  });
});
