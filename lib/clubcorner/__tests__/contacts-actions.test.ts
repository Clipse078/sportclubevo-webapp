import {beforeEach,it,expect,vi} from "vitest";
import {readPersonImportedContacts} from "@/app/(admin)/dashboard/persons/import-contact-actions";
import {readClubcornerHistory} from "@/app/(admin)/dashboard/mitglieder/import-actions";
const {tenant,permission,contacts,history,access}=vi.hoisted(()=>({tenant:vi.fn(),permission:vi.fn(),contacts:vi.fn(),history:vi.fn(),access:vi.fn()}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:tenant}));
vi.mock("@/lib/permissions/resolve-request-any-permission",()=>({resolveRequestAnyPermission:permission}));
vi.mock("@/lib/people/import-contact-queries",()=>({readPersonImportContactSnapshots:contacts}));
vi.mock("@/lib/clubcorner/import-history",()=>({listClubcornerImportHistory:history}));
vi.mock("@/lib/people/member-import-service",()=>({importAccess:access,runMemberImport:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{}}));vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
beforeEach(()=>{vi.clearAllMocks();tenant.mockResolvedValue({id:"tenant-a",timezone:"Europe/Amsterdam"});permission.mockResolvedValue({kind:"granted"});contacts.mockResolvedValue([]);history.mockResolvedValue({entries:[],nextBefore:null});access.mockResolvedValue({tenantId:"tenant-a",actorUserId:"actor",today:"2026-12-14"});});
it("private source contacts require dedicated contact view permission before database reads",async()=>{
 permission.mockResolvedValue({kind:"forbidden"});expect((await readPersonImportedContacts("person")).ok).toBe(false);expect(contacts).not.toHaveBeenCalled();
 expect(permission).toHaveBeenCalledWith(["people.contact.view"],"tenant-a");
});
it("contact reads bind to the freshly active tenant and never a client-supplied tenant",async()=>{
 expect((await readPersonImportedContacts("person")).ok).toBe(true);expect(contacts).toHaveBeenLastCalledWith({},"tenant-a","person");
 tenant.mockResolvedValue({id:"tenant-b",timezone:"UTC"});await readPersonImportedContacts("person");expect(contacts).toHaveBeenLastCalledWith({},"tenant-b","person");
});
it("missing contact migration has an unavailable state without exposing raw database errors",async()=>{
 contacts.mockRejectedValue({code:"P2021",message:"PRIVATE DATABASE DETAIL"});
 const result=await readPersonImportedContacts("person");expect(result.ok).toBe(true);if(result.ok)expect(result.available).toBe(false);expect(JSON.stringify(result)).not.toContain("PRIVATE");
});
it("completed import history requires audit view and exact active tenant binding",async()=>{
 permission.mockResolvedValue({kind:"forbidden"});expect((await readClubcornerHistory("tenant-a")).ok).toBe(false);expect(history).not.toHaveBeenCalled();
 permission.mockResolvedValue({kind:"granted"});expect((await readClubcornerHistory("foreign")).ok).toBe(false);expect(history).not.toHaveBeenCalled();
 expect((await readClubcornerHistory("tenant-a")).ok).toBe(true);expect(permission).toHaveBeenCalledWith(["people.audit.view"],"tenant-a");expect(history).toHaveBeenCalledWith({},"tenant-a",undefined);
});
