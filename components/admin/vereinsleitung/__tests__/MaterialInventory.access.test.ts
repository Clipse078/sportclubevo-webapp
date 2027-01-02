import { beforeEach, expect, it, vi } from "vitest";
import MaterialLayout from "@/app/(admin)/vereinsleitung/material/layout";
import { PERMISSIONS } from "@/lib/permissions/permissions";

// Exercise the real layout, both guards and the effective-permission resolver.
// Only session, request membership/rights, role reads and navigation are fixtures.
const m = vi.hoisted(() => ({
  session: vi.fn(), member: vi.fn(), rights: vi.fn(), assignment: vi.fn(), platform: vi.fn(), tenant: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("not found"); },
  redirect: () => { throw new Error("redirect"); },
}));
vi.mock("@/lib/auth/get-request-auth-session", () => ({getRequestAuthSession:m.session}));
vi.mock("@/lib/permissions/active-render-membership", () => ({getActiveRenderMembership:m.member}));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({getRequestEffectivePermissions:m.rights}));
vi.mock("@/lib/db/prisma", () => ({prisma:{userRole:{findFirst:m.assignment},tenant:{findUnique:m.tenant}}}));
vi.mock("@/lib/security/platform-superadmin", () => ({isUsablePlatformSuperAdmin:m.platform}));

const session = {user:{id:"operator",effectiveUserId:"delegate",activeTenantId:"club-a"}};
const open = () => MaterialLayout({children:"material"});
// Explicitly independent expected predicates: no import of the implementation's
// query builders, so a relaxed role or tenant clause fails this contract.
const expectedAssignmentRead = {
  where: { OR: [
    {
      userId: "delegate", orgUnitId: null, scopeMode: null,
      user: { isActive: true },
      role: { isTemplate: false, isArchived: false, canAccessVereinsleitung: true },
      OR: [
        { tenantId: null, role: { scope: "PLATFORM", tenantId: null } },
        { tenantId: "club-a", role: { scope: "TENANT", tenantId: "club-a" } },
      ],
    },
    {
      userId: "delegate", tenantId: "club-a", orgUnitId: null, scopeMode: null,
      role: { key: "club_admin__club-key", tenantId: "club-a", scope: "TENANT",
        isSystem: true, isTemplate: false, isArchived: false },
      tenant: { key: "club-key", status: "ACTIVE" },
      user: { isActive: true, tenantMemberships: { some: { tenantId: "club-a", isActive: true } } },
    },
  ] },
  select: { id: true },
};
beforeEach(() => {
  vi.resetAllMocks();
  m.session.mockResolvedValue(session);
  m.member.mockImplementation(async (_,userId,tenantId) =>
    userId==="delegate" && tenantId==="club-a" ? {tenant:{key:"club-key"}} : null);
  m.tenant.mockResolvedValue(null);
  m.platform.mockResolvedValue(false);
  m.assignment.mockResolvedValue({id:"board-role"});
  m.rights.mockResolvedValue({tenant:[PERMISSIONS.MEETINGS_MANAGE],platform:[]});
});

it.each([PERMISSIONS.MEETINGS_MANAGE,PERMISSIONS.TARGETS_MANAGE])("checks the effective actor and both tenant boundaries with %s",async permission=>{
  m.rights.mockResolvedValue({tenant:[permission],platform:[]});
  expect(await open()).toBe("material");
  expect(m.rights).toHaveBeenCalledWith("delegate","club-a");
  expect(m.member).toHaveBeenCalledWith(expect.anything(),"delegate","club-a");
  expect(m.assignment).toHaveBeenCalledTimes(1);
  expect(m.assignment).toHaveBeenCalledWith(expectedAssignmentRead);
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
  expect(m.assignment).not.toHaveBeenCalled();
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
it("checks the second gate even for an active materialized club admin",async()=>{
  m.assignment.mockImplementation(async args => {
    expect(args).toEqual(expectedAssignmentRead);
    return {id:"materialized-admin"};
  });
  expect(await open()).toBe("material");
  expect(m.assignment).toHaveBeenCalledTimes(1);
  expect(m.rights).toHaveBeenCalledWith("delegate","club-a");
  m.rights.mockResolvedValue({tenant:[],platform:[]});
  await expect(open()).rejects.toThrow("not found");
});
it("requires a live active tenant even for a usable platform superadmin",async()=>{
  m.platform.mockResolvedValue(true);
  await expect(open()).rejects.toThrow("not found");
  expect(m.tenant).toHaveBeenCalledWith({where:{id:"club-a",status:"ACTIVE"},select:{id:true}});
  expect(m.member).not.toHaveBeenCalled();
  expect(m.assignment).not.toHaveBeenCalled();
  expect(m.rights).not.toHaveBeenCalled();
});
it("checks the management permission for a platform superadmin in an active tenant",async()=>{
  m.platform.mockResolvedValue(true);
  m.tenant.mockResolvedValue({id:"club-a"});
  expect(await open()).toBe("material");
  expect(m.rights).toHaveBeenCalledWith("delegate","club-a");
  expect(m.assignment).not.toHaveBeenCalled();
  m.rights.mockResolvedValue({tenant:[],platform:[]});
  await expect(open()).rejects.toThrow("not found");
});
