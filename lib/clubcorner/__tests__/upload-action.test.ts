import {beforeEach,it,expect,vi} from "vitest";
import {checkClubcorner} from "@/app/(admin)/dashboard/mitglieder/import-actions";
const access=vi.hoisted(()=>vi.fn());const load=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/people/member-import-service",()=>({importAccess:access,runMemberImport:vi.fn()}));
vi.mock("@/lib/clubcorner/upload-snapshot",()=>({loadClubcornerUploadSnapshot:load}));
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
