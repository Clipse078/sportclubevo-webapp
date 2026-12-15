import {beforeEach,it,expect,vi} from "vitest";
import {readClubcornerImportHolds} from "@/app/(admin)/dashboard/mitglieder/import-actions";
const {access,permission,findFirst}=vi.hoisted(()=>({access:vi.fn(),permission:vi.fn(),findFirst:vi.fn()}));
vi.mock("@/lib/people/member-import-service",()=>({importAccess:access,runMemberImport:vi.fn()}));
vi.mock("@/lib/permissions/resolve-request-any-permission",()=>({resolveRequestAnyPermission:permission}));
vi.mock("@/lib/db/prisma",()=>({prisma:{clubcornerImportRun:{findFirst}}}));vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
beforeEach(()=>vi.clearAllMocks());
it("denies held-source reads before database access for missing foreign or revoked import/audit permissions",async()=>{
 for(const current of [null,{tenantId:"foreign"}]){access.mockResolvedValue(current);expect((await readClubcornerImportHolds("tenant","run")).ok).toBe(false);expect(findFirst).not.toHaveBeenCalled();}
 access.mockResolvedValue({tenantId:"tenant"});permission.mockResolvedValue({kind:"forbidden"});expect((await readClubcornerImportHolds("tenant","run")).ok).toBe(false);expect(findFirst).not.toHaveBeenCalled();
});
it("returns no raw database errors or references when the tenant-bound run is unavailable",async()=>{
 access.mockResolvedValue({tenantId:"tenant"});permission.mockResolvedValue({kind:"granted"});findFirst.mockRejectedValue(Error("private-source-details"));
 expect(await readClubcornerImportHolds("tenant","run")).toEqual({ok:false});
});
