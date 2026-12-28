import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { initializeMembershipCategories, mutateMembershipCategory } from "../membership-category-service";
import { MEMBERSHIP_STARTER_TYPES, parseMembershipStarterTypes } from "../membership-category-policy";
import type { Prisma } from "@prisma/client";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), failAudit: false, audits: 0 }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/audit/audit-record", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/audit/audit-record")>();
  return { ...actual, writeAuditRecord: async (...args: Parameters<typeof actual.writeAuditRecord>) => {
    mocks.audits++;
    if (mocks.failAudit && mocks.audits === 2) throw Error("Synthetic audit failure");
    return actual.writeAuditRecord(...args);
  } };
});

const tenantIds = ["new-a", "new-b", "archive-only", "rollback", "denied", "no-membership"];
const actorId = "synthetic-admin";
const actor = (tenantId: string) => ({ id: actorId, activeTenantId: tenantId });
const input = [
  { name: "  Junioren   Volleyball ", colorHex: "#123abc", legacyType: "ACTIVE_MEMBER" },
  { name: "Fördermitglied", colorHex: "#d1b178", legacyType: "OTHER" },
];
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
let baseline: { memberships: number; roles: number; people: number; personMemberships: number; invoices: number; links: number };

async function unrelatedCounts() {
  const { db } = fixture;
  return {
    memberships: await db.tenantMembership.count(), roles: await db.userRole.count(),
    people: await db.person.count(), personMemberships: await db.personMembership.count(),
    invoices: await db.clubInvoice.count(), links: await db.membershipTariffLink.count(),
  };
}

beforeAll(async () => {
  fixture = await accessDatabase();
  const { db } = fixture;
  await db.tenant.createMany({ data: tenantIds.map(id => ({ id, key: id, name: "Synthetic club" })) });
  await db.user.create({ data: { id: actorId, email: actorId + "@example.invalid", passwordHash: "DISABLED-LOCAL-ONLY", firstName: "Synthetic", lastName: "Admin", isActive: true } });
  const permissions = [
    { key: P.USERS_MANAGE_MEMBERSHIPS, module: "USERS" as const },
    { key: P.PEOPLE_MANAGE, module: "PEOPLE" as const },
    { key: P.ORG_MANAGE, module: "ORG" as const },
  ];
  await db.permission.createMany({ data: permissions.map(row => ({ ...row, id: row.key, name: row.key, scope: "TENANT", grantableByAdmin: true })) });
  for (const tenantId of tenantIds.filter(id => id !== "no-membership")) {
    await db.tenantMembership.create({ data: { tenantId, userId: actorId, isActive: true } });
    const role = await db.role.create({ data: { key: tenantId + "-role", name: "Synthetic role", scope: "TENANT", tenantId } });
    await db.rolePermission.createMany({ data: permissions.map(permission => ({ roleId: role.id, permissionId: permission.key })) });
    await db.userRole.create({ data: { userId: actorId, tenantId, roleId: role.id } });
  }
  await db.userPermissionOverride.create({ data: { tenantId: "denied", userId: actorId, permissionId: P.PEOPLE_MANAGE, effect: "DENY" } });
  await db.membershipCategory.create({ data: { tenantId: "archive-only", name: "Archived", normalizedName: "archived", colorHex: "#675543", legacyType: "OTHER", archivedAt: new Date("2026-12-01") } });
  // Existing legacy memberships in a tenant without custom categories are not classified.
  await db.person.create({ data: { id: "legacy-person", tenantId: "new-a", firstName: "Synthetic", lastName: "Member" } });
  await db.personMembership.create({ data: { tenantId: "new-a", personId: "legacy-person", membershipType: "ACTIVE_MEMBER", startsAt: new Date("2026-07-01") } });
  baseline = await unrelatedCounts();
}, 45_000);
afterAll(async () => fixture?.close());
beforeEach(() => {
  mocks.transaction.mockReset().mockImplementation((fn: (tx: Prisma.TransactionClient) => Promise<unknown>, options) => fixture.db.$transaction(fn, options));
  mocks.failAudit = false; mocks.audits = 0;
});

it("validates editable neutral starter suggestions and rejects excessive, duplicate and foreign input", () => {
  expect(parseMembershipStarterTypes(MEMBERSHIP_STARTER_TYPES)?.length).toBe(4);
  expect(parseMembershipStarterTypes(input)?.[0]).toEqual({ name: "Junioren Volleyball", normalizedName: "junioren volleyball", colorHex: "#123ABC", legacyType: "ACTIVE_MEMBER" });
  for (const invalid of [[], Array(9).fill(input[0]), [input[0], { ...input[0], name: "junioren volleyball" }],
    [{ ...input[0], colorHex: "url(x)" }], [{ ...input[0], tenantId: "foreign" }], [{ ...input[0], legacyType: "FEE" }]]) {
    expect(parseMembershipStarterTypes(invalid)).toBeNull();
  }
});

