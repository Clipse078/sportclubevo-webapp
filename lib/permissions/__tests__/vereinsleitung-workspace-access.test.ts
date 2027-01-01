import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  tenantMembershipFindFirst: vi.fn(),
  tenantFindUnique: vi.fn(),
  userRoleFindFirst: vi.fn(),
  userRoleFindMany: vi.fn(),
  queryRaw: vi.fn(),
  isUsablePlatformSuperAdmin: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    $queryRaw: mocks.queryRaw,
    tenantMembership: { findFirst: mocks.tenantMembershipFindFirst },
    tenant: { findUnique: mocks.tenantFindUnique },
    userRole: { findFirst: mocks.userRoleFindFirst, findMany: mocks.userRoleFindMany },
  },
}));

vi.mock("@/lib/security/platform-superadmin", () => ({
  isUsablePlatformSuperAdmin: mocks.isUsablePlatformSuperAdmin,
  PLATFORM_SUPERADMIN_ROLE_KEY: "super_admin",
}));

import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { hasVereinsleitungAssignment, userHasVereinsleitungWorkspaceAccess, userHasVereinsleitungNavigationAccess } from "@/lib/permissions/vereinsleitung-workspace-access";

describe("userHasVereinsleitungWorkspaceAccess (SCE-CD-01R2)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isUsablePlatformSuperAdmin.mockResolvedValue(false);
    mocks.tenantFindUnique.mockResolvedValue({ id: "tenant-1" });
    mocks.tenantMembershipFindFirst.mockResolvedValue({
      tenant: { key: "fc-demo" },
    });
    mocks.userRoleFindFirst.mockResolvedValue(null);
    mocks.userRoleFindMany.mockResolvedValue([]);
    mocks.queryRaw.mockResolvedValue([{membershipId:"member-1",tenantKey:"fc-demo",roles:[],overrides:[]}]);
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
  const snapshot = (userId:string, tenantId:string|null, role: {key:string;isSystem?:boolean;canAccessVereinsleitung?:boolean}, active=true) => (
    [{ membershipId:active?"member-1":null, tenantKey:active?"fc-demo":null, overrides:[],
      roles:[{userId,tenantId,role:{key:role.key,isSystem:role.isSystem??false,
        canAccessVereinsleitung:role.canAccessVereinsleitung??false,rolePermissions:[]}}] }]
  );

  it("reuses the active unscoped platform role read only for the shell projection", async () => {
    mocks.queryRaw.mockResolvedValue(snapshot("shell-super",null,{key:"super_admin"},false));
    await expect(userHasVereinsleitungNavigationAccess("shell-super","tenant-1")).resolves.toBe(true);
    expect(mocks.isUsablePlatformSuperAdmin).not.toHaveBeenCalled();
    const [pieces,...bound] = mocks.queryRaw.mock.calls[0];
    const sql=pieces.join("?");
    expect(sql).toContain('u."isActive" = true');
    expect(sql).toContain('ur."tenantId" IS NULL AND r."tenantId" IS NULL AND r."scope" = \'PLATFORM\'');
    expect(sql).toContain('ur."orgUnitId" IS NULL AND ur."scopeMode" IS NULL');
    expect(sql).toContain('r."isArchived" = false AND r."isTemplate" = false');
    expect(bound).toEqual(["shell-super","tenant-1","tenant-1","tenant-1","tenant-1"]);
    expect(mocks.tenantFindUnique).toHaveBeenCalledWith({where:{id:"tenant-1",status:"ACTIVE"},select:{id:true}});
    mocks.tenantFindUnique.mockResolvedValue(null);
    await expect(userHasVereinsleitungNavigationAccess("shell-super","closed-tenant")).resolves.toBe(false);
    expect(mocks.userRoleFindMany).not.toHaveBeenCalled();
  });

  it("projects ordinary navigation from the same live role rows, without a second assignment read", async () => {
    mocks.queryRaw.mockResolvedValue(snapshot("shell-denied","tenant-1",{key:"super_admin"}));
    await expect(userHasVereinsleitungNavigationAccess("shell-denied","tenant-1")).resolves.toBe(false);
    mocks.queryRaw.mockResolvedValue(snapshot("shell-granted","tenant-1",{key:"board",canAccessVereinsleitung:true}));
    await expect(userHasVereinsleitungNavigationAccess("shell-granted","tenant-1")).resolves.toBe(true);
    const [pieces,...bound] = mocks.queryRaw.mock.calls[1];
    const sql=pieces.join("?");
    expect(sql).toContain('ur."tenantId" = ? AND r."tenantId" = ? AND r."scope" = \'TENANT\'');
    expect(sql).toContain('r."canAccessVereinsleitung"');
    expect(sql).toContain('m."isActive" = true');
    expect(sql).toContain('t."status" = \'ACTIVE\'');
    expect(bound).toEqual(["shell-granted","tenant-1","tenant-1","tenant-1","tenant-1"]);
    mocks.queryRaw.mockResolvedValue(snapshot("shell-inactive","tenant-1",{key:"board",canAccessVereinsleitung:true},false));
    await expect(userHasVereinsleitungNavigationAccess("shell-inactive","tenant-1")).resolves.toBe(false);
    expect(mocks.userRoleFindFirst).not.toHaveBeenCalled();
    expect(mocks.userRoleFindMany).not.toHaveBeenCalled();
    expect(mocks.tenantMembershipFindFirst).not.toHaveBeenCalled();
    expect(mocks.isUsablePlatformSuperAdmin).not.toHaveBeenCalled();
    expect(mocks.tenantFindUnique).not.toHaveBeenCalled();
  });

  it("allows only the exact materialized system admin of the current tenant", async () => {
    for (const [user, tenantId, key, isSystem, expected] of [
      ["correct","tenant-1","club_admin__fc-demo",true,true],
      ["wrong-key","tenant-1","club_admin__other",true,false],
      ["non-system","tenant-1","club_admin__fc-demo",false,false],
      ["platform",null,"club_admin__fc-demo",true,false],
    ] as const) {
      mocks.queryRaw.mockResolvedValue(snapshot(user,tenantId,{key,isSystem}));
      await expect(userHasVereinsleitungNavigationAccess(user,"tenant-1")).resolves.toBe(expected);
    }
    mocks.queryRaw.mockResolvedValue(snapshot("foreign","tenant-2",{key:"club_admin__fc-demo",isSystem:true}));
    await expect(userHasVereinsleitungNavigationAccess("foreign","tenant-1")).rejects.toThrow("Invalid render permission snapshot");
    expect(mocks.userRoleFindFirst).not.toHaveBeenCalled();
  });

  it("allows an unscoped flagged platform role only for a current member and rejects foreign tenant rows", async () => {
    mocks.queryRaw.mockResolvedValue(snapshot("platform-board",null,{key:"board",canAccessVereinsleitung:true}));
    await expect(userHasVereinsleitungNavigationAccess("platform-board","tenant-1")).resolves.toBe(true);
    mocks.queryRaw.mockResolvedValue(snapshot("platform-board-inactive",null,{key:"board",canAccessVereinsleitung:true},false));
    await expect(userHasVereinsleitungNavigationAccess("platform-board-inactive","tenant-1")).resolves.toBe(false);
    mocks.queryRaw.mockResolvedValue(snapshot("foreign-board","tenant-2",{key:"board",canAccessVereinsleitung:true}));
    await expect(userHasVereinsleitungNavigationAccess("foreign-board","tenant-1")).rejects.toThrow("Invalid render permission snapshot");
    expect(mocks.userRoleFindFirst).not.toHaveBeenCalled();
  });

  it("fails closed on incomplete permission source data or a failed query", async () => {
    mocks.queryRaw.mockResolvedValue([{ membershipId:"member-1",tenantKey:"fc-demo",roles:[],overrides:null }]);
    await expect(userHasVereinsleitungNavigationAccess("invalid","tenant-1")).rejects.toThrow("Invalid render permission snapshot");
    mocks.queryRaw.mockRejectedValueOnce(new Error("database failure"));
    await expect(userHasVereinsleitungNavigationAccess("failure","tenant-1")).rejects.toThrow("database failure");
  });

  it("keeps the navigation flag out of fresh transaction permission snapshots", async () => {
    mocks.userRoleFindMany.mockImplementation(async (query) => {
      // Match a minimal permission fixture which deliberately has no shell
      // flag column. A transaction should not request navigation metadata.
      expect(query.select.role.select).not.toHaveProperty("canAccessVereinsleitung");
      return [{ userId: "finance", tenantId: "tenant-1", role: {
        key: "finance", isSystem: false,
        rolePermissions: [{ permission: { key: "sponsoring.view", scope: "TENANT" } }],
      } }];
    });
    const override = vi.fn().mockResolvedValue([{ userId: "finance", effect: "DENY",
      permission: { key: "sponsoring.view", scope: "TENANT", grantableByAdmin: true } }]);
    const db = { tenantMembership: { findFirst: mocks.tenantMembershipFindFirst },
      userRole: { findMany: mocks.userRoleFindMany }, userPermissionOverride: { findMany: override } } as unknown as Parameters<typeof readFreshRecordSources>[0];
    const result = await readFreshRecordSources(db, { userId: "finance", tenantId: "tenant-1", tenantKey: "fc-demo" });
    expect(result?.inherited.has("sponsoring.view")).toBe(true);
    expect(result?.denied.has("sponsoring.view")).toBe(true);
    expect(result?.tenant).not.toContain("sponsoring.view");
    expect(result?.legacyDomainAdmin).toBe(false);
    expect(override).toHaveBeenCalledOnce();
    // The next isolated shell test should still receive the normal stub.
    mocks.userRoleFindMany.mockResolvedValue([]);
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
