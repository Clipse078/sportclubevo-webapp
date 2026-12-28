import { expect,it,vi } from "vitest";
const mocks=vi.hoisted(()=>({access:vi.fn(),findMany:vi.fn()}));
vi.mock("@/lib/tenant-documentation/tenant-documentation-api-actor",()=>({requireTenantDocumentationApiActor:mocks.access}));
vi.mock("@/lib/db/prisma",()=>({prisma:{tenantDocumentationSpace:{findMany:mocks.findMany}}}));
import {GET} from "../route";
it("only reads existing active tenant spaces; never seeds a space or grants on GET",async()=>{
  mocks.access.mockResolvedValue({ok:true,tenantId:"synthetic",actorUserId:"synthetic-user"});mocks.findMany.mockResolvedValue([]);
  const response=await GET();expect(response.status).toBe(200);expect(await response.json()).toEqual({spaces:[]});
  expect(mocks.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"synthetic"}}));
});
it("rejects denied access before reading",async()=>{
  mocks.findMany.mockClear();mocks.access.mockResolvedValue({ok:false,status:403,error:"Forbidden"});
  expect((await GET()).status).toBe(403);expect(mocks.findMany).not.toHaveBeenCalled();
});
