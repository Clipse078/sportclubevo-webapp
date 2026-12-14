import {beforeEach,it,expect,vi} from "vitest";
import {checkClubcorner} from "@/app/(admin)/dashboard/mitglieder/import-actions";
const access=vi.hoisted(()=>vi.fn());const load=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/people/member-import-service",()=>({importAccess:access,runMemberImport:vi.fn()}));
vi.mock("@/lib/clubcorner/upload-snapshot",()=>({loadClubcornerUploadSnapshot:load}));
vi.mock("@/lib/permissions/resolve-request-any-permission",()=>({resolveRequestAnyPermission:vi.fn()}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:vi.fn(async()=>({id:"tenant-a",timezone:"UTC"}))}));
vi.mock("@/lib/db/prisma",()=>({prisma:{}}));vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
beforeEach(()=>{access.mockReset();load.mockReset();});
it("authenticates the public action before reading untrusted form data",async()=>{
 access.mockResolvedValue(null);const read=vi.fn();const data={getAll:read} as unknown as FormData;
 expect((await checkClubcorner("tenant-a",data)).ok).toBe(false);expect(read).not.toHaveBeenCalled();expect(load).not.toHaveBeenCalled();
 access.mockResolvedValue({tenantId:"tenant-a"});expect((await checkClubcorner("other",data)).ok).toBe(false);expect(read).not.toHaveBeenCalled();
});
it("rejects incomplete file sets without querying or returning a raw exception",async()=>{
 access.mockResolvedValue({tenantId:"tenant-a"});const result=await checkClubcorner("tenant-a",new FormData());expect(result.ok).toBe(false);expect(load).not.toHaveBeenCalled();if(!result.ok)expect(result.message).toContain("CSV-Dateien");
});
it("rejects oversized mapping metadata only after authorization",async()=>{
 access.mockResolvedValue(null);const data=new FormData();data.set("teamChoices","x".repeat(100001));
 const denied=await checkClubcorner("tenant-a",data);expect(denied.ok).toBe(false);if(!denied.ok)expect(denied.message).toContain("Berechtigung");expect(load).not.toHaveBeenCalled();
});
it("rejects oversized mapping metadata after validating the authenticated file set",async()=>{
 access.mockResolvedValue({tenantId:"tenant-a"});const data=new FormData();data.set("members",new File(["synthetic"],"members.csv"));data.set("players",new File(["synthetic"],"players.csv"));data.set("teamChoices","x".repeat(100001));
 const result=await checkClubcorner("tenant-a",data);expect(result.ok).toBe(false);expect(load).not.toHaveBeenCalled();if(!result.ok)expect("resetChoices" in result&&result.resetChoices).toBe(true);
});

it("rejects malformed duplicated and oversized detail metadata before snapshot queries",async()=>{
 access.mockResolvedValue({tenantId:"tenant-a"});
 for(const raw of ["{","x".repeat(100001)]){
  const data=new FormData();data.set("members",new File(["synthetic"],"members.csv"));data.set("players",new File(["synthetic"],"players.csv"));data.set("detailChoices",raw);
  const result=await checkClubcorner("tenant-a",data);expect(result.ok).toBe(false);expect(load).not.toHaveBeenCalled();if(!result.ok)expect("resetChoices" in result&&result.resetChoices).toBe(true);
 }
 const data=new FormData();data.set("members",new File(["synthetic"],"members.csv"));data.set("players",new File(["synthetic"],"players.csv"));data.append("detailChoices","{}");data.append("detailChoices","{}");
 expect((await checkClubcorner("tenant-a",data)).ok).toBe(false);expect(load).not.toHaveBeenCalled();
});

it("rejects malformed and duplicate role metadata before loading the tenant snapshot",async()=>{
 access.mockResolvedValue({tenantId:"tenant-a"});
 for(const raw of ["{","x".repeat(100001)]){
  const data=new FormData();data.set("members",new File(["synthetic"],"members.csv"));data.set("players",new File(["synthetic"],"players.csv"));data.set("roleChoices",raw);
  const result=await checkClubcorner("tenant-a",data);expect(result.ok).toBe(false);expect(load).not.toHaveBeenCalled();
 }
});
