import { beforeEach, expect, test, vi } from "vitest";
import { createHash } from "node:crypto";

const mocks=vi.hoisted(()=>({grant:vi.fn(),read:vi.fn(),write:vi.fn(),audit:vi.fn(),transaction:vi.fn(),access:vi.fn(),sponsor:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$queryRaw:mocks.read,$executeRaw:mocks.write,sponsorOrganisation:{findFirst:mocks.sponsor},$transaction:mocks.transaction}}));
vi.mock("@/lib/sponsoring/document-access",()=>({currentDocumentGrant:mocks.grant,documentAccess:mocks.access}));
import { GET, POST } from "../../app/(admin)/dashboard/sponsoring/[id]/documents/route";

const context={params:Promise.resolve({id:"s1"})};
const url="https://example.invalid/dashboard/sponsoring/s1/documents?file=f1";
const payload=Buffer.from("%PDF-1.4\n%%EOF");
const digest=createHash("sha256").update(payload).digest("hex");
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.grant.mockResolvedValue(true);
  mocks.transaction.mockImplementation(async run=>run({$executeRaw:mocks.write,auditLog:{create:mocks.audit}}));
  mocks.access.mockResolvedValue({tenant:{id:"tenant"},userId:"admin"});
  mocks.sponsor.mockResolvedValue({id:"s1"});
});
test("private attachment requires scoped clean digest, active sponsor and unarchived file",async()=>{
  mocks.read.mockResolvedValueOnce([{payload,digest}]).mockResolvedValueOnce([{allowed:true}]);
  const response=await GET(new Request(url),context);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-disposition")).toContain("attachment");
  expect(response.headers.get("cache-control")).toContain("no-store");
  const [strings,...params]=mocks.read.mock.calls[0];
  expect(params).toEqual(["tenant","s1","f1"]);
  for(const part of ["s.status='ACTIVE'","d.archived IS NULL","d.scan='CLEAN'",'d."scannedDigest"=d.digest'])expect(strings.join("")).toContain(part);
  mocks.read.mockResolvedValue([{payload,digest:"different"}]);
  expect((await GET(new Request(url),context)).status).toBe(404);
  mocks.read.mockResolvedValue([]);
  expect((await GET(new Request(url),context)).status).toBe(404);
});
test("unauthorised and cross-origin requests do not reach storage",async()=>{
  mocks.access.mockResolvedValue(null);
  expect((await GET(new Request(url),context)).status).toBe(404);
  expect((await POST(new Request(url,{method:"POST",headers:{origin:"https://example.invalid"}}),context)).status).toBe(404);
  expect((await POST(new Request(url,{method:"POST",headers:{origin:"https://other.invalid"}}),context)).status).toBe(404);
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.write).not.toHaveBeenCalled();
});
test("upload never grants itself clearance, non-PDF content rejected",async()=>{
  async function submit(content:string){
    const body=new FormData();
    body.set("action","add");body.set("title","Test");body.set("category","Unterzeichneter Vertrag");
    body.set("pdf",new File([content],"demo.pdf",{type:"application/pdf"}));
    const req=new Request(url,{method:"POST",body,headers:{origin:"https://example.invalid"}});
    req.headers.set("content-length",String((await req.clone().arrayBuffer()).byteLength));
    return POST(req,context);
  }
  expect((await submit("invalid")).status).toBe(400);
  expect(mocks.write).not.toHaveBeenCalled();
  mocks.write.mockResolvedValue(1);
  expect((await submit(payload.toString())).status).toBe(303);
  expect(mocks.write.mock.calls[0][0].join("")).not.toContain("CLEAN");
  expect(mocks.write.mock.calls[0]).toContain(digest);
});
test("archive and restore are tenant scoped and reject stale transitions",async()=>{
  for(const action of ["archive","restore"]){
    const body=new FormData();body.set("file","f1");body.set("action",action);
    const req=new Request(url,{method:"POST",body,headers:{origin:"https://example.invalid"}});
    req.headers.set("content-length",String((await req.clone().arrayBuffer()).byteLength));
    mocks.write.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    expect((await POST(req.clone(),context)).status).toBe(303);
    expect((await POST(req,context)).status).toBe(409);
    const [query,...params]=mocks.write.mock.calls.at(-1)!;
    expect(query.join("")).toContain("archived IS NULL");
    expect(params.slice(2)).toEqual(["f1","s1","tenant","s1","tenant",action==="archive"]);
  }
});
test("metadata cannot override scan state or mix actions, ambiguous downloads are denied",async()=>{
  for(const [key,value] of [["scan","CLEAN"],["action","restore"],["title","Test"]]){
    const body=new FormData();
    body.set("action","add");body.set("title","Test");body.set("category","Nachtrag");
    body.set("pdf",new File(["%PDF-1.5\n%%EOF"],"test.pdf",{type:"application/pdf"}));
    body.append(key,value);
    const req=new Request(url,{method:"POST",body,headers:{origin:"https://example.invalid"}});
    req.headers.set("content-length",String((await req.clone().arrayBuffer()).byteLength));
    expect((await POST(req,context)).status).toBe(400);
  }
  expect((await GET(new Request(url+"&file=f2"),context)).status).toBe(404);
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.write).not.toHaveBeenCalled();
});

