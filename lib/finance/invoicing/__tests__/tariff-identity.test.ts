import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { accessDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { catalog, quote, type Tariff } from "../pricing";
import { saveTariffs } from "../service";
import type { Contact, Terms } from "../model";

const original: Tariff = { name: "Kinder", amountMinor: 1000, discount: 0, category: "", min: null, max: null, team: "" };
const addon: Tariff = { ...original, name: "Zusatz", kind: "Zusatz", amountMinor: 500 };
const knownForeign = "c6cc5a2d-e04a-411d-8eb0-536ab1f038b1";
const ctx: FinanceAuthContext = { tenantId: "synthetic-a", userId: "finance-fixture", permissionKeys: new Set([PERMISSIONS.FINANCE_VIEW, PERMISSIONS.FINANCE_ADMIN]) };
let fixture: Awaited<ReturnType<typeof accessDatabase>>;

beforeAll(async () => {
  fixture = await accessDatabase();
  await fixture.db.clubInvoiceProfile.createMany({ data: [
    { tenantId: ctx.tenantId, issuer: {}, tariffs: [original, addon], updatedBy: "fixture" },
    { tenantId: "synthetic-b", issuer: {}, tariffs: [{ ...original, id: knownForeign }], updatedBy: "fixture" },
  ] });
}, 60_000);
afterAll(async () => fixture?.close());

const stored = async (tenantId = ctx.tenantId) => catalog.parse((await fixture.db.clubInvoiceProfile.findUniqueOrThrow({ where: { tenantId } })).tariffs);

it("keeps legacy JSON and pricing unchanged until a confirmed save", async () => {
  const before = await stored();
  expect(before).toEqual([original, addon]);
  const person = { key: "member:fixture", name: "Synthetic" } as Contact;
  const terms = { service: "2026/27" } as Terms;
  const resultBefore = quote(person, terms, { automatic: true, extras: [] }, before, false);
  expect(resultBefore).toMatchObject({ amountMinor: 1500, error: "" });
  const saved = await saveTariffs(fixture.db, ctx, before, before);
  expect(saved.every(t => catalog.safeParse([t]).success && !!t.id)).toBe(true);
  expect(new Set(saved.map(t => t.id)).size).toBe(2);
  expect(await stored()).toEqual(saved);
  expect(quote(person, terms, { automatic: true, extras: [] }, saved, false)).toEqual(resultBefore);
  expect(await stored("synthetic-b")).toEqual([{ ...original, id: knownForeign }]);
  expect(await fixture.db.clubInvoice.count()).toBe(0);
});

it("preserves exact identities when tariffs are renamed, reordered and family defaults change", async () => {
  const before = await stored();
  const next = [{ ...before[1] }, { ...before[0], name: "Kinderfussball", familyDefaults: { season: "2026/27", role: "discount" as const, from: 2, percent: 20, later: 20, fixed: 0, cap: 0 } }];
  const saved = await saveTariffs(fixture.db, ctx, next, before);
  expect(saved).toEqual(next);
  expect(await stored()).toEqual(saved);
});

it("rejects forged identities, stripped identities, duplicate IDs, stale snapshots and missing/denied finance rights", async () => {
  const before = await stored();
  const foreign = await stored("synthetic-b");
  const denied: FinanceAuthContext = { ...ctx, deniedPermissionKeys: new Set([PERMISSIONS.FINANCE_ADMIN]) };
  const readOnly: FinanceAuthContext = { ...ctx, permissionKeys: new Set([PERMISSIONS.FINANCE_VIEW]) };
  const withoutId = { ...before[1], id: undefined };
  for (const [actor, proposed, previous] of [
    [ctx, [{ ...before[0], id: knownForeign }], before],
    [ctx, [withoutId], before],
    [ctx, [{ ...before[0] }, { ...before[1], id: before[0].id }], before],
    [ctx, [original], [original, addon]],
    [ctx, foreign, foreign],
    [denied, before, before],
    [readOnly, before, before],
  ] as const) {
    await expect(saveTariffs(fixture.db, actor, proposed, previous)).rejects.toThrow();
    expect(await stored()).toEqual(before);
    expect(await stored("synthetic-b")).toEqual(foreign);
  }
});

it("never assigns a retired ID to a new tariff with the same name", async () => {
  const before = await stored();
  const removed = before[0];
  const kept = await saveTariffs(fixture.db, ctx, [before[1]], before);
  await expect(saveTariffs(fixture.db, ctx, [...kept, removed], kept)).rejects.toThrow(/Identität/);
  const newTariff = { ...removed, id: undefined };
  const recreated = await saveTariffs(fixture.db, ctx, [...kept, newTariff], kept);
  expect(recreated[1].id).not.toEqual(removed.id);
  expect(recreated[0].id).toEqual(kept[0].id);
  expect(await stored()).toEqual(recreated);
  expect(await fixture.db.clubInvoice.count()).toBe(0);
});

describe("catalogue identifier validation", () => {
  it("rejects aliases including UUID case variants, but accepts legacy entries", () => {
    expect(catalog.safeParse([original, addon]).success).toBe(true);
    expect(catalog.safeParse([{ ...original, id: knownForeign }, { ...addon, id: knownForeign.toUpperCase() }]).success).toBe(false);
    expect(catalog.safeParse([{ ...original, id: "not-a-uuid" }]).success).toBe(false);
  });
});
