import { beforeEach, expect, it, vi } from "vitest";
import MaterialLayout from "@/app/(admin)/vereinsleitung/material/layout";
import { PERMISSIONS } from "@/lib/permissions/permissions";

// Exercise the real layout, both guards and the effective-permission resolver.
// Only session, request membership/rights, role reads and navigation are fixtures.
const m = vi.hoisted(() => ({
  session: vi.fn(), member: vi.fn(), rights: vi.fn(), assignment: vi.fn(), admin: vi.fn(), platform: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("not found"); },
  redirect: () => { throw new Error("redirect"); },
}));
vi.mock("@/lib/auth/get-request-auth-session", () => ({getRequestAuthSession:m.session}));
vi.mock("@/lib/permissions/active-render-membership", () => ({getActiveRenderMembership:m.member}));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({getRequestEffectivePermissions:m.rights}));
vi.mock("@/lib/db/prisma", () => ({prisma:{userRole:{findFirst:m.assignment}}}));
vi.mock("@/lib/security/platform-superadmin", () => ({isUsablePlatformSuperAdmin:m.platform}));
vi.mock("@/lib/roles/is-tenant-club-admin", () => ({isTenantClubAdmin:m.admin}));

const session = {user:{id:"operator",effectiveUserId:"delegate",activeTenantId:"club-a"}};
const open = () => MaterialLayout({children:"material"});
beforeEach(() => {
  vi.resetAllMocks();
  m.session.mockResolvedValue(session);
  m.member.mockImplementation(async (_,userId,tenantId) =>
    userId==="delegate" && tenantId==="club-a" ? {tenant:{key:"club-key"}} : null);
  m.admin.mockResolvedValue(false);
  m.platform.mockResolvedValue(false);
  m.assignment.mockResolvedValue({id:"board-role"});
  m.rights.mockResolvedValue({tenant:[PERMISSIONS.MEETINGS_MANAGE],platform:[]});
});

it.each([PERMISSIONS.MEETINGS_MANAGE,PERMISSIONS.TARGETS_MANAGE])("checks the effective actor and both tenant boundaries with %s",async permission=>{
  m.rights.mockResolvedValue({tenant:[permission],platform:[]});
  expect(await open()).toBe("material");
  expect(m.rights).toHaveBeenCalledWith("delegate","club-a");
  expect(m.assignment).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({
    userId:"delegate", orgUnitId:null,scopeMode:null,user:{isActive:true},role:{isTemplate:false,isArchived:false,canAccessVereinsleitung:true},
    OR:[{tenantId:null,role:{scope:"PLATFORM",tenantId:null}},
        {tenantId:"club-a",role:{scope:"TENANT",tenantId:"club-a"}}],
  })}));
});
it.each([null,{user:{id:"operator"}},{user:{...session.user,activeTenantId:"club-b"}}])("blocks missing session or out-of-scope club %#",async candidate=>{
  m.session.mockResolvedValue(candidate);
  await expect(open()).rejects.toThrow("not found");
  expect(m.rights).not.toHaveBeenCalled();
  expect(m.assignment).not.toHaveBeenCalled();
});
it("stops at inactive membership, before admin and grant reads",async()=>{
  m.member.mockResolvedValue(null);
  await expect(open()).rejects.toThrow("not found");
  expect(m.admin).not.toHaveBeenCalled();
  expect(m.rights).not.toHaveBeenCalled();
});
it("does not expose the material layout to a pilot reader even with workspace access",async()=>{
  m.rights.mockResolvedValue({tenant:[PERMISSIONS.MEETINGS_VIEW,PERMISSIONS.TARGETS_VIEW],platform:[]});
  await expect(open()).rejects.toThrow("not found");
});
it("does not use a management grant alone to admit a non-board user",async()=>{
  m.assignment.mockResolvedValue(null);
  await expect(open()).rejects.toThrow("not found");
  expect(m.rights).not.toHaveBeenCalled();
});
it("checks the second gate even for an active club admin",async()=>{
  m.admin.mockResolvedValue(true);
  expect(await open()).toBe("material");
  expect(m.admin).toHaveBeenCalledWith("delegate","club-a","club-key");
  expect(m.assignment).not.toHaveBeenCalled();
  m.rights.mockResolvedValue({tenant:[],platform:[]});
  await expect(open()).rejects.toThrow("not found");
});