it("creates the explicit customised categories in one real transaction, audits them and preserves legacy records", async () => {
  const { db } = fixture;
  const response = await initializeMembershipCategories("new-a", actor("new-a"), input);
  expect(response).toMatchObject({ ok: true, categories: [
    { name: "Junioren Volleyball", colorHex: "#123ABC", legacyType: "ACTIVE_MEMBER", archivedAt: null },
    { name: "Fördermitglied", colorHex: "#D1B178", legacyType: "OTHER", archivedAt: null },
  ] });
  expect(mocks.transaction).toHaveBeenCalledExactlyOnceWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(await db.membershipCategory.count({ where: { tenantId: "new-b" } })).toBe(0);
  const audit = await db.auditLog.findMany({ where: { tenantId: "new-a", action: "MEMBERSHIP_CATEGORY_CREATE" } });
  expect(audit).toHaveLength(2);
  expect(audit.every(row => row.actorUserId === actorId)).toBe(true);
  expect(await db.personMembership.findFirstOrThrow({ where: { personId: "legacy-person" } })).toMatchObject({ categoryId: null, membershipType: "ACTIVE_MEMBER" });
  expect(await unrelatedCounts()).toEqual(baseline);
  expect(await initializeMembershipCategories("new-a", actor("new-a"), MEMBERSHIP_STARTER_TYPES)).toMatchObject({ ok: false, status: 409 });
  expect(await db.membershipCategory.count({ where: { tenantId: "new-a" } })).toBe(2);
  expect(await db.auditLog.count({ where: { tenantId: "new-a" } })).toBe(2);
});

it("allows a separate tenant to choose the same names without inheriting the first tenant's catalogue", async () => {
  expect(await initializeMembershipCategories("new-b", actor("new-b"), input)).toMatchObject({ ok: true });
  expect(await fixture.db.membershipCategory.count({ where: { tenantId: "new-b" } })).toBe(2);
  expect(await unrelatedCounts()).toEqual(baseline);
});

it("rejects mismatched actor, unauthorised tenant, explicit denial and archived-only catalogue", async () => {
  for (const [tenantId, identity] of [
    ["new-a", actor("new-b")],
    ["new-a", { ...actor("new-a"), isImpersonating: true }],
    ["new-a", { ...actor("new-a"), effectiveUserId: "substituted" }],
    ["new-a", { ...actor("new-a"), actorUserId: "substituted" }],
    ["no-membership", actor("no-membership")],
    ["denied", actor("denied")],
  ] as const) expect(await initializeMembershipCategories(tenantId, identity, input)).toMatchObject({ ok: false, status: 403 });
  expect(await initializeMembershipCategories("archive-only", actor("archive-only"), input)).toMatchObject({ ok: false, status: 409 });
  expect(await fixture.db.membershipCategory.count({ where: { tenantId: "archive-only" } })).toBe(1);
  expect(await fixture.db.membershipCategory.count({ where: { tenantId: { in: ["denied", "no-membership"] } } })).toBe(0);
  expect(await fixture.db.auditLog.count({ where: { tenantId: { in: ["denied", "no-membership", "archive-only"] } } })).toBe(0);
});

it("rolls back all created rows and audits if the second audit fails", async () => {
  mocks.failAudit = true;
  await expect(initializeMembershipCategories("rollback", actor("rollback"), input)).rejects.toThrow("Synthetic audit failure");
  expect(await fixture.db.membershipCategory.count({ where: { tenantId: "rollback" } })).toBe(0);
  expect(await fixture.db.auditLog.count({ where: { tenantId: "rollback" } })).toBe(0);
  expect(await unrelatedCounts()).toEqual(baseline);
});

it("requires the same own-account identity for existing individual catalogue changes", async () => {
  const values = { name: "Non-effective", normalizedName: "non-effective", colorHex: "#123ABC" };
  for (const identity of [{ ...actor("new-a"), activeTenantId: "new-b" }, { ...actor("new-a"), effectiveUserId: "foreign" }, { ...actor("new-a"), actorUserId: "foreign" }]) {
    expect(await mutateMembershipCategory("new-a", identity, { type: "create", values, legacyType: "OTHER" })).toMatchObject({ ok: false, status: 403 });
  }
  expect(mocks.transaction).not.toHaveBeenCalled();
  expect(await fixture.db.membershipCategory.count({ where: { tenantId: "new-a", normalizedName: "non-effective" } })).toBe(0);
});
