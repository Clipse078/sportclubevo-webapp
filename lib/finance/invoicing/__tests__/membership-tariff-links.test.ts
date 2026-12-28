import { afterAll, beforeAll, expect, it } from "vitest";
import { accessDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { catalog, type Tariff } from "../pricing";
import { saveTariffs } from "../service";
import { createMembershipTariffLink, endMembershipTariffLink, readMembershipTariffLinkSettings } from "../membership-tariff-links";

const a = "tariff-link-a", b = "tariff-link-b";
const actor = "tariff-link-actor";
const ctx: FinanceAuthContext = { tenantId: a, userId: actor, permissionKeys: new Set([
  PERMISSIONS.FINANCE_VIEW, PERMISSIONS.FINANCE_ADMIN, PERMISSIONS.PEOPLE_VIEW,
]) };
const tariffId = "c6cc5a2d-e04a-411d-8eb0-536ab1f038b1";
const addonId = "6208e7ae-cc00-4faf-8ccb-d42e8c53cb55";
const foreignId = "58d35fd2-2d84-4b67-b483-045331bb230b";
const base: Tariff = { id: tariffId, name: "Kinder", amountMinor: 1000, discount: 0, category: "", min: null, max: null, team: "" };
const addon: Tariff = { ...base, id: addonId, name: "Zusatz", kind: "Zusatz" };
const legacy: Tariff = { ...base, id: undefined, name: "Alt" };
let fixture: Awaited<ReturnType<typeof accessDatabase>>;

beforeAll(async () => {
  fixture = await accessDatabase({
    membershipTariffMigration: true,
    // The actual migration is applied AFTER these old synthetic rows.
    beforeMembershipTariffMigration: async memory => {
      await memory.exec(`
        INSERT INTO "Tenant" ("id","key","name","updatedAt") VALUES ('${a}','${a}','Synthetic A',CURRENT_TIMESTAMP), ('${b}','${b}','Synthetic B',CURRENT_TIMESTAMP);
        INSERT INTO "ClubInvoiceProfile" ("tenantId","issuer","tariffs","updatedBy","updatedAt")
          VALUES ('${a}','{}','${JSON.stringify([base, addon, legacy])}','fixture',CURRENT_TIMESTAMP),
                 ('${b}','{}','${JSON.stringify([{ ...base, id: foreignId }])}','fixture',CURRENT_TIMESTAMP);
        INSERT INTO "MembershipCategory" ("id","tenantId","name","normalizedName","colorHex","legacyType","updatedAt")
          VALUES ('kids','${a}','Kinderfussball','kinderfussball','#914828','ACTIVE_MEMBER',CURRENT_TIMESTAMP),
                 ('foreign','${b}','Other','other','#914828','ACTIVE_MEMBER',CURRENT_TIMESTAMP);
      `);
    },
  });
  const { db } = fixture;
  await db.user.create({ data: { id: actor, email: actor + "@example.invalid", passwordHash: "DISABLED-CI-ONLY", firstName: "Synthetic", lastName: "Actor", isActive: true } });
  // Only disposable local synthetic grants; never a real account or tenant.
  await db.tenantMembership.createMany({ data: [a, b].map(tenantId => ({ tenantId, userId: actor, isActive: true })) });
  const permissions = await Promise.all([...ctx.permissionKeys].map(key => db.permission.create({
    data: { key, name: key, scope: "TENANT", module: key === PERMISSIONS.PEOPLE_VIEW ? "PEOPLE" : "FINANCE", grantableByAdmin: true },
  })));
  for (const tenantId of [a, b]) {
    const role = await db.role.create({ data: { key: tenantId + "-role", name: "Synthetic role", scope: "TENANT", tenantId } });
    await db.rolePermission.createMany({ data: permissions.map(permission => ({ roleId: role.id, permissionId: permission.id })) });
    await db.userRole.create({ data: { userId: actor, tenantId, roleId: role.id } });
  }
  await db.membershipCategory.createMany({ data: [
    { id: "passive", name: "Passiv", archivedAt: null }, { id: "archived", name: "Archiviert", archivedAt: new Date() },
    { id: "bulk", name: "Bulk", archivedAt: null },
  ].map(row => ({ ...row, tenantId: a, normalizedName: row.name.toLowerCase(), legacyType: "OTHER", colorHex: "#914828" })) });
}, 60_000);
afterAll(async () => fixture?.close());

async function input(categoryId = "kids", id = tariffId, startsOn = "2027-01-01", endsOn: string | null = null) {
  const options = await readMembershipTariffLinkSettings(fixture.db, ctx);
  return { categoryId, categoryVersion: options.categories.find(category => category.id === categoryId)!.version,
    tariffId: id, tariffRevision: options.tariffRevision, startsOn, endsOn };
}

it("applies the new canonical migration without rewriting pre-existing catalogues or categories", async () => {
  const { db } = fixture;
  expect(catalog.parse((await db.clubInvoiceProfile.findUniqueOrThrow({ where: { tenantId: a } })).tariffs)).toEqual([base, addon, legacy]);
  expect(await db.membershipCategory.findUniqueOrThrow({ where: { id: "kids" }, select: { name: true, tenantId: true } })).toEqual({ name: "Kinderfussball", tenantId: a });
  expect(await db.membershipTariffLink.count()).toBe(0);
  const options = await readMembershipTariffLinkSettings(db, ctx);
  expect(options.categories.map(c => c.id)).toEqual(["bulk", "kids", "passive"]);
  expect(options.tariffs).toEqual([{ id: tariffId, name: base.name }, { id: addonId, name: addon.name }]);
  expect(options.unkeyedTariffs).toBe(1);
  expect(options.links).toEqual([]);
});

it("creates inclusive periods, blocks overlap, preserves history and allows independent add-ons and renewal", async () => {
  const { db } = fixture;
  const original = await input();
  const created = await createMembershipTariffLink(db, ctx, original);
  expect(created).toMatchObject({ categoryId: "kids", tariffId, startsOn: "2027-01-01", endsOn: null });
  await expect(createMembershipTariffLink(db, ctx, { ...original, startsOn: "2027-01-02" })).rejects.toThrow(/überlappende/);
  const independent = await createMembershipTariffLink(db, ctx, await input("kids", addonId));
  expect(independent.tariffId).toBe(addonId);
  const ended = await endMembershipTariffLink(db, ctx, { id: created.id, version: created.version, endsOn: "2027-06-30" });
  expect(ended.endsOn).toBe("2027-06-30");
  expect(ended.version).not.toBe(created.version);
  await expect(endMembershipTariffLink(db, ctx, { id: created.id, version: created.version, endsOn: "2027-06-29" })).rejects.toThrow(/geändert/);
  await expect(endMembershipTariffLink(db, ctx, { id: created.id, version: ended.version, endsOn: "2027-07-01" })).rejects.toThrow(/Zeitraum/);
  await expect(createMembershipTariffLink(db, ctx, { ...original, startsOn: "2027-06-30" })).rejects.toThrow(/überlappende/);
  const renewed = await createMembershipTariffLink(db, ctx, { ...original, startsOn: "2027-07-01" });
  expect(renewed.id).not.toBe(created.id);
  expect(await db.auditLog.count({ where: { tenantId: a, entityType: "MembershipTariffLink" } })).toBe(4);
  expect(await db.clubInvoice.count()).toBe(0);
  expect(await db.personMembership.count()).toBe(0);
});

it("rejects invalid, stale, archived, foreign and explicitly denied requests without creating links", async () => {
  const { db } = fixture;
  const valid = await input("passive");
  const before = await db.membershipTariffLink.count();
  const audit = await db.auditLog.count();
  const foreignSettings = await readMembershipTariffLinkSettings(db, { ...ctx, tenantId: b });
  const invalid = [
    { ...valid, categoryId: "foreign", categoryVersion: foreignSettings.categories[0].version },
    { ...valid, categoryId: "archived" }, { ...valid, tariffId: foreignId },
    { ...valid, tariffRevision: "a".repeat(64) }, { ...valid, categoryVersion: "2020-01-01T00:00:00.000Z" },
    { ...valid, startsOn: "2027-02-30" }, { ...valid, endsOn: "2026-12-31" }, { ...valid, autoInvoice: true },
  ];
  for (const raw of invalid) await expect(createMembershipTariffLink(db, ctx, raw)).rejects.toThrow();
  for (const permission of [PERMISSIONS.FINANCE_VIEW, PERMISSIONS.FINANCE_ADMIN, PERMISSIONS.PEOPLE_VIEW]) {
    const denied = { ...ctx, deniedPermissionKeys: new Set([permission]) };
    await expect(readMembershipTariffLinkSettings(db, denied)).rejects.toThrow();
    await expect(createMembershipTariffLink(db, denied, valid)).rejects.toThrow();
  }
  await db.tenantMembership.updateMany({ where: { tenantId: a, userId: actor }, data: { isActive: false } });
  try {
    await expect(readMembershipTariffLinkSettings(db, ctx)).rejects.toThrow();
    await expect(createMembershipTariffLink(db, ctx, valid)).rejects.toThrow();
    expect(await db.membershipTariffLink.count()).toBe(before);
  } finally {
    await db.tenantMembership.updateMany({ where: { tenantId: a, userId: actor }, data: { isActive: true } });
  }
  const link = await createMembershipTariffLink(db, ctx, valid);
  await expect(endMembershipTariffLink(db, { ...ctx, tenantId: b }, { id: link.id, version: link.version, endsOn: "2027-06-30" })).rejects.toThrow();
  expect(await db.membershipTariffLink.count()).toBe(before + 1);
  expect(await db.auditLog.count()).toBe(audit + 1);
  expect((await readMembershipTariffLinkSettings(db, { ...ctx, tenantId: b })).links).toEqual([]);
});

it("retains linked IDs on rename and prevents deleting any tariff with historical configuration", async () => {
  const { db } = fixture;
  const rules = catalog.parse((await db.clubInvoiceProfile.findUniqueOrThrow({ where: { tenantId: a } })).tariffs);
  const updated = await saveTariffs(db, ctx, rules.map(t => t.id === tariffId ? { ...t, name: "Kinderfussball" } : t), rules);
  const settings = await readMembershipTariffLinkSettings(db, ctx);
  expect(settings.links.find(link => link.tariffId === tariffId)?.tariffName).toBe("Kinderfussball");
  await expect(saveTariffs(db, ctx, updated.filter(t => t.id !== tariffId), updated)).rejects.toThrow(/verknüpft/);
  expect(catalog.parse((await db.clubInvoiceProfile.findUniqueOrThrow({ where: { tenantId: a } })).tariffs)).toEqual(updated);
  expect(await db.clubInvoice.count()).toBe(0);
});

it("enforces tenant and calendar constraints in the actual migration and bounds link pagination", async () => {
  const { db } = fixture;
  const date = (value: string) => new Date(value);
  const row = { tenantId: a, categoryId: "bulk", tariffId, startsOn: date("2030-01-01"), endsOn: date("2030-01-01") };
  await expect(db.membershipTariffLink.create({ data: { ...row, categoryId: "foreign" } })).rejects.toThrow();
  await expect(db.membershipTariffLink.create({ data: { ...row, endsOn: date("2029-12-31") } })).rejects.toThrow();
  await db.membershipTariffLink.createMany({ data: Array.from({ length: 105 }, (_, i) => ({
    ...row, startsOn: new Date(Date.UTC(2030, 0, i + 1)), endsOn: new Date(Date.UTC(2030, 0, i + 1)),
  })) });
  await expect(db.membershipTariffLink.create({ data: row })).rejects.toThrow();
  const page = await readMembershipTariffLinkSettings(db, ctx);
  expect(page.links).toHaveLength(100);
  expect(page.nextId).toBeTruthy();
  const rest = await readMembershipTariffLinkSettings(db, ctx, page.nextId!);
  expect(rest.links.length).toBeGreaterThanOrEqual(5);
  expect(rest.nextId).toBeNull();
  expect(new Set([...page.links, ...rest.links].map(link => link.id)).size).toBe(page.links.length + rest.links.length);
});
