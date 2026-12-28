import { afterAll, beforeAll, expect, it } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { loadAllocations } from "../budget/allocations-server";
import { reviewTeamAllocations } from "../budget/team-allocation-review";
import { PERMISSIONS } from "@/lib/permissions/permissions";

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const tenantId = "budget-alpha";
const ctx = { tenantId, userId: "synthetic-finance", permissionKeys: new Set<string>([PERMISSIONS.FINANCE_BUDGET_VIEW]) };
const allocations = [{ name: "Sport", amountMinor: 300, teams: [
  { id: "alpha-zero", name: "Saved Zero", amountMinor: 0 },
  { id: "alpha-old", name: "Saved Old", amountMinor: 100 },
  { id: "beta-old", name: "Saved Unresolved", amountMinor: 200 },
] }];
beforeAll(async () => {
  fixture = await accessDatabase();
  const { db } = fixture;
  await db.tenant.createMany({ data: [
    { id: tenantId, key: tenantId, name: "Synthetic Alpha" },
    { id: "budget-beta", key: "budget-beta", name: "Synthetic Beta" },
  ] });
  await db.team.createMany({ data: [
    { id: "alpha-zero", slug: "alpha-zero", name: "Current Zero", tenantId, category: "JUNIOREN", isActive: true },
    { id: "alpha-new", slug: "alpha-new", name: "Current New", tenantId, category: "JUNIOREN", isActive: true },
    { id: "alpha-old", slug: "alpha-old", name: "Current Old", tenantId, category: "JUNIOREN", isActive: false },
    { id: "alpha-unused", slug: "alpha-unused", name: "Unreferenced inactive", tenantId, category: "JUNIOREN", isActive: false },
    { id: "beta-old", slug: "beta-old", name: "Foreign private name", tenantId: "budget-beta", category: "JUNIOREN", isActive: false },
    { id: "beta-active", slug: "beta-active", name: "Foreign active name", tenantId: "budget-beta", category: "JUNIOREN", isActive: true },
  ].map(team => ({ ...team, category: "JUNIOREN" as const, websiteVisible: false, infoboardVisible: false })) });
  await db.financeYear.create({ data: { id: "fy-alpha", tenantId, name: "2027", startDate: new Date("2027-01-01"), endDate: new Date("2027-12-31") } });
  await db.financeBudget.create({ data: { id: "budget", tenantId, financeYearId: "fy-alpha" } });
  await db.financeBudgetVersion.create({ data: { id: "draft", budgetId: "budget", allocations, allocationRevision: 7 } });
  await db.financeBudgetVersion.create({ data: { id: "approved", budgetId: "budget", allocations, allocationRevision: 3, status: "APPROVED" } });
}, 45000);
afterAll(async () => fixture?.close());

it("reads only this tenant and referenced inactive teams; reconciles exact saved amounts without mutations", async () => {
  const { db } = fixture;
  const before = await db.financeBudgetVersion.findUniqueOrThrow({ where: { id: "draft" } });
  const result = await loadAllocations(db, ctx, "draft");
  expect(result.teams.map(team => team.id)).toEqual(["alpha-new", "alpha-zero"]);
  expect(result.inactiveTeams).toEqual([{ id: "alpha-old", name: "Current Old" }]);
  expect(JSON.stringify(result)).not.toMatch(/Foreign private name|Foreign active name|Unreferenced inactive/);
  expect(result.editable).toBe(false);
  expect(result.revision).toBe(7);
  expect(reviewTeamAllocations(result.rows, result.teams, result.inactiveTeams!)).toMatchObject({
    kind: "ready", activeAllocated: 1, unallocated: [{ id: "alpha-new" }], inactive: [{ id: "alpha-old", amountMinor: 100 }], unresolvedCount: 1, unresolvedMinor: 200,
  });
  expect(await db.financeBudgetVersion.findUniqueOrThrow({ where: { id: "draft" } })).toEqual(before);
});

it("denies absent or revoked budget rights and a foreign tenant; approved plans remain read-only", async () => {
  const { db } = fixture;
  await expect(loadAllocations(db, { ...ctx, permissionKeys: new Set() }, "draft")).rejects.toThrow(/Insufficient/);
  await expect(loadAllocations(db, { ...ctx, deniedPermissionKeys: new Set([PERMISSIONS.FINANCE_BUDGET_VIEW]) }, "draft")).rejects.toThrow(/Insufficient/);
  await expect(loadAllocations(db, { ...ctx, tenantId: "budget-beta" }, "draft")).rejects.toThrow(/neu laden/);
  const manager = { ...ctx, permissionKeys: new Set([PERMISSIONS.FINANCE_BUDGET_VIEW, PERMISSIONS.FINANCE_BUDGET_MANAGE]) };
  expect((await loadAllocations(db, manager, "draft")).editable).toBe(true);
  expect((await loadAllocations(db, manager, "approved")).editable).toBe(false);
});

it("observes synthetic deactivation and reactivation without modifying either budget version", async () => {
  const { db } = fixture;
  const before = await db.financeBudgetVersion.findMany({ orderBy: { id: "asc" } });
  try {
    await db.team.update({ where: { id: "alpha-zero" }, data: { isActive: false } });
    await db.team.update({ where: { id: "alpha-old" }, data: { isActive: true } });
    const result = await loadAllocations(db, ctx, "draft");
    expect(reviewTeamAllocations(result.rows, result.teams, result.inactiveTeams!)).toMatchObject({
      kind: "ready",
      activeAllocated: 1,
      inactive: [{ id: "alpha-zero", amountMinor: 0 }],
      unallocated: [{ id: "alpha-new" }],
      unresolvedCount: 1,
    });
    expect(await db.financeBudgetVersion.findMany({ orderBy: { id: "asc" } })).toEqual(before);
  } finally {
    await db.team.update({ where: { id: "alpha-zero" }, data: { isActive: true } });
    await db.team.update({ where: { id: "alpha-old" }, data: { isActive: false } });
  }
});
