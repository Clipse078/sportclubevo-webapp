import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  tx: vi.fn(),
  seasons: vi.fn(),
  teamSeason: vi.fn(),
  orgUnit: vi.fn(),
  supportsPrimary: vi.fn(),
  readPrimaries: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.tx } }));
vi.mock("@/lib/teams/roster-primary", () => ({
  supportsRosterPrimary: mocks.supportsPrimary,
  readRosterPrimaries: mocks.readPrimaries,
}));

import { suggestMembershipCategory } from "../membership-category-suggestion";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.tx.mockImplementation(run => run({
    season: { findMany: mocks.seasons },
    teamSeason: { findFirst: mocks.teamSeason },
    orgUnit: { findFirst: mocks.orgUnit },
  }));
  mocks.seasons.mockResolvedValue([{ id: "season-a" }]);
  mocks.supportsPrimary.mockResolvedValue(true);
  mocks.readPrimaries.mockResolvedValue([{ teamSeasonId: "team-season-a", available: true }]);
  mocks.teamSeason.mockResolvedValue({ orgUnits: [{ tenantId: "tenant-a", orgUnitId: "org-a" }] });
  mocks.orgUnit.mockResolvedValue({ name: "Junioren", defaultMembershipCategoryId: "category-a" });
});

it("uses the explicit primary roster, active team and same-tenant active category", async () => {
  expect(await suggestMembershipCategory("tenant-a", "person-a")).toEqual({
    categoryId: "category-a",
    orgUnitName: "Junioren",
  });
  expect(mocks.tx).toHaveBeenCalledExactlyOnceWith(expect.any(Function), { isolationLevel: "RepeatableRead" });
  expect(mocks.readPrimaries).toHaveBeenCalledExactlyOnceWith(expect.any(Object), { tenantId: "tenant-a", seasonId: "season-a" }, ["person-a"]);
  expect(mocks.teamSeason).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    where: {
      id: "team-season-a", seasonId: "season-a", status: "ACTIVE",
      team: { tenantId: "tenant-a", isActive: true, tenant: { status: "ACTIVE" } },
    },
  }));
  expect(mocks.orgUnit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    where: expect.objectContaining({
      id: "org-a", tenantId: "tenant-a", status: "ACTIVE", archivedAt: null,
      defaultMembershipCategory: { is: { tenantId: "tenant-a", archivedAt: null } },
    }),
  }));
});

it("returns no suggestion for missing migration, ambiguous season or unavailable primary", async () => {
  mocks.supportsPrimary.mockResolvedValueOnce(false);
  expect(await suggestMembershipCategory("tenant-a", "person-a")).toBeNull();
  mocks.seasons.mockResolvedValueOnce([{ id: "season-a" }, { id: "season-b" }]);
  expect(await suggestMembershipCategory("tenant-a", "person-a")).toBeNull();
  mocks.readPrimaries.mockResolvedValueOnce([{ teamSeasonId: "team-season-a", available: false }]);
  expect(await suggestMembershipCategory("tenant-a", "person-a")).toBeNull();
  expect(mocks.teamSeason).not.toHaveBeenCalled();
});

it("does not infer a primary from secondary, duplicate or foreign links", async () => {
  const own = { tenantId: "tenant-a", orgUnitId: "org-a" };
  const foreign = { tenantId: "tenant-b", orgUnitId: "org-b" };
  mocks.teamSeason.mockResolvedValueOnce({ orgUnits: [foreign] })
    .mockResolvedValueOnce({ orgUnits: [own, foreign] })
    .mockResolvedValueOnce({ orgUnits: [] });

  for (let iteration = 0; iteration < 3; iteration++) {
    expect(await suggestMembershipCategory("tenant-a", "person-a")).toBeNull();
  }
  expect(mocks.orgUnit).not.toHaveBeenCalled();
});

it("ignores an archived category or organisation that no longer matches the active rooted tree", async () => {
  mocks.orgUnit.mockResolvedValueOnce(null);
  expect(await suggestMembershipCategory("tenant-a", "person-a")).toBeNull();
});
