import {createHash} from "node:crypto";
import {beforeEach,expect,it,vi} from "vitest";
import {planReceivedRecordAttachments,prepareReceivedRecordAttachmentBytes} from "@/lib/communication/providers/resend/received-record-attachments";

const emailId="11111111-1111-4111-8111-111111111111";
const fileId="22222222-2222-4222-8222-222222222222";
const otherId="33333333-3333-4333-8333-333333333333";
const bytes=new TextEncoder().encode("Hallo Verein");
const cdn=(id=fileId)=>`https://cdn.resend.app/${emailId}/attachments/${id}?signature=test`;
const metadata={id:fileId,filename:"vertrag.txt",contentType:"text/plain",contentDisposition:"attachment",contentId:null,size:bytes.byteLength};
const file={id:fileId,filename:metadata.filename,content_type:metadata.contentType,content_disposition:"attachment",content_id:null,size:bytes.byteLength,
  download_url:cdn(),expires_at:""};
const download=vi.fn();
const list=(data:unknown[]=[file])=>({object:"list",has_more:false,data});
const params={emailId,persistedVerifiedMetadata:[metadata],providerList:list(),download};
function response(url:string,body:Uint8Array=bytes,headers:Record<string,string>={"content-length":String(bytes.byteLength),"content-type":"text/plain"}){
  const res=new Response(new Uint8Array(body).buffer,{status:200,headers});
  Object.defineProperty(res,"url",{value:url});
  return res;
}
beforeEach(()=>{
  vi.resetAllMocks();
  file.expires_at=new Date(Date.now()+60_000).toISOString();
  download.mockImplementation(async url=>response(url));
});

it("prepares only exact verified metadata, byte length, validated type and checksum",async()=>{
  const result=await prepareReceivedRecordAttachmentBytes(params);
  expect(result).toEqual({kind:"PREPARED",files:[{providerAttachmentId:fileId,originalFilename:"vertrag.txt",sanitizedFilename:"vertrag.txt",contentType:"text/plain",
    sizeBytes:bytes.byteLength,checksumSha256:createHash("sha256").update(bytes).digest("hex"),buffer:bytes}]});
  expect(download).toHaveBeenCalledExactlyOnceWith(cdn(),expect.objectContaining({method:"GET",redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal:expect.any(AbortSignal)}));
  expect(download.mock.calls[0][1]).not.toHaveProperty("headers");
  expect(JSON.stringify(result)).not.toContain("signature=");
});
it("prepares in verified original order rather than provider listing order",async()=>{
  const second={...file,id:otherId,download_url:cdn(otherId)};
  const plans=planReceivedRecordAttachments({...params,persistedVerifiedMetadata:[metadata,{...metadata,id:otherId}],providerList:list([second,file])});
  expect(plans?.map(x=>x.id)).toEqual([fileId,otherId]);
});

it.each([
  "http://cdn.resend.app/",
  "https://cdn.resend.app.evil.example/",
  "https://cdn.resend.app@evil.example/",
  "https://user:secret@cdn.resend.app/",
  "https://127.0.0.1/",
  "https://cdn.resend.app:444/",
  `https://cdn.resend.app/${otherId}/attachments/${fileId}?signature=test`,
  cdn(otherId),
  cdn().replace("?signature=test",""),
  cdn()+"#fragment",
])("rejects unsafe or unbound URL %s before any request",async download_url=>{
  expect(await prepareReceivedRecordAttachmentBytes({...params,providerList:list([{...file,download_url}])})).toEqual({kind:"UNAVAILABLE"});
  expect(download).not.toHaveBeenCalled();
});
it.each(["duplicate","extra","missing","expired","partial","oversize","wrong-size","wrong-mime","wrong-name","invalid-id","too-many"])(
  "rejects %s metadata/list mismatch before reading any bytes",async kind=>{
    const candidate={...params,providerList:{object:"list",has_more:false,data:[{...file}]}};
    const item=candidate.providerList.data[0];
    if(kind==="duplicate"){candidate.persistedVerifiedMetadata=[metadata,metadata];candidate.providerList.data=[file,file]}
    if(kind==="extra")candidate.providerList.data.push({...file,id:otherId,download_url:cdn(otherId)});
    if(kind==="missing")candidate.providerList.data=[];
    if(kind==="expired")item.expires_at="2000-01-01T00:00:00Z";
    if(kind==="partial")candidate.providerList.has_more=true;
    if(kind==="oversize")item.size=10*1024*1024+1;
    if(kind==="wrong-size")item.size=1;
    if(kind==="wrong-mime")item.content_type="text/html";
    if(kind==="wrong-name")item.filename="different.txt";
    if(kind==="invalid-id")candidate.emailId="../foreign";
    if(kind==="too-many")candidate.persistedVerifiedMetadata=Array(11).fill(metadata);
    expect(await prepareReceivedRecordAttachmentBytes(candidate)).toEqual({kind:"UNAVAILABLE"});
    expect(download).not.toHaveBeenCalled();
  });
