import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, createTestTenant, createTestUser, createTestMembership, cleanupTestFixtures } from "./test-helpers";
import { getTenantClubAdminRoleKey } from "../tenant-role-keys";
import { isTenantClubAdmin } from "../is-tenant-club-admin";
import { userHasVereinsleitungWorkspaceAccess } from "@/lib/permissions/vereinsleitung-workspace-access";
import { isPlatformSuperAdmin, isUsablePlatformSuperAdmin } from "@/lib/security/platform-superadmin";
import { randomUUID } from "node:crypto";

const tenants: string[] = [], users: string[] = [], units: string[] = [];
let tenant: string, tenantKey: string, neighbor: string, user: string, adminRole: string, unit: string, flagRole: string;
const admin = () => isTenantClubAdmin(user, tenant, tenantKey);
const workspace = () => userHasVereinsleitungWorkspaceAccess(user, tenant);
beforeAll(async () => {
  const t = await createTestTenant("workspace-admin"); tenant = t.id; tenantKey = t.key; tenants.push(tenant);
  neighbor = (await createTestTenant("workspace-neighbor")).id; tenants.push(neighbor);
  user = (await createTestUser("workspace-admin")).id; users.push(user);
  await createTestMembership(tenant, user);
  const r = await prisma.role.create({ data: { key: getTenantClubAdminRoleKey(tenantKey), name: "Synthetic admin", tenantId: tenant, scope: "TENANT", isSystem: true } });
  adminRole = r.id;
  flagRole = (await prisma.role.create({ data: { key: randomUUID(), name: "Synthetic workspace flag", tenantId: tenant, scope: "TENANT", canAccessVereinsleitung: true } })).id;
  unit = (await prisma.orgUnit.create({ data: { key: randomUUID(), name: "Synthetic team", tenantId: tenant } })).id; units.push(unit);
});
afterAll(async () => {
  await prisma.orgUnit.deleteMany({ where: { id: { in: units } } });
  await cleanupTestFixtures({ tenantIds: tenants, userIds: users });
});

describe.sequential("Canonical admin and workspace privileges", () => {
  it("does not treat a scoped canonical admin assignment as Tenant Admin", async () => {
    const assignment = await prisma.userRole.create({ data: { userId: user, tenantId: tenant, roleId: adminRole, orgUnitId: unit, scopeMode: "THIS_ORG_UNIT" } });
    try {
      expect(await admin()).toBe(false);
      expect(await workspace()).toBe(false);
    } finally { await prisma.userRole.delete({ where: { id: assignment.id } }); }
  });

  it("requires real active canonical club admin, including its tenant key and status", async () => {
    const assignment = await prisma.userRole.create({ data: { userId: user, tenantId: tenant, roleId: adminRole } });
    try {
      expect(await admin()).toBe(true);
      expect(await workspace()).toBe(true);
      expect(await isTenantClubAdmin(user, neighbor, tenantKey)).toBe(false);
      expect(await isTenantClubAdmin(user, tenant, "wrong-key")).toBe(false);
      for (const patch of [{ isArchived: true }, { isTemplate: true }, { isSystem: false }]) {
        await prisma.role.update({ where: { id: adminRole }, data: patch });
        expect(await admin()).toBe(false);
        await prisma.role.update({ where: { id: adminRole }, data: { isArchived: false, isTemplate: false, isSystem: true } });
      }
      await prisma.user.update({ where: { id: user }, data: { isActive: false } });
      expect(await admin()).toBe(false);
      expect(await workspace()).toBe(false);
      await prisma.user.update({ where: { id: user }, data: { isActive: true } });
      await prisma.tenant.update({ where: { id: tenant }, data: { status: "INACTIVE" } });
      expect(await admin()).toBe(false);
      expect(await workspace()).toBe(false);
    } finally {
      await prisma.user.update({ where: { id: user }, data: { isActive: true } });
      await prisma.tenant.update({ where: { id: tenant }, data: { status: "ACTIVE" } });
      await prisma.userRole.delete({ where: { id: assignment.id } });
    }
  });

  it("legacy workspace access requires a non-template, unscoped role in the selected tenant", async () => {
    const assignment = await prisma.userRole.create({ data: { userId: user, tenantId: tenant, roleId: flagRole, orgUnitId: unit, scopeMode: "THIS_ORG_UNIT" } });
    try {
      expect(await workspace()).toBe(false);
      await prisma.userRole.update({ where: { id: assignment.id }, data: { orgUnitId: null, scopeMode: null } });
      expect(await workspace()).toBe(true);
      await prisma.role.update({ where: { id: flagRole }, data: { isTemplate: true } });
      expect(await workspace()).toBe(false);
    } finally {
      await prisma.role.update({ where: { id: flagRole }, data: { isTemplate: false } });
      await prisma.userRole.delete({ where: { id: assignment.id } });
    }
  });

  it("keeps inactive platform accounts protected without granting live workspace authority", async () => {
    const existing = await prisma.role.findUnique({ where: { key: "super_admin" } });
    const superRole = existing ?? await prisma.role.create({ data: { key: "super_admin", name: "Synthetic SCE Superadmin", scope: "PLATFORM", isSystem: true } });
    const assignment = await prisma.userRole.create({ data: { userId: user, roleId: superRole.id } });
    try {
      expect(await isUsablePlatformSuperAdmin(prisma, user)).toBe(true);
      expect(await userHasVereinsleitungWorkspaceAccess(user, neighbor)).toBe(true);
      await prisma.tenant.update({ where: { id: neighbor }, data: { status: "INACTIVE" } });
      expect(await userHasVereinsleitungWorkspaceAccess(user, neighbor)).toBe(false);
      await prisma.user.update({ where: { id: user }, data: { isActive: false } });
      expect(await isPlatformSuperAdmin(prisma, user)).toBe(true);
      expect(await isUsablePlatformSuperAdmin(prisma, user)).toBe(false);
      expect(await workspace()).toBe(false);
    } finally {
      await prisma.user.update({ where: { id: user }, data: { isActive: true } });
      await prisma.tenant.update({ where: { id: neighbor }, data: { status: "ACTIVE" } });
      await prisma.userRole.delete({ where: { id: assignment.id } });
      if (!existing) await prisma.role.delete({ where: { id: superRole.id } });
    }
  });
});
