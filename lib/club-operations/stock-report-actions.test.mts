import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { accessMigratedDatabase } from "../../scripts/stage/access-memory.mjs";
import { exportStockReport, exportTeamStockReport } from "./stock-report-actions";

const mocks = vi.hoisted(() => ({ tx: vi.fn(), context: vi.fn(), authority: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: () => { throw Error("denied"); } }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.tx } }));
vi.mock("./access", () => ({ inventoryContext: mocks.context }));
vi.mock("./mutation-authority", () => ({ currentOperationAuthority: mocks.authority }));

const ctx = { t: "stock-export-a", user: "synthetic-admin", teams: false, people: false, today: "2026-12-29", zone: "UTC" };
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  const { db } = fixture;
  await db.tenant.createMany({ data: [
    { id: ctx.t, key: ctx.t, name: "Synthetic A" },
    { id: "stock-export-b", key: "stock-export-b", name: "Synthetic B" }
  ] });
  await db.team.createMany({ data: [
    { id: "stock-team-a", slug: "stock-team-a", name: "Synthetic Team A", tenantId: ctx.t, category: "JUNIOREN", isActive: true },
    { id: "stock-team-b", slug: "stock-team-b", name: "Foreign Team B", tenantId: "stock-export-b", category: "JUNIOREN", isActive: true },
  ] });
  for (const [tenant, id, rev, kind, title, count] of [
    [ctx.t, "ball", 1, "stock", "Historical title", 14],
    [ctx.t, "ball", 2, "stock", "Current ball", 8],
    [ctx.t, "form", 1, "request", "Private request", 11],
    ["stock-export-b", "ball", 1, "stock", "Foreign title", 22],
  ] as const) {
    const body = { title, category: "Training", location: "Lager", archived: false, minimum: 1,
      stock: { total: count, repair: 1, loans: { "person:private": 2, "team:stock-team-a": 1 } },
      lots: [{ holder: "person:private", quantity: 2, due: "" }, { holder: "team:stock-team-a", quantity: 1, due: "2027-01-04" }], note: "PRIVATE NOTE", detail: "PRIVATE DETAIL" };
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
      VALUES(${tenant},${id},${kind},${rev},${JSON.stringify(body)}::jsonb,'synthetic','Test')`;
  }
}, 90000);
afterAll(async () => fixture?.close());
beforeEach(() => {
  mocks.context.mockReset().mockResolvedValue(ctx);
  mocks.authority.mockReset().mockResolvedValue(true);
  mocks.tx.mockReset().mockImplementation((fn: (tx: Prisma.TransactionClient) => Promise<unknown>, opts) => fixture.db.$transaction(fn, opts));
});
it("exports precisely the latest same-tenant stock, not historical rows, private holders, notes or requests", async () => {
  const result = await exportStockReport(ctx.t, ctx.user);
  expect(result).toMatchObject({ ok: true, count: 1, csv: expect.stringContaining('"Current ball"') });
  expect(JSON.stringify(result)).not.toMatch(/Historical|Foreign|PRIVATE|Private request|person:private/);
  expect(mocks.tx).toHaveBeenCalledExactlyOnceWith(expect.any(Function), { isolationLevel: "RepeatableRead" });
  expect(mocks.authority).toHaveBeenCalledTimes(2);
  expect(await fixture.db.$queryRaw`SELECT count(*)::int AS count FROM "ClubOperation"`).toEqual([{ count: 4 }]);
});
it("denies stale tenant or actor and missing live authority before report query", async () => {
  await expect(exportStockReport("stock-export-b", ctx.user)).rejects.toThrow("denied");
  await expect(exportStockReport(ctx.t, "different")).rejects.toThrow("denied");
  expect(mocks.tx).not.toHaveBeenCalled();
  mocks.authority.mockResolvedValueOnce(false);
  await expect(exportStockReport(ctx.t, ctx.user)).rejects.toThrow("denied");
  expect(mocks.context).toHaveBeenCalledTimes(3);
});
it.each([{ t: "stock-export-b" }, { user: "different" }, { today: "2026-12-30" }])("denies changed context after read: %j", async patch => {
  mocks.context.mockResolvedValueOnce(ctx).mockResolvedValueOnce({ ...ctx, ...patch });
  await expect(exportStockReport(ctx.t, ctx.user)).rejects.toThrow("denied");
});
it("denies revoked material authority after the read", async () => {
  mocks.authority.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(exportStockReport(ctx.t, ctx.user)).rejects.toThrow("denied");
});

it("exports only the selected authorized team aggregate and explicitly labels cross-season custody", async () => {
  mocks.context.mockResolvedValue({ ...ctx, teams: true });
  const result = await exportTeamStockReport(ctx.t, ctx.user, "stock-team-a");
  expect(result).toMatchObject({ ok: true, count: 1, csv: expect.stringContaining('"Synthetic Team A";"Saisonübergreifend";"Current ball"') });
  expect(JSON.stringify(result)).not.toMatch(/Foreign|Historical|PRIVATE|person:private|stock-team-a/);
  expect(mocks.authority).toHaveBeenCalledTimes(2);
  expect(mocks.authority.mock.calls.every(call => call[3].teams && call[3].material)).toBe(true);
});
it("rejects an unauthorized team export, foreign team and changed tenant or permission after lookup", async () => {
  await expect(exportTeamStockReport(ctx.t, ctx.user, "stock-team-a")).rejects.toThrow("denied");
  expect(mocks.tx).not.toHaveBeenCalled();
  const authorized = { ...ctx, teams: true };
  mocks.context.mockResolvedValue(authorized);
  await expect(exportTeamStockReport(ctx.t, ctx.user, "stock-team-b")).rejects.toThrow("denied");
  mocks.context.mockResolvedValueOnce(authorized).mockResolvedValueOnce(ctx);
  await expect(exportTeamStockReport(ctx.t, ctx.user, "stock-team-a")).rejects.toThrow("denied");
  mocks.authority.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(exportTeamStockReport(ctx.t, ctx.user, "stock-team-a")).rejects.toThrow("denied");
});
