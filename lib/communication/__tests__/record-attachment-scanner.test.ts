import {createHash} from "node:crypto";
import {describe,expect,it,vi} from "vitest";
import {MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES} from "../attachment-constants";
import {scanBytes,type RecordByteScanner} from "../record-attachment-scanner";
const bytes=Uint8Array.from([1,2,3]);
const digest=(data:Uint8Array)=>createHash("sha256").update(data).digest("hex");
const sha=digest(bytes);
function fixture(){
  const scan=vi.fn<RecordByteScanner["scan"]>().mockImplementation(async input=>({
    requestId:input.requestId,checksumSha256:digest(input.bytes),providerId:"fixture",outcome:"CLEAN"
  }));
  return {providerId:"fixture",scan};
}
describe("shared record byte scanner boundary",()=>{
  it("scans a verified snapshot and isolates later caller mutation",async()=>{
    const scanner=fixture();
    let complete:()=>void=()=>{};
    const wait=new Promise<void>(resolve=>complete=resolve);
    scanner.scan.mockImplementation(async input=>{
      await wait;
      return {requestId:input.requestId,checksumSha256:digest(input.bytes),providerId:"fixture",outcome:"CLEAN"};
    });
    const original=Uint8Array.from(bytes);
    const result=scanBytes(scanner,"fixture",original,"text/plain",sha);
    original.fill(9);complete();
    expect(await result).toBe("CLEAN");
    expect(scanner.scan.mock.calls[0][0].bytes).toEqual(bytes);
  });
  it.each<[Uint8Array,string,string]>([
    [Uint8Array.from([4,5,6]),"text/plain",sha],
    [new Uint8Array(0),"text/plain",sha],
    [new Uint8Array(MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES+1),"text/plain",sha],
    [bytes,"text/plain\r\nX-Bad: 1",sha],
    [bytes,"text/plain","not-a-digest"],
  ])("rejects substituted bytes, invalid bounds or malformed metadata before scanner I/O",async(input,type,checksum)=>{
    const scanner=fixture();
    expect(await scanBytes(scanner,"fixture",input,type,checksum)).toBeNull();
    expect(scanner.scan.mock.calls.length).toBe(0);
  });
  it("rejects a mismatched provider and refuses an unconfigured scanner",async()=>{
    const scanner=fixture();
    expect(await scanBytes(scanner,"other",bytes,"text/plain",sha)).toBeNull();
    const unconfigured={...scanner,providerId:"unconfigured"};
    expect(await scanBytes(unconfigured,"unconfigured",bytes,"text/plain",sha)).toBeNull();
    expect(scanner.scan.mock.calls.length).toBe(0);
  });
  it("requires exact returned request, digest and provider identity",async()=>{
    for(const field of ["requestId","checksumSha256","providerId"] as const){
      const scanner=fixture();
      scanner.scan.mockImplementation(async input=>({
        requestId:input.requestId,checksumSha256:sha,providerId:"fixture",outcome:"CLEAN",
        [field]:"wrong",
      }));
      expect(await scanBytes(scanner,"fixture",bytes,"text/plain",sha)).toBeNull();
    }
  });
});