test("inline form gets a bodyless private response only on a confirmed write",async()=>{
  const body=new FormData();body.set("file","f1");body.set("action","archive");
  const req=new Request(url,{method:"POST",body,headers:{origin:"https://example.invalid","X-SCE-Document-Request":"inline"}});
  req.headers.set("content-length",String((await req.clone().arrayBuffer()).byteLength));
  mocks.write.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
  const ok=await POST(req.clone(),context);
  expect(ok.status).toBe(204);
  expect(ok.headers.get("cache-control")).toContain("no-store");
  expect(await ok.text()).toBe("");
  expect((await POST(req.clone(),context)).status).toBe(409);
  mocks.access.mockResolvedValueOnce(null);
  expect((await POST(req,context)).status).toBe(404);
  expect(mocks.write).toHaveBeenCalledTimes(2);
});

test("a revoked grant after body or payload loading cannot release or mutate a PDF",async()=>{
  mocks.grant.mockResolvedValue(false);
  mocks.read.mockResolvedValue([{payload,digest}]);
  expect((await GET(new Request(url),context)).status).toBe(404);
  for(const action of ["add","archive","restore"]){
    const body=new FormData();
    body.set("action",action);
    if(action==="add"){
      body.set("title","Test");
      body.set("category","Offerte");
      body.set("pdf",new File(["%PDF-1.5\n%%EOF"],"test.pdf",{type:"application/pdf"}));
    }else body.set("file","f1");
    const req=new Request(url,{method:"POST",body,headers:{origin:"https://example.invalid"}});
    req.headers.set("content-length",String((await req.clone().arrayBuffer()).byteLength));
    expect((await POST(req,context)).status).toBe(404);
  }
  expect(mocks.grant.mock.calls.map(args=>args.slice(0,2))).toEqual(Array(4).fill(["tenant","admin"]));
  expect(mocks.write).not.toHaveBeenCalled();
});

test("archival, sponsor deactivation or withdrawal of clearance while loading prevents release",async()=>{
  mocks.read.mockResolvedValueOnce([{payload,digest}]).mockResolvedValueOnce([]);
  const response=await GET(new Request(url),context);
  expect(response.status).toBe(404);
  expect(response.headers.get("content-disposition")).toBeNull();
  expect(response.headers.get("cache-control")).toContain("no-store");
  const [sql,...values]=mocks.read.mock.calls[1];
  expect(values).toEqual(["tenant","s1","f1",digest]);
  const query=sql.join("");
  expect(query).not.toContain("payload");
  for(const part of ["s.status='ACTIVE'","d.archived IS NULL","d.scan='CLEAN'",'d."scannedDigest"=d.digest','d.digest='])
    expect(query).toContain(part);
});

test("revocation after final state query denies release",async()=>{
  mocks.read.mockResolvedValueOnce([{payload,digest}]).mockResolvedValueOnce([{allowed:true}]);
  mocks.grant.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  expect((await GET(new Request(url),context)).status).toBe(404);
});

test("declared Content-Length cannot hide a larger upload or trigger storage",async()=>{
  const body=new FormData();
  body.set("action","add");body.set("category","Offerte");body.set("title","Synthetic");
  body.set("pdf",new File(["%PDF-1.4\n%%EOF"],"test.pdf",{type:"application/pdf"}));
  const req=new Request(url,{method:"POST",body,headers:{origin:"https://example.invalid","content-length":"5"}});
  expect((await POST(req,context)).status).toBe(413);
  expect(mocks.write).not.toHaveBeenCalled();
});

test("truncated and invalid multipart streams fail with no mutation",async()=>{
  const body=new FormData();body.set("action","archive");body.set("file","f1");
  const req=new Request(url,{method:"POST",body,headers:{origin:"https://example.invalid"}});
  const actual=(await req.clone().arrayBuffer()).byteLength;
  req.headers.set("content-length",String(actual+1));
  expect((await POST(req,context)).status).toBe(400);
  const wrong=new Request(url,{method:"POST",body:"hello",headers:{origin:"https://example.invalid","content-length":"5","content-type":"text/plain"}});
  expect((await POST(wrong,context)).status).toBe(400);
  expect(mocks.write).not.toHaveBeenCalled();
});

test("oversized persisted payload is never offered for download even if its digest matches",async()=>{
  const bytes=Buffer.alloc(3*1024*1024+1);
  mocks.read.mockResolvedValue([{payload:bytes,digest:createHash("sha256").update(bytes).digest("hex")}]);
  expect((await GET(new Request(url),context)).status).toBe(404);
  expect(mocks.read).toHaveBeenCalledTimes(1);
});

test("storage errors produce a generic private response rather than a document release",async()=>{
  mocks.read.mockRejectedValueOnce(new Error("synthetic storage failure"));
  const response=await GET(new Request(url),context);
  expect(response.status).toBe(404);
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.text()).toBe("Nicht verfügbar");
});

test("private office filing accepts UTF-8 notes and rejects disguised files and unsupported executables",async()=>{
  async function submit(name:string,type:string,bytes:string){
    const form=new FormData();
    form.set("action","add");form.set("category","Korrespondenz");form.set("title","Vertragsnotiz");
    form.set("pdf",new File([bytes],name,{type}));
    const req=new Request(url,{method:"POST",headers:{origin:"https://example.invalid"},body:form});
    req.headers.set("content-length",String((await req.clone().arrayBuffer()).byteLength));
    return POST(req,context);
  }
  expect((await submit("brief.exe","application/octet-stream","hello world")).status).toBe(400);
  expect((await submit("brief.docx","application/vnd.openxmlformats-officedocument.wordprocessingml.document","hello world")).status).toBe(400);
  expect(mocks.write).not.toHaveBeenCalled();
  mocks.write.mockResolvedValue(1);
  expect((await submit("brief.txt","text/plain","Vertrag vom 28. Dezember")).status).toBe(303);
  expect(mocks.write).toHaveBeenCalledTimes(1);
});
