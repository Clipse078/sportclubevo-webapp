import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET } from "../route";
const m=vi.hoisted(()=>({tenant:vi.fn(),rights:vi.fn(),process:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{tenant:{findFirst:m.tenant}}}));
vi.mock("@/lib/server/external-side-effect-policy",()=>({isExternalSideEffectConfigured:()=>true}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readFreshRecordSources:m.rights}));
vi.mock("@/lib/finance/invoicing/runs",()=>({processNext:m.process}));
const request=()=>new Request("http://127.0.0.1/api/cron/club-invoice-runs",{headers:{authorization:"Bearer synthetic-test"}});
beforeEach(()=>{
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET","synthetic-test");
  m.tenant.mockResolvedValue({key:"club-a"});
});
afterEach(()=>vi.unstubAllEnvs());
it("requires a fresh active actor membership and preserves explicit tenant DENY in queued invoice authority",async()=>{
  m.rights.mockResolvedValue({platform:["finance.admin","people.contact.view"],tenant:["finance.view","people.view","people.contact.manage"],denied:new Set(["people.contact.view"])});
  m.process.mockImplementationOnce(async (_db:unknown, permission:(tenantId:string,userId:string)=>Promise<unknown>)=>{
    expect(await permission("tenant-a","actor")).toEqual({
      permissionKeys:new Set(["finance.admin","finance.view","people.view","people.contact.manage"]),
      deniedPermissionKeys:new Set(["people.contact.view"]),
    });
    return "idle";
  });
  expect((await GET(request())).status).toBe(200);
  expect(m.rights).toHaveBeenCalledWith(expect.anything(),{tenantId:"tenant-a",tenantKey:"club-a",userId:"actor"});
});
it("returns no issuance permissions when the actor no longer has an active membership",async()=>{
  m.rights.mockResolvedValue(null);
  m.process.mockImplementationOnce(async (_db:unknown,permission:(tenantId:string,userId:string)=>Promise<unknown>)=>{
    expect(await permission("tenant-a","actor")).toEqual(new Set());
    return "idle";
  });
  expect((await GET(request())).status).toBe(200);
});
