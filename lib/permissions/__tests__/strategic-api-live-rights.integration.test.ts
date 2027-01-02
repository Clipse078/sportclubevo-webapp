/**
 * Real local PostgreSQL RBAC and private row checks across synthetic accounts.
 * Only the session source is stubbed; the membership, role, override, actor
 * hydration and visibility gates are the production implementations.
 */
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { canRunDbMutatingIntegrationTests } from "@/lib/test/safe-test-database";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";

const state = vi.hoisted(() => ({
  client: undefined as PrismaClient | undefined,
  auth: vi.fn(),
}));
vi.mock("@/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() { return state.client; },
  startPreviewPool: () => { throw new Error("No hosted or preview pool in this test"); },
}));

import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import { requireStrategicApiContext, resolveLiveTenantActor } from "@/lib/permissions/require-strategic-api-context";
import { userHasVereinsleitungWorkspaceAccess, userHasVereinsleitungNavigationAccess } from "@/lib/permissions/vereinsleitung-workspace-access";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";

const run = canRunDbMutatingIntegrationTests() ? describe : describe.skip;
run("strategic access across real synthetic tenant memberships", () => {
  let db: PrismaClient;
  let pool: ReturnType<typeof createSafeTestPrismaClient>["pool"];
  const prefix = "synthetic-vl-" + randomUUID();
  const [tenantA, tenantB] = ["a", "b"].map(s => prefix + "-tenant-" + s) as [string, string];
  const [reader, manager, stranger, platform] = ["reader", "manager", "stranger", "platform"].map(s => prefix + "-" + s) as [string, string, string, string];
  const [readerRole, managerRole, scopedRole] = ["read", "manage", "scoped"].map(s => prefix + "-role-" + s) as [string, string, string];
  const [publicA, privateA, publicB] = ["public-a", "private-a", "public-b"].map(s => prefix + "-" + s) as [string, string, string];
  let managePermission: string;

  beforeAll(async () => {
    ({ prisma: db, pool } = createSafeTestPrismaClient());
    state.client = db;
    await db.tenant.createMany({ data: [tenantA, tenantB].map(id => ({ id, key: id, name: "Synthetic club" })) });
    await db.user.createMany({ data: [reader, manager, stranger, platform].map(id => ({
      id, email: id + "@example.invalid", passwordHash: "!", firstName: "Synthetic", lastName: "User",
    })) });
    await db.tenantMembership.createMany({ data: [
      { userId: reader, tenantId: tenantA }, { userId: manager, tenantId: tenantB },
      { userId: stranger, tenantId: tenantA },
    ] });
    const permissions = await Promise.all([PERMISSIONS.TARGETS_VIEW, PERMISSIONS.TARGETS_MANAGE, PERMISSIONS.MEETINGS_VIEW].map(key =>
      db.permission.upsert({ where: { key }, update: {}, create: {
        key, name: key, scope: "TENANT", module: key === PERMISSIONS.MEETINGS_VIEW ? "MEETINGS" : "TARGETS", grantableByAdmin: true,
      } }),
    ));
    const [view, manage, meetings] = permissions;
    managePermission = manage!.id;
    await db.role.createMany({ data: [
      { id: readerRole, key: readerRole, name: "Synthetic reader", tenantId: tenantA, scope: "TENANT", canAccessVereinsleitung: true },
      { id: managerRole, key: managerRole, name: "Synthetic manager", tenantId: tenantB, scope: "TENANT", canAccessVereinsleitung: true },
      { id: scopedRole, key: scopedRole, name: "Synthetic unit manager", tenantId: tenantA, scope: "TENANT" },
    ] });
    await db.rolePermission.createMany({ data: [
      { roleId: readerRole, permissionId: view!.id }, { roleId: readerRole, permissionId: meetings!.id },
      { roleId: managerRole, permissionId: view!.id }, { roleId: managerRole, permissionId: manage!.id },
      { roleId: scopedRole, permissionId: manage!.id },
    ] });
    const unit = await db.orgUnit.create({ data: { tenantId: tenantA, key: prefix + "-unit", name: "Synthetic team" } });
    await db.userRole.createMany({ data: [
      { userId: reader, tenantId: tenantA, roleId: readerRole },
      { userId: manager, tenantId: tenantB, roleId: managerRole },
      { userId: reader, tenantId: tenantA, roleId: scopedRole, orgUnitId: unit.id, scopeMode: "THIS_ORG_UNIT" },
    ] });
    const platformRole = await db.role.upsert({
      where: { key: "super_admin" }, update: {},
      create: { key: "super_admin", name: "Synthetic platform admin", scope: "PLATFORM", isSystem: true },
    });
    await db.userRole.create({ data: { userId: platform, roleId: platformRole.id, tenantId: null } });
    await db.target.createMany({ data: [
      { id: publicA, tenantId: tenantA, title: "Synthetic club A goal", visibilityScope: "ORGANISATION" },
      { id: privateA, tenantId: tenantA, title: "Synthetic private goal", visibilityScope: "PRIVATE", createdByUserId: stranger },
      { id: publicB, tenantId: tenantB, title: "Synthetic club B goal", visibilityScope: "ORGANISATION" },
    ] });
  });

  afterAll(async () => { await db?.$disconnect(); await pool?.end(); });

  // The captured JWT deliberately retains stale role/permission claims.
  // All actual authorization must use persisted membership/role/override state.
  function select(user: string, tenantId: string, effectiveUserId = user) {
    state.auth.mockResolvedValue({ user: { id: user, effectiveUserId, activeTenantId: tenantId,
      roleKeys: ["super_admin", scopedRole], permissionKeys: [PERMISSIONS.TARGETS_MANAGE, PERMISSIONS.MEETINGS_VIEW] } });
  }
  const read = () => requireStrategicApiContext([PERMISSIONS.TARGETS_VIEW, PERMISSIONS.TARGETS_MANAGE]);
  const manage = () => requireStrategicApiContext([PERMISSIONS.TARGETS_MANAGE]);
  // Compare the shell's shared-role-read path with the independent canonical
  // route gate on every state transition against actual migrated PostgreSQL.
  async function expectWorkspaceAccess(userId:string, tenantId:string, expected:boolean) {
    expect(await userHasVereinsleitungWorkspaceAccess(userId,tenantId)).toBe(expected);
    expect(await userHasVereinsleitungNavigationAccess(userId,tenantId)).toBe(expected);
  }

  it("uses real read authority but not scoped manage or stale JWT keys; masks private and foreign rows", async () => {
    select(reader, tenantA);
    const result = await read();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected synthetic reader");
    expect(result.context.actor.permissionKeys).toContain(PERMISSIONS.TARGETS_VIEW);
    expect(result.context.actor.permissionKeys).not.toContain(PERMISSIONS.TARGETS_MANAGE);
    expect(result.context.actor.roleKeys).toEqual([readerRole]);
    expect((await manage()).ok).toBe(false);
    expect((await requireTargetAccess({ actor: result.context.actor, id: publicA, access: "read" })).ok).toBe(true);
    for (const id of [privateA, publicB]) {
      const denied = await requireTargetAccess({ actor: result.context.actor, id, access: "read" });
      expect(!denied.ok && denied.response.status).toBe(404);
    }
    const denied = await requireTargetAccess({ actor: result.context.actor, id: publicA, access: "write" });
    expect(!denied.ok && denied.response.status).toBe(403);
  });

  it("revokes explicit manage immediately without removing independent read or another account's rights", async () => {
    const assignment = await db.userPermissionOverride.create({ data: { tenantId: tenantA, userId: reader, permissionId: managePermission, effect: "ALLOW" } });
    select(reader, tenantA);
    expect((await manage()).ok).toBe(true);
    await db.userPermissionOverride.update({ where: { id: assignment.id }, data: { effect: "DENY" } });
    expect((await manage()).ok).toBe(false);
    const current = await read();
    expect(current.ok && current.context.actor.permissionKeys).toContain(PERMISSIONS.TARGETS_VIEW);
    expect(current.ok && current.context.actor.permissionKeys).not.toContain(PERMISSIONS.TARGETS_MANAGE);
    expect((await resolveLiveTenantActor(tenantA, reader))?.permissionKeys).not.toContain(PERMISSIONS.TARGETS_MANAGE);
    select(manager, tenantB);
    expect((await manage()).ok).toBe(true);
    select(manager, tenantA);
    expect((await manage()).ok).toBe(false);
  });

  it("does not inherit the session owner's grants when using another effective identity", async () => {
    select(manager, tenantA, stranger);
    expect((await read()).ok).toBe(false);
    select(manager, tenantB, reader);
    expect((await manage()).ok).toBe(false);
  });

  it("rejects inactive account, revoked membership and inactive tenant even with stale session claims", async () => {
    select(reader, tenantA);
    await db.user.update({ where: { id: reader }, data: { isActive: false } });
    await expectWorkspaceAccess(reader,tenantA,false);
    expect((await read()).ok).toBe(false);
    expect(await resolveLiveTenantActor(tenantA, reader)).toBeNull();
    await db.user.update({ where: { id: reader }, data: { isActive: true } });
    await db.tenantMembership.update({ where: { tenantId_userId: { tenantId: tenantA, userId: reader } }, data: { isActive: false } });
    await expectWorkspaceAccess(reader,tenantA,false);
    expect((await read()).ok).toBe(false);
    await db.tenantMembership.update({ where: { tenantId_userId: { tenantId: tenantA, userId: reader } }, data: { isActive: true } });
    await db.tenant.update({ where: { id: tenantA }, data: { status: "INACTIVE" } });
    await expectWorkspaceAccess(reader,tenantA,false);
    await expectWorkspaceAccess(platform,tenantA,false);
    expect((await read()).ok).toBe(false);
    await db.tenant.update({ where: { id: tenantA }, data: { status: "ACTIVE" } });
    await expectWorkspaceAccess(reader,tenantA,true);
    await expectWorkspaceAccess(platform,tenantA,true);
    expect((await read()).ok).toBe(true);
  });

  it("uses actual meeting-list permission and denies it when the workspace role is archived", async () => {
    select(reader, tenantA);
    const list = () => requireStrategicApiContext([PERMISSIONS.MEETINGS_VIEW], "live-meeting-list");
    expect((await list()).ok).toBe(true);
    await db.role.update({ where: { id: readerRole }, data: { isArchived: true } });
    expect((await list()).ok).toBe(false);
    await db.role.update({ where: { id: readerRole }, data: { isArchived: false } });
  });

  it("does not convert an active platform workspace role into feature or private data access", async () => {
    select(platform, tenantA);
    await expectWorkspaceAccess(platform,tenantA,true);
    expect((await read()).ok).toBe(false);
    await db.user.update({ where: { id: platform }, data: { isActive: false } });
    await expectWorkspaceAccess(platform,tenantA,false);
    expect((await read()).ok).toBe(false);
  });
  it("keeps the combined workspace read identical for live canonical club admin and VL grants", async () => {
    await expectWorkspaceAccess(stranger,tenantA,false);
    await expectWorkspaceAccess(reader,tenantA,true);
    await expectWorkspaceAccess(reader,tenantB,false);
    const role = await db.role.create({data:{
      key:getTenantClubAdminRoleKey(tenantA),name:"Synthetic materialized club admin",scope:"TENANT",
      tenantId:tenantA,isSystem:true,isTemplate:false,isArchived:false,canAccessVereinsleitung:false,
    }});
    const grant=await db.userRole.create({data:{userId:stranger,tenantId:tenantA,roleId:role.id}});
    const unit=await db.orgUnit.findFirstOrThrow({where:{tenantId:tenantA,key:prefix+"-unit"},select:{id:true}});
    try {
      await expectWorkspaceAccess(stranger,tenantA,true);
      await expectWorkspaceAccess(stranger,tenantB,false);
      await db.role.update({where:{id:role.id},data:{isArchived:true}});
      await expectWorkspaceAccess(stranger,tenantA,false);
      await db.role.update({where:{id:role.id},data:{isArchived:false,isSystem:false}});
      await expectWorkspaceAccess(stranger,tenantA,false);
      await db.role.update({where:{id:role.id},data:{isSystem:true}});
      await db.userRole.update({where:{id:grant.id},data:{orgUnitId:unit.id,scopeMode:"THIS_ORG_UNIT"}});
      await expectWorkspaceAccess(stranger,tenantA,false);
      await db.userRole.update({where:{id:grant.id},data:{orgUnitId:null,scopeMode:null}});
      await db.tenantMembership.update({where:{tenantId_userId:{tenantId:tenantA,userId:stranger}},data:{isActive:false}});
      await expectWorkspaceAccess(stranger,tenantA,false);
      await db.tenantMembership.update({where:{tenantId_userId:{tenantId:tenantA,userId:stranger}},data:{isActive:true}});
      await expectWorkspaceAccess(stranger,tenantA,true);
    } finally {
      await db.tenantMembership.update({where:{tenantId_userId:{tenantId:tenantA,userId:stranger}},data:{isActive:true}});
      await db.userRole.delete({where:{id:grant.id}});
      await db.role.delete({where:{id:role.id}});
    }
  });
});
