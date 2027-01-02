import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  tenantMembershipFindFirst: vi.fn(),
  tenantFindUnique: vi.fn(),
  userRoleFindFirst: vi.fn(),
  isUsablePlatformSuperAdmin: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    tenantMembership: { findFirst: mocks.tenantMembershipFindFirst },
    tenant: { findUnique: mocks.tenantFindUnique },
    userRole: { findFirst: mocks.userRoleFindFirst },
  },
}));

vi.mock("@/lib/security/platform-superadmin", () => ({
  isUsablePlatformSuperAdmin: mocks.isUsablePlatformSuperAdmin,
  PLATFORM_SUPERADMIN_ROLE_KEY: "super_admin",
}));

import { hasVereinsleitungAssignment, userHasVereinsleitungWorkspaceAccess } from "@/lib/permissions/vereinsleitung-workspace-access";

describe("userHasVereinsleitungWorkspaceAccess (SCE-CD-01R2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isUsablePlatformSuperAdmin.mockResolvedValue(false);
    mocks.tenantFindUnique.mockResolvedValue({ id: "tenant-1" });
    mocks.tenantMembershipFindFirst.mockResolvedValue({
      tenant: { key: "fc-demo" },
    });
    mocks.userRoleFindFirst.mockResolvedValue(null);
  });

  it("allows SCE platform superadmin without tenant membership lookup", async () => {
    mocks.isUsablePlatformSuperAdmin.mockResolvedValue(true);
    await expect(
      userHasVereinsleitungWorkspaceAccess("super-1", "tenant-1"),
    ).resolves.toBe(true);
    expect(mocks.tenantMembershipFindFirst).not.toHaveBeenCalled();
    expect(mocks.tenantFindUnique).toHaveBeenCalledWith({ where: { id: "tenant-1", status: "ACTIVE" }, select: { id: true } });
  });

  it("denies unprivileged users without VL flag, club admin, or superadmin", async () => {
    await expect(
      userHasVereinsleitungWorkspaceAccess("user-1", "tenant-1"),
    ).resolves.toBe(false);
    expect(mocks.userRoleFindFirst).toHaveBeenCalledOnce();
  });

  it("allows materialized tenant Club Admin within their club", async () => {
    mocks.userRoleFindFirst.mockResolvedValue({ id: "admin-assignment" });
    await expect(
      userHasVereinsleitungWorkspaceAccess("club-admin-1", "tenant-1"),
    ).resolves.toBe(true);
    expect(mocks.userRoleFindFirst).toHaveBeenCalledOnce();
  });

  it("denies superadmin access to an inactive or missing tenant", async () => {
    mocks.isUsablePlatformSuperAdmin.mockResolvedValue(true);
    mocks.tenantFindUnique.mockResolvedValue(null);
    await expect(userHasVereinsleitungWorkspaceAccess("super-1", "closed-tenant")).resolves.toBe(false);
  });

  it("allows explicitly authorized VL role holders", async () => {
    mocks.userRoleFindFirst.mockResolvedValue({ id: "ur-1" });
    await expect(
      userHasVereinsleitungWorkspaceAccess("vl-1", "tenant-1"),
    ).resolves.toBe(true);
    expect(mocks.userRoleFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { OR: expect.arrayContaining([expect.objectContaining({
        userId: "vl-1", orgUnitId: null, scopeMode: null, user: { isActive: true },
        role: { isTemplate: false, isArchived: false, canAccessVereinsleitung: true },
        OR: [ {tenantId:null,role:{scope:"PLATFORM",tenantId:null}}, {tenantId:"tenant-1",role:{scope:"TENANT",tenantId:"tenant-1"}} ],
      })]) },
    }));
  });

  it("denies when tenant membership is missing (non-superadmin)", async () => {
    mocks.tenantMembershipFindFirst.mockResolvedValue(null);
    await expect(
      userHasVereinsleitungWorkspaceAccess("user-1", "tenant-1"),
    ).resolves.toBe(false);
    expect(mocks.userRoleFindFirst).not.toHaveBeenCalled();
  });

  it("scopes club admin check to the active tenant key", async () => {
    await userHasVereinsleitungWorkspaceAccess("user-1", "tenant-1");
    expect(mocks.userRoleFindFirst).toHaveBeenCalledOnce();
    expect(mocks.userRoleFindFirst).toHaveBeenCalledWith({where:{OR:expect.arrayContaining([{
      userId:"user-1", tenantId:"tenant-1", orgUnitId:null, scopeMode:null,
      role:{key:"club_admin__fc-demo",tenantId:"tenant-1",scope:"TENANT",isSystem:true,isTemplate:false,isArchived:false},
      tenant:{key:"fc-demo",status:"ACTIVE"},
      user:{isActive:true,tenantMemberships:{some:{tenantId:"tenant-1",isActive:true}}},
    }])},select:{id:true}});
  });
  it("uses the exact same unscoped live VL predicate in a transaction",async()=>{
    await userHasVereinsleitungWorkspaceAccess("user-1","tenant-1");
    const fromCombined=mocks.userRoleFindFirst.mock.calls[0][0].where.OR[0];
    const standalone=vi.fn().mockResolvedValue({id:"flag-1"});
    const db={userRole:{findFirst:standalone}} as unknown as Parameters<typeof hasVereinsleitungAssignment>[0];
    expect(await hasVereinsleitungAssignment(db,"user-1","tenant-1")).toBe(true);
    expect(standalone).toHaveBeenCalledWith({where:fromCombined,select:{id:true}});
  });
});
