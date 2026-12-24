import {createHash} from "node:crypto";
import {afterEach, beforeEach, expect, it, vi} from "vitest";
import {readVerifiedCommunicationAttachment} from "../attachment-integrity";
import type {CommunicationStorageDownloadResult} from "../attachment-storage";

const contentType="application/pdf";
const payload=new Uint8Array([1,2,3]);
const snapshot={
  tenantId:"club",storageKey:"communication/club/file/doc.pdf",sanitizedFilename:"doc.pdf",
  contentType,sizeBytes:payload.byteLength,checksumSha256:createHash("sha256").update(payload).digest("hex"),
  lifecycleStatus:"READY",scanStatus:"CLEAN",
};
function fixture(){
  let open!: (download:CommunicationStorageDownloadResult)=>void;
  const opening=new Promise<CommunicationStorageDownloadResult>(resolve=>{ open=resolve; });
  const storage={download:vi.fn(()=>opening),upload:vi.fn(),delete:vi.fn()};
  const cancel=vi.fn();
  const stream=new ReadableStream<Uint8Array>({cancel});
  return {open,storage,cancel,result:{stream,contentType,sizeBytes:payload.byteLength}};
}
beforeEach(()=>{vi.useFakeTimers();});
afterEach(()=>{vi.useRealTimers();});

it("returns on the deadline even without headers and cancels any late stream",async()=>{
  const {open,storage,cancel,result}=fixture();
  const read=expect(readVerifiedCommunicationAttachment(storage,snapshot)).rejects.toThrow("timed out");
  await vi.advanceTimersByTimeAsync(15_000);
  await read;
  expect(cancel).not.toHaveBeenCalled();
  open(result);
  await vi.advanceTimersByTimeAsync(0);
  expect(cancel).toHaveBeenCalledOnce();
  expect(result.stream.locked).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
it("deducts storage setup time from the remaining body budget",async()=>{
  const {open,storage,cancel,result}=fixture();
  const read=expect(readVerifiedCommunicationAttachment(storage,snapshot)).rejects.toThrow("timed out");
  await vi.advanceTimersByTimeAsync(14_000);
  open(result);
  await vi.advanceTimersByTimeAsync(999);
  expect(result.stream.locked).toBe(true);
  expect(cancel).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await read;
  expect(cancel).toHaveBeenCalledOnce();
  expect(result.stream.locked).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
it("clears the deadline when storage rejects immediately",async()=>{
  const {storage}=fixture();
  storage.download.mockRejectedValueOnce(new Error("unavailable"));
  await expect(readVerifiedCommunicationAttachment(storage,snapshot)).rejects.toThrow("unavailable");
  expect(vi.getTimerCount()).toBe(0);
});
it("checks the original authorised digest even if the caller changes it during storage setup",async()=>{
  const {open,storage,result}=fixture();
  const changed={...snapshot};
  const read=readVerifiedCommunicationAttachment(storage,changed);
  await vi.advanceTimersByTimeAsync(14_000);
  changed.checksumSha256="0".repeat(64);
  open({...result,stream:new ReadableStream<Uint8Array>({start(c){c.enqueue(payload);c.close();}})});
  await expect(read).resolves.toEqual(payload);
  expect(vi.getTimerCount()).toBe(0);
});

it("never opens storage after the message budget expires and limits time to the remainder",async()=>{
  const {storage}=fixture();
  for (const ms of [NaN,0,-1,Infinity]){
    await expect(readVerifiedCommunicationAttachment(storage,snapshot,ms)).rejects.toThrow("timed out");
  }
  expect(storage.download).not.toHaveBeenCalled();
  const finalRead=expect(readVerifiedCommunicationAttachment(storage,snapshot,800)).rejects.toThrow("timed out");
  await vi.advanceTimersByTimeAsync(800);
  await finalRead;
  expect(vi.getTimerCount()).toBe(0);
});
