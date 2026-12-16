import { beforeEach, expect, it, vi } from "vitest";
import { readBankOverview, readPilotStatus } from "../bank-read";

const db = vi.hoisted(() => ({
  clubBankLink: { findMany: vi.fn() },
  clubBankStatement: { findMany: vi.fn() },
  clubInvoiceProfile: { findUnique: vi.fn() },
  clubBankOnboarding: { findUnique: vi.fn() },
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: db }));
vi.mock("@/lib/finance/invoicing/blink", () => ({
  providers: () => [{ id: "test" }],
  providersForTenant: () => [{ id: "test", name: "Testbank" }],
}));

const ctx = { tenantId: "club", userId: "qa", permissionKeys: new Set(["finance.view", "finance.admin"]) };
beforeEach(() => vi.clearAllMocks());

it("denies view-only accounts before fetching banking details", async () => {
  await expect(readBankOverview({ ...ctx, permissionKeys: new Set(["finance.view"]) })).rejects.toThrow();
  expect(db.clubBankLink.findMany).not.toHaveBeenCalled();
  expect(db.clubBankStatement.findMany).not.toHaveBeenCalled();
});

it("rejects an inconsistent tenant before checking a pilot", async () => {
  await expect(readPilotStatus({ ctx, tenant: { id: "other" } } as Parameters<typeof readPilotStatus>[0]))
    .rejects.toThrow("Verein prüfen");
  expect(db.clubInvoiceProfile.findUnique).not.toHaveBeenCalled();
  expect(db.clubBankOnboarding.findUnique).not.toHaveBeenCalled();
});

it("skips statement reads when the club has no links", async () => {
  db.clubBankLink.findMany.mockResolvedValueOnce([]);
  expect((await readBankOverview(ctx)).links).toEqual([]);
  expect(db.clubBankLink.findMany.mock.calls[0][0].where).toEqual({ tenantId: "club" });
  expect(db.clubBankStatement.findMany).not.toHaveBeenCalled();
});

it("scopes both reads and only sends the masked account and ownership indicator", async () => {
  db.clubBankLink.findMany.mockResolvedValueOnce([{
    id: "demo", actorId: "other-user", bank: "Testbank", state: "ACTIVE", provider: "test",
    statements: [{ account: "synthetic-full-account", suffix: "0123", asOf: "2026-11-01", balance: 100 }],
  }]);
  db.clubBankStatement.findMany.mockResolvedValueOnce([]);
  const result = await readBankOverview(ctx);
  expect(db.clubBankStatement.findMany.mock.calls[0][0].where.tenantId).toBe("club");
  expect(result.links[0].own).toBe(false);
  expect(result.links[0].accounts[0].suffix).toBe("0123");
  expect(JSON.stringify(result)).not.toMatch(/synthetic-full-account|other-user/);
});
