import {beforeEach,test,expect,vi} from "vitest";
import {createHash} from "node:crypto";
import type {RecordByteScanner} from "../communication/record-attachment-scanner";
const mocks=vi.hoisted(()=>({read:vi.fn(),write:vi.fn(),audit:vi.fn(),transaction:vi.fn(),access:vi.fn(),session:vi.fn(),account:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$queryRaw:mocks.read,$executeRaw:mocks.write,$transaction:mocks.transaction,user:{findFirst:mocks.account}}}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:mocks.session}));
vi.mock("./sponsor-route-access",()=>({requireSponsorRouteAccess:mocks.access}));
import {scanPendingSponsorDocument} from "./private-document-scan";
const payload=Buffer.from("%PDF-1.4\n%%EOF");
const digest=createHash("sha256").update(payload).digest("hex");
const providerId="local_fixture";
const scanner:RecordByteScanner={
  providerId,
  scan:async({bytes,requestId})=>({providerId,requestId,outcome:"CLEAN",checksumSha256:createHash("sha256").update(bytes).digest("hex")})
};
const check=(provider:RecordByteScanner|null=scanner)=>scanPendingSponsorDocument("s","d",provider,providerId);
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({user:{id:"a"}});
  mocks.access.mockResolvedValue({canChangeSponsorStatus:true,tenant:{id:"t"},userId:"a"});
  mocks.account.mockResolvedValue({id:"a"});
  mocks.read.mockResolvedValue([{payload,digest}]);
  mocks.write.mockResolvedValue(1);
  mocks.transaction.mockImplementation(async run=>run({$executeRaw:mocks.write,user:{findFirst:mocks.account},auditLog:{create:mocks.audit}}));
});
test("missing scanner or privilege, impersonation and mismatched actor never fetch private bytes",async()=>{
  expect(await check(null)).toBe("unavailable");
  expect(await check({...scanner,providerId:"other"})).toBe("unavailable");
  for(const user of [{id:"b"},{id:"a",isImpersonating:true},{id:"a",effectiveUserId:"b"}]){
    mocks.session.mockResolvedValueOnce({user});
    expect(await check()).toBe("unavailable");
  }
  mocks.account.mockResolvedValueOnce(null);
  expect(await check()).toBe("unavailable");
  const where=mocks.account.mock.calls[0][0].where;
  expect(where.tenantMemberships.some).toMatchObject({tenantId:"t",isActive:true});
  expect(where.userRoles.some).toMatchObject({tenantId:"t",orgUnitId:null,role:{scope:"TENANT",isArchived:false,isTemplate:false}});
  mocks.access.mockResolvedValueOnce({canChangeSponsorStatus:false});
  expect(await check()).toBe("unavailable");
  expect(mocks.read).not.toHaveBeenCalled();
});
test("no digest match, request binding or conclusive evidence leaves the object pending",async()=>{
  mocks.read.mockResolvedValueOnce([{payload,digest:"mismatch"}]);
  expect(await check()).toBe("pending");
  expect(await check({...scanner,scan:async()=>{throw Error("offline")}})).toBe("pending");
  expect(await check({...scanner,scan:async x=>({...await scanner.scan(x),requestId:"wrong"})})).toBe("pending");
  expect(await check({...scanner,scan:async x=>({...await scanner.scan(x),checksumSha256:"wrong"})})).toBe("pending");
  expect(await check({...scanner,scan:async x=>({...await scanner.scan(x),outcome:"FAILED",errorClass:"test"})})).toBe("pending");
  expect(mocks.write).not.toHaveBeenCalled();
});
test("only current pending bytes with valid evidence may transition and infections are rejected",async()=>{
  expect(await check()).toBe("CLEAN");
  const [query,...args]=mocks.write.mock.calls[0];
  expect(args).toEqual(["CLEAN",digest,"t","s","d",digest,payload]);
  expect(mocks.read.mock.calls[0].slice(1)).toEqual(["t","s","d"]);
  for(const guard of ["d.scan='PENDING'","d.archived IS NULL","s.status='ACTIVE'","d.payload="])expect(query.join("")).toContain(guard);
  mocks.write.mockResolvedValueOnce(0);
  expect(await check()).toBe("unavailable");
  expect(await check({...scanner,scan:async x=>({...await scanner.scan(x),outcome:"INFECTED"})})).toBe("REJECTED");
});

test("a role revoked during inspection cannot release the file",async()=>{
  mocks.account.mockResolvedValueOnce({id:"a"}).mockResolvedValueOnce({id:"a"}).mockResolvedValueOnce(null);
  expect(await check()).toBe("unavailable");
  expect(mocks.account).toHaveBeenCalledTimes(3);
  expect(mocks.write).not.toHaveBeenCalled();
});

test("out-of-bounds stored data is never passed to the scanner",async()=>{
  const scan=vi.fn(scanner.scan);
  for(const size of [7,3*1024*1024+1]){
    const bytes=Buffer.alloc(size);
    mocks.read.mockResolvedValueOnce([{payload:bytes,digest:createHash("sha256").update(bytes).digest("hex")}]);
    expect(await check({...scanner,scan})).toBe("unavailable");
  }
  expect(scan).not.toHaveBeenCalled();
  expect(mocks.write).not.toHaveBeenCalled();
});
