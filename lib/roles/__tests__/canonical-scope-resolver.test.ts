/** Actual Prisma predicates against synthetic, disposable database fixtures. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, createTestTenant, createTestUser, createTestMembership, cleanupTestFixtures } from "./test-helpers";
import { EffectivePermissionResolver, readPermissionBatch } from "@/lib/permissions/services/effective-permission-resolver";
import { OrgUnitPermissionResolver } from "@/lib/permissions/services/org-unit-permission-resolver";

const suffix = randomUUID();
const keys = { platform: `canonical-${suffix}.platform`, tenant: `canonical-${suffix}.manage`, deletion: `canonical-${suffix}.delete` };
const tenants: string[] = [], users: string[] = [], units: string[] = [], roles: string[] = [], permissions: string[] = [];
let tenant: string, foreign: string, user: string, root: string, child: string, unrelated: string, foreignUnit: string;
let tenantPermission: string, platformRole: string, tenantRole: string, templateRole: string, tenantTemplate: string;
const effective = new EffectivePermissionResolver(prisma);
const scoped = new OrgUnitPermissionResolver(prisma);
const check = (orgUnitId: string) => scoped.hasPermissionInOrgUnit({ userId: user, permission: keys.tenant, tenantId: tenant, orgUnitId });

async function unit(tenantId: string, parentId?: string) {
  const row = await prisma.orgUnit.create({ data: { tenantId, parentId, key: randomUUID(), name: "Synthetic unit" } });
  units.push(row.id);
  return row.id;
}

async function role(scope: "PLATFORM" | "TENANT", ids: string[], isTemplate = false) {
  const row = await prisma.role.create({ data: { key: randomUUID(), name: "Synthetic access role", scope, tenantId: scope === "TENANT" ? tenant : null, isTemplate } });
  roles.push(row.id);
  await prisma.rolePermission.createMany({ data: ids.map(permissionId => ({ roleId: row.id, permissionId })) });
  return row.id;
}
beforeAll(async () => {
  tenant = (await createTestTenant("canonical-scope")).id; tenants.push(tenant);
  foreign = (await createTestTenant("canonical-foreign")).id; tenants.push(foreign);
  user = (await createTestUser("canonical-scope")).id; users.push(user);
  await createTestMembership(tenant, user);
  root = await unit(tenant);
  child = await unit(tenant, root);
  unrelated = await unit(tenant);
  foreignUnit = await unit(foreign);
  for (const [name, key] of Object.entries(keys)) {
    const row = await prisma.permission.create({ data: { key, name: key, module: "TEAMS", scope: name === "platform" ? "PLATFORM" : "TENANT" } });
    permissions.push(row.id);
    if (name === "tenant") tenantPermission = row.id;
  }
  platformRole = await role("PLATFORM", [permissions[0], permissions[2]]);
  templateRole = await role("PLATFORM", [permissions[0], permissions[2]], true);
  tenantRole = await role("TENANT", [tenantPermission]);
  tenantTemplate = await role("TENANT", [tenantPermission], true);
});
afterAll(async () => {
  await prisma.userPermissionOverride.deleteMany({ where: { userId: { in: users } } });
  await prisma.userRole.deleteMany({ where: { userId: { in: users } } });
  await prisma.rolePermission.deleteMany({ where: { roleId: { in: roles } } });
  await prisma.role.deleteMany({ where: { id: { in: roles } } });
  await prisma.orgUnit.deleteMany({ where: { id: { in: units } } });
  await prisma.permission.deleteMany({ where: { id: { in: permissions } } });
  await cleanupTestFixtures({ tenantIds: tenants, userIds: users });
});

describe.sequential("Canonical unit and platform scope", () => {
  it("denies an assigned platform template, tenant template and malformed scoped platform role in every resolver", async () => {
    await prisma.userRole.createMany({ data: [
      { userId: user, roleId: platformRole, orgUnitId: root, scopeMode: "THIS_ORG_UNIT" },
      { userId: user, roleId: templateRole },
      { userId: user, roleId: tenantTemplate, tenantId: tenant },
    ] });
    expect(await effective.getEffectivePermissions({ userId: user })).toEqual({ platform: [], tenant: [] });
    expect(await effective.getEffectivePermissions({ userId: user, tenantId: tenant })).toEqual({ platform: [], tenant: [] });
    expect((await readPermissionBatch(prisma, tenant, [user])).get(user)).toEqual({ platform: [], tenant: [] });
    expect(await effective.hasTenantDeletionAuthority({ userId: user, tenantId: tenant, permission: keys.deletion })).toBe(false);
    expect(await check(root)).toBe(false);
  });

  it("allows a canonical platform grant and then denies it immediately when the actor becomes inactive", async () => {
    const assignment = await prisma.userRole.create({ data: { roleId: platformRole, userId: user } });
    try {
      expect(await effective.hasPermission({ userId: user, permission: keys.platform })).toBe(true);
      expect((await readPermissionBatch(prisma, tenant, [user])).get(user)?.platform).toContain(keys.platform);
      expect(await effective.hasTenantDeletionAuthority({ userId: user, tenantId: tenant, permission: keys.deletion })).toBe(true);
      await prisma.user.update({ where: { id: user }, data: { isActive: false } });
      expect(await effective.hasPermission({ userId: user, permission: keys.platform })).toBe(false);
      expect((await readPermissionBatch(prisma, tenant, [user])).get(user)?.platform).toEqual([]);
      expect(await effective.hasTenantDeletionAuthority({ userId: user, tenantId: tenant, permission: keys.deletion })).toBe(false);
    } finally {
      await prisma.user.update({ where: { id: user }, data: { isActive: true } });
      await prisma.userRole.delete({ where: { id: assignment.id } });
    }
  });

  it("keeps descendant, sibling and explicit tenant-wide override decisions consistent", async () => {
    const assignment = await prisma.userRole.create({ data: { userId: user, roleId: tenantRole, tenantId: tenant, orgUnitId: root, scopeMode: "THIS_ORG_UNIT_AND_DESCENDANTS" } });
    try {
      expect(await check(root)).toBe(true);
      expect(await check(child)).toBe(true);
      expect(await check(unrelated)).toBe(false);
      expect(await check(foreignUnit)).toBe(false);
      expect(await effective.hasPermission({ userId: user, tenantId: tenant, permission: keys.tenant })).toBe(false);
      const override = await prisma.userPermissionOverride.create({ data: { userId: user, tenantId: tenant, permissionId: tenantPermission, effect: "DENY" } });
      expect(await check(root)).toBe(false);
      expect(await check(child)).toBe(false);
      await prisma.userPermissionOverride.update({ where: { id: override.id }, data: { effect: "ALLOW" } });
      expect(await check(unrelated)).toBe(true);
      expect(await check(foreignUnit)).toBe(false);
      expect(await effective.hasPermission({ userId: user, tenantId: tenant, permission: keys.tenant })).toBe(true);
      await prisma.userPermissionOverride.delete({ where: { id: override.id } });
    } finally {
      await prisma.userRole.delete({ where: { id: assignment.id } });
    }
  });

  it("rejects nonexistent, foreign, archived and corrupt ancestor targets even when the permission is club-wide", async () => {
    const assignment = await prisma.userRole.create({ data: { userId: user, tenantId: tenant, roleId: tenantRole } });
    try {
      expect(await check(root)).toBe(true);
      expect(await check("not-a-real-unit")).toBe(false);
      expect(await check(foreignUnit)).toBe(false);
      await prisma.orgUnit.update({ where: { id: root }, data: { archivedAt: new Date() } });
      expect(await check(root)).toBe(false);
      expect(await check(child)).toBe(false);
      await prisma.orgUnit.update({ where: { id: root }, data: { archivedAt: null } });
      await prisma.orgUnit.update({ where: { id: child }, data: { parentId: foreignUnit } });
      expect(await check(child)).toBe(false);
    } finally {
      await prisma.orgUnit.update({ where: { id: child }, data: { parentId: root } });
      await prisma.userRole.delete({ where: { id: assignment.id } });
    }
  });
});
