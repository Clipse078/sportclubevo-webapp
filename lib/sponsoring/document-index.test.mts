import {beforeEach,expect,test,vi} from "vitest";
const mocks=vi.hoisted(()=>({read:vi.fn(),access:vi.fn(),grant:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$queryRaw:mocks.read}}));
vi.mock("./document-access",()=>({documentAccess:mocks.access,currentDocumentGrant:mocks.grant}));
import {documentIndex} from "./document-index";

const row={id:"f1",title:"Test",category:"Nachtrag",bytes:1300,created:new Date("2026-12-25T12:00:00Z"),
  scan:"CLEAN",verified:true,archived:null,author:"private",payload:"secret",digest:"digest"};
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({tenant:{id:"club"},userId:"manager"});
  mocks.grant.mockResolvedValue(true);
});
test("denied or withdrawn document access never returns private titles",async()=>{
  mocks.access.mockResolvedValueOnce(null);
  expect(await documentIndex("s1",true)).toBeNull();
  expect(mocks.read).not.toHaveBeenCalled();
  mocks.read.mockResolvedValueOnce([{ready:true}]).mockResolvedValueOnce([row]);
  mocks.grant.mockResolvedValueOnce(false);
  expect(await documentIndex("s1",true)).toBeNull();
  expect(mocks.grant).toHaveBeenCalledWith("club","manager");
});
test("index restricts fields and requires a current matching clearance on the active sponsor",async()=>{
  mocks.read.mockResolvedValueOnce([{ready:true}]).mockResolvedValueOnce([
    row,{...row,scan:"PENDING"},{...row,verified:null},{...row,scan:"REJECTED"},{...row,archived:new Date()}
  ]);
  const index=await documentIndex("s1",true);
  if(!index?.ready)throw Error("Missing index");
  expect(index.entries.map(e=>e.state)).toEqual(["ready","pending","blocked","blocked","archived"]);
  expect(Object.keys(index.entries[0]!).sort()).toEqual(["category","date","id","sizeKb","state","title"]);
  const [sql,...args]=mocks.read.mock.calls[1]!;
  expect(args).toEqual(["club","s1"]);
  for(const part of ['s."tenantId"=d.tenant',"s.status='ACTIVE'",'d."scannedDigest"=d.digest',"d.archived IS NULL"])
    expect(sql.join("")).toContain(part);
  mocks.read.mockResolvedValueOnce([{ready:true}]).mockResolvedValueOnce([row]);
  const disabled=await documentIndex("s1",false);
  expect(disabled?.ready&&disabled.entries[0]?.state).toBe("blocked");
});
test("the upload day follows the current club even across midnight",async()=>{
  const upload={...row,created:new Date("2026-12-25T23:45:00Z")};
  for(const [zone,day] of [["Europe/Zurich","26.12."],["Invalid/Zone","25.12."]]){
    mocks.read.mockResolvedValueOnce([{ready:true,zone}]).mockResolvedValueOnce([upload]);
    const index=await documentIndex("s1",true);
    expect(index?.ready&&index.entries[0]?.date).toContain(day);
  }
  expect(mocks.read.mock.calls[0]?.slice(1)).toEqual(["club"]);
});
test("missing storage never triggers a document query",async()=>{
  mocks.read.mockResolvedValueOnce([{ready:false}]);
  expect(await documentIndex("s1",true)).toEqual({ready:false});
  expect(mocks.read).toHaveBeenCalledTimes(1);
});

test("withdrawn grant also hides an empty or unavailable document collection",async()=>{
  mocks.grant.mockResolvedValue(false);
  mocks.read.mockResolvedValueOnce([{ready:true}]).mockResolvedValueOnce([]);
  expect(await documentIndex("s1",true)).toBeNull();
  mocks.read.mockResolvedValueOnce([{ready:false}]);
  expect(await documentIndex("s1",true)).toBeNull();
});
