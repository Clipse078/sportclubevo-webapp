/** Synthetic live-database query parity (run only against a disposable fixture DB). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestTenant, createTestUser, createTestMembership, cleanupTestFixtures, prisma } from "@/lib/roles/__tests__/test-helpers";
import { resolveSessionRoleKeys, resolveSessionUserForTenant, resolveTenantMembershipContext } from "../session-context";

const tenantIds: string[] = [], userIds: string[] = [], platformRoles: string[] = [], unitIds: string[] = [];
let user: string, tenantA: string, tenantB: string, roleA: string, roleB: string, platform: string, roleAId: string;
beforeAll(async () => {
  tenantA = (await createTestTenant("session-a")).id; tenantIds.push(tenantA);
  tenantB = (await createTestTenant("session-b")).id; tenantIds.push(tenantB);
  user = (await createTestUser("session-role")).id; userIds.push(user);
  await createTestMembership(tenantA, user);
  await createTestMembership(tenantB, user);
  const unit = await prisma.orgUnit.create({ data: { tenantId: tenantA, key: randomUUID(), name: "Synthetic scoped unit" } }); unitIds.push(unit.id);

  async function assignment(tenantId: string | null, opts: { isTemplate?: boolean; isArchived?: boolean; scoped?: boolean } = {}) {
    const key = `session-${randomUUID()}`;
    const role = await prisma.role.create({ data: { key, name: "Synthetic session role", scope: tenantId ? "TENANT" : "PLATFORM", tenantId, isTemplate: opts.isTemplate ?? false, isArchived: opts.isArchived ?? false } });
    if (!tenantId) platformRoles.push(role.id);
    await prisma.userRole.create({ data: { roleId: role.id, userId: user, tenantId, orgUnitId: opts.scoped ? unit.id : null, scopeMode: opts.scoped ? "THIS_ORG_UNIT" : null } });
    return role;
  }
  const a = await assignment(tenantA); roleA = a.key; roleAId = a.id;
  roleB = (await assignment(tenantB)).key;
  platform = (await assignment(null)).key;
  await assignment(null, { scoped: true });
  await assignment(null, { isTemplate: true });
  await assignment(tenantA, { isTemplate: true });
  await assignment(tenantA, { isArchived: true });
  await assignment(tenantA, { scoped: true });
});
afterAll(async () => {
  await prisma.userRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.role.deleteMany({ where: { id: { in: platformRoles } } });
  await prisma.orgUnit.deleteMany({ where: { id: { in: unitIds } } });
  await cleanupTestFixtures({ userIds, tenantIds });
});

describe.sequential("canonical session role keys", () => {
  it("returns only platform and active-tenant club-wide role keys, never other tenants or unit scopes", async () => {
    expect(await resolveSessionRoleKeys(prisma, user, null)).toEqual([platform]);
    expect(await resolveSessionRoleKeys(prisma, user, tenantA)).toEqual([platform, roleA].sort());
    expect(await resolveSessionRoleKeys(prisma, user, tenantB)).toEqual([platform, roleB].sort());
    expect((await resolveSessionUserForTenant(prisma, user, tenantB))?.roleKeys).toEqual([platform, roleB].sort());
  });
  it("keeps a still-valid selected tenant on refresh, but never a revoked membership", async () => {
    expect((await resolveTenantMembershipContext(prisma, user, tenantB)).activeTenantId).toBe(tenantB);
    await prisma.tenantMembership.update({ where: { tenantId_userId: { tenantId: tenantB, userId: user } }, data: { isActive: false } });
    try {
      expect((await resolveTenantMembershipContext(prisma, user, tenantB)).activeTenantId).toBe(tenantA);
      expect(await resolveSessionRoleKeys(prisma, user, tenantB)).toEqual([platform]);
      expect(await resolveSessionUserForTenant(prisma, user, tenantB)).toBeNull();
    } finally {
      await prisma.tenantMembership.update({ where: { tenantId_userId: { tenantId: tenantB, userId: user } }, data: { isActive: true } });
    }
  });
  it("sees a role archive and an account disable on the very next server query", async () => {
    await prisma.role.update({ where: { id: roleAId }, data: { isArchived: true } });
    try {
      expect(await resolveSessionRoleKeys(prisma, user, tenantA)).toEqual([platform]);
      expect((await resolveSessionUserForTenant(prisma, user, tenantA))?.roleKeys).toEqual([platform]);
      await prisma.user.update({ where: { id: user }, data: { isActive: false } });
      expect(await resolveSessionRoleKeys(prisma, user, tenantA)).toEqual([]);
      expect(await resolveSessionUserForTenant(prisma, user, tenantA)).toBeNull();
      expect((await resolveTenantMembershipContext(prisma, user)).availableTenants).toEqual([]);
    } finally {
      await prisma.role.update({ where: { id: roleAId }, data: { isArchived: false } });
      await prisma.user.update({ where: { id: user }, data: { isActive: true } });
    }
  });
});
