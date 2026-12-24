import {createHash} from "node:crypto";
import {beforeEach,expect,it,vi} from "vitest";
import {verifySentRecordAttachmentEvidence} from "@/lib/communication/providers/resend/sent-record-attachment-evidence";

const emailId="11111111-1111-4111-8111-111111111111";
const id="22222222-2222-4222-8222-222222222222";
const id2="33333333-3333-4333-8333-333333333333";
const a=new TextEncoder().encode("abc"),b=new TextEncoder().encode("xyz");
const checksum=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const snapshot=(bytes=a)=>({filename:"vertrag.txt",contentType:"text/plain",sizeBytes:bytes.byteLength,checksumSha256:checksum(bytes)});
const cdn=(fileId=id)=>`https://cdn.resend.app/sending-iep/${emailId}/attachments/${fileId}?signature=test`;
const item=(fileId=id)=>({id:fileId,filename:"vertrag.txt",content_type:"text/plain",size:3,content_disposition:"attachment",content_id:null,expires_at:new Date(Date.now()+60_000).toISOString(),download_url:cdn(fileId)});
const list=(data:unknown[]=[item()])=>({object:"list",has_more:false,data});
const download=vi.fn();
function response(url:string,bytes=a,headers:Record<string,string>={"content-length":String(bytes.length),"content-type":"text/plain"}){
  const res=new Response(new Uint8Array(bytes).buffer,{status:200,headers});
  Object.defineProperty(res,"url",{value:url});
  return res;
}
const input=()=>({emailId,expected:[snapshot()],providerList:list(),download});
beforeEach(()=>{
  vi.resetAllMocks();
  download.mockImplementation(async url=>response(url));
});
it("proves complete exact bytes without returning documents or CDN URLs",async()=>{
  expect(await verifySentRecordAttachmentEvidence(input())).toBe(true);
  expect(download).toHaveBeenCalledExactlyOnceWith(cdn(),expect.objectContaining({method:"GET",redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:expect.any(AbortSignal)}));
  expect(download.mock.calls[0][1]).not.toHaveProperty("headers");
});
it("matches checksum multisets regardless of provider ordering and duplicate names",async()=>{
  download.mockImplementation(async url=>response(url,url===cdn()?a:b));
  expect(await verifySentRecordAttachmentEvidence({...input(),expected:[snapshot(a),snapshot(b)],providerList:list([item(id2),item()])})).toBe(true);
  expect(download).toHaveBeenCalledTimes(2);
});
it("does not allow one matching checksum to satisfy two distinct snapshots",async()=>{
  expect(await verifySentRecordAttachmentEvidence({...input(),expected:[snapshot(a),snapshot(b)],providerList:list([item(),item(id2)])})).toBe(false);
});
it("allows identical snapshots only with separate provider IDs",async()=>{
  const repeated={...input(),expected:[snapshot(),snapshot()]};
  expect(await verifySentRecordAttachmentEvidence({...repeated,providerList:list([item(),item(id2)])})).toBe(true);
  download.mockClear();
  expect(await verifySentRecordAttachmentEvidence({...repeated,providerList:list([item(),item()])})).toBe(false);
  expect(download).not.toHaveBeenCalled();
});
it.each(["empty","count","too-many","total","oversize","size","checksum","name","mime","inline","content-id","partial","expired","bad-id","bad-email-id","wrong-path","received-path","wrong-host","userinfo","port","no-query","fragment","invalid-scheme"])("rejects %s metadata before any byte request",async kind=>{
  const value=input(),entry=item();
  value.providerList=list([entry]);
  const arr=value.providerList.data as ReturnType<typeof item>[];
  if(kind==="empty")value.expected=[];
  if(kind==="count")arr.push(item(id2));
  if(kind==="too-many")value.expected=Array(11).fill(snapshot());
  if(kind==="total")value.expected=Array(3).fill({...snapshot(),sizeBytes:10*1024*1024});
  if(kind==="oversize")value.expected=[{...snapshot(),sizeBytes:10*1024*1024+1}];
  if(kind==="size")entry.size=4;
  if(kind==="checksum")value.expected[0].checksumSha256="bad";
  if(kind==="name")entry.filename="other.txt";
  if(kind==="mime")entry.content_type="text/html";
  if(kind==="inline")entry.content_disposition="inline";
  if(kind==="content-id")Object.assign(entry,{content_id:"inline"});
  if(kind==="partial")value.providerList.has_more=true;
  if(kind==="expired")entry.expires_at="2000-01-01T00:00:00Z";
  if(kind==="bad-id")entry.id="not-an-id";
  if(kind==="bad-email-id")value.emailId="not-an-id";
  if(kind==="wrong-path")entry.download_url=cdn(id2);
  if(kind==="received-path")entry.download_url=cdn().replace("/sending-iep","");
  if(kind==="wrong-host")entry.download_url=cdn().replace("cdn.resend.app","cdn.resend.app.evil.test");
  if(kind==="userinfo")entry.download_url=cdn().replace("https://","https://user:secret@");
  if(kind==="port")entry.download_url=cdn().replace("cdn.resend.app","cdn.resend.app:444");
  if(kind==="no-query")entry.download_url=cdn().split("?")[0];
  if(kind==="fragment")entry.download_url=cdn()+"#fragment";
  if(kind==="invalid-scheme")entry.download_url=cdn().replace("https:","http:");
  expect(await verifySentRecordAttachmentEvidence(value)).toBe(false);
  expect(download).not.toHaveBeenCalled();
});
it.each(["wrong-digest","truncated","oversized-body","wrong-type","wrong-length","foreign-response","transport-error"])("fails closed on %s instead of confirming delivery",async kind=>{
  download.mockImplementation(async url=>{
    if(kind==="wrong-digest")return response(url,b);
    if(kind==="truncated")return response(url,a.subarray(0,2),{});
    if(kind==="oversized-body")return response(url,new Uint8Array(4),{});
    if(kind==="wrong-type")return response(url,a,{"content-type":"text/html"});
    if(kind==="wrong-length")return response(url,a,{"content-length":"1"});
    if(kind==="foreign-response")return response("https://untrusted.test/attachment");
    throw new Error("synthetic error");
  });
  expect(await verifySentRecordAttachmentEvidence(input())).toBe(false);
});
it("cancels oversized streams without waiting for another chunk",async()=>{
  const cancel=vi.fn();
  const stream=new ReadableStream<Uint8Array>({start(c){c.enqueue(new Uint8Array(4))},cancel});
  const res=new Response(stream,{status:200});
  Object.defineProperty(res,"url",{value:cdn()});
  download.mockResolvedValue(res);
  expect(await verifySentRecordAttachmentEvidence(input())).toBe(false);
  expect(cancel).toHaveBeenCalledOnce();
});
it("stops a stalled body on its bounded expiry deadline",async()=>{
  const cancel=vi.fn();
  const res=new Response(new ReadableStream<Uint8Array>({cancel}),{status:200});
  Object.defineProperty(res,"url",{value:cdn()});
  download.mockResolvedValue(res);
  const entry={...item(),expires_at:new Date(Date.now()+100).toISOString()};
  // Keep the event loop alive for the native AbortSignal timeout.
  const keepAlive=setInterval(()=>{},30);
  try{
    expect(await verifySentRecordAttachmentEvidence({...input(),providerList:list([entry])})).toBe(false);
    expect(cancel).toHaveBeenCalledOnce();
  }finally{clearInterval(keepAlive)}
});
it("verifies the full 20 MiB envelope with bounded incremental chunks",async()=>{
  const size=10*1024*1024,chunk=new Uint8Array(64*1024);
  const hash=createHash("sha256");
  for(let i=0;i<size/chunk.byteLength;i++)hash.update(chunk);
  const expected={filename:"vertrag.txt",contentType:"text/plain",sizeBytes:size,checksumSha256:hash.digest("hex")};
  download.mockImplementation(async url=>{
    let remaining=size;
    const res=new Response(new ReadableStream<Uint8Array>({pull(c){
      if(remaining===0)return c.close();
      c.enqueue(chunk);remaining-=chunk.byteLength;
    }}),{status:200,headers:{"content-length":String(size)}});
    Object.defineProperty(res,"url",{value:url});
    return res;
  });
  expect(await verifySentRecordAttachmentEvidence({...input(),expected:[expected,expected],providerList:list([{...item(),size},{...item(id2),size}])})).toBe(true);
  expect(download).toHaveBeenCalledTimes(2);
});