it("never returns partial file bytes when a later object is truncated",async()=>{
  const second={...file,id:otherId,download_url:cdn(otherId)};
  download.mockImplementationOnce(async url=>response(url)).mockImplementationOnce(async url=>response(url,new TextEncoder().encode("short")));
  expect(await prepareReceivedRecordAttachmentBytes({...params,persistedVerifiedMetadata:[metadata,{...metadata,id:otherId}],providerList:list([file,second])})).toEqual({kind:"UNAVAILABLE"});
});
it("rejects redirect or content-type mismatch instead of reading another resource",async()=>{
  download.mockImplementationOnce(async()=>response("https://untrusted.example/file"));
  expect(await prepareReceivedRecordAttachmentBytes(params)).toEqual({kind:"UNAVAILABLE"});
  download.mockImplementationOnce(async url=>response(url,bytes,{"content-type":"text/html"}));
  expect(await prepareReceivedRecordAttachmentBytes(params)).toEqual({kind:"UNAVAILABLE"});
});
it("validates actual text instead of trusting extension and declared MIME",async()=>{
  const malicious=new TextEncoder().encode("<script>alert(1)</script>");
  const bad={...file,size:malicious.byteLength};
  download.mockImplementationOnce(async url=>response(url,malicious,{"content-type":"text/plain"}));
  expect(await prepareReceivedRecordAttachmentBytes({...params,persistedVerifiedMetadata:[{...metadata,size:malicious.byteLength}],providerList:list([bad])})).toEqual({kind:"UNAVAILABLE"});
});
it("cancels a response exceeding the verified attachment size without exposing partial bytes",async()=>{
  const cancel=vi.fn();
  const res=new Response(new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode("x".repeat(100)))},cancel}),{status:200});
  Object.defineProperty(res,"url",{value:cdn()});
  download.mockResolvedValueOnce(res);
  expect(await prepareReceivedRecordAttachmentBytes(params)).toEqual({kind:"UNAVAILABLE"});
  expect(cancel).toHaveBeenCalledOnce();
});
it("does not fetch any bytes or expose URL for an empty complete metadata set",async()=>{
  expect(await prepareReceivedRecordAttachmentBytes({...params,persistedVerifiedMetadata:null,providerList:list([])})).toEqual({kind:"PREPARED",files:[]});
  expect(download).not.toHaveBeenCalled();
});

it("cancels a stalled CDN body even when the adapter ignores AbortSignal",async()=>{
  vi.useFakeTimers();
  try{
    const cancel=vi.fn();
    const res=new Response(new ReadableStream({start(c){c.enqueue(bytes)},cancel}));
    Object.defineProperty(res,"url",{value:cdn()});
    download.mockResolvedValueOnce(res);
    const result=prepareReceivedRecordAttachmentBytes(params);
    await vi.advanceTimersByTimeAsync(10_001);
    expect(await result).toEqual({kind:"UNAVAILABLE"});
    expect(cancel).toHaveBeenCalledOnce();
    expect(res.body?.locked).toBe(false);
  }finally{vi.useRealTimers()}
});

it("uses the remaining URL lifetime after retrieval instead of starting another deadline",async()=>{
  vi.useFakeTimers();
  try{
    const cancel=vi.fn();
    file.expires_at=new Date(Date.now()+500).toISOString();
    download.mockImplementationOnce(async()=>{
      await new Promise(resolve=>setTimeout(resolve,300));
      const res=new Response(new ReadableStream({cancel}));
      Object.defineProperty(res,"url",{value:cdn()});
      return res;
    });
    const result=prepareReceivedRecordAttachmentBytes(params);
    await vi.advanceTimersByTimeAsync(501);
    expect(await result).toEqual({kind:"UNAVAILABLE"});
    expect(cancel).toHaveBeenCalledOnce();
  }finally{vi.useRealTimers()}
});

it.each(["reply+sce2-", "reply%2Bsce2-", "reply%252Bsce2-", "sce2-", "reply+", "reply+sc\n> e2-"])("keeps managed reply addresses out of download filenames (%s)",async prefix=>{
  const secret="a".repeat(48);
  const filename=prefix+secret+"@inbound.example.test.txt";
  const result=await prepareReceivedRecordAttachmentBytes({...params,persistedVerifiedMetadata:[{...metadata,filename}],
    providerList:list([{...file,filename}])});
  expect(result).toMatchObject({kind:"PREPARED",files:[{originalFilename:"Anhang.txt",sanitizedFilename:"Anhang.txt"}]});
  expect(JSON.stringify(result)).not.toContain(secret);
});
