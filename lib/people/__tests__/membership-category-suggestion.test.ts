import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  tx: vi.fn(),
  seasons: vi.fn(),
  teamSeason: vi.fn(),
  orgUnit: vi.fn(),
  category: vi.fn(),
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
    membershipCategory: { findFirst: mocks.category },
  }));
  mocks.seasons.mockResolvedValue([{ id: "season-a" }]);
  mocks.supportsPrimary.mockResolvedValue(true);
  mocks.readPrimaries.mockResolvedValue([{ teamId: "team-a", teamSeasonId: "team-season-a", available: true }]);
  mocks.teamSeason.mockResolvedValue({
    orgUnits: [{ id: "placement-a", tenantId: "tenant-a", orgUnitId: "org-a", membershipCategoryOverrideId: null }],
  });
  mocks.orgUnit.mockResolvedValue({
    name: "Junioren", defaultMembershipCategory: { id: "category-a", name: "Junioren", archivedAt: null },
  });
  mocks.category.mockResolvedValue({ id: "override-a" });
});

it("uses the explicit primary roster, active team and same-tenant active category", async () => {
  expect(await suggestMembershipCategory("tenant-a", "person-a")).toEqual({
    categoryId: "category-a",
    orgUnitName: "Junioren",
    source: "organisation",
  });
  expect(mocks.tx).toHaveBeenCalledExactlyOnceWith(expect.any(Function), { isolationLevel: "RepeatableRead" });
  expect(mocks.readPrimaries).toHaveBeenCalledExactlyOnceWith(expect.any(Object), { tenantId: "tenant-a", seasonId: "season-a" }, ["person-a"]);
  expect(mocks.teamSeason).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    where: {
      id: "team-season-a", teamId: "team-a", status: "ACTIVE",
      season: { isActive: true },
      team: { tenantId: "tenant-a", isActive: true, tenant: { status: "ACTIVE" } },
    },
  }));
  expect(mocks.orgUnit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    where: expect.objectContaining({
      id: "org-a", tenantId: "tenant-a", status: "ACTIVE", archivedAt: null,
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

it("offers the active team override before a unit default and never falls back from an archived override", async () => {
  mocks.teamSeason.mockResolvedValue({
    orgUnits: [{ id: "placement-a", tenantId: "tenant-a", orgUnitId: "org-a", membershipCategoryOverrideId: "override-a" }],
  });

  expect(await suggestMembershipCategory("tenant-a", "person-a")).toMatchObject({
    categoryId: "override-a", source: "team",
  });
  expect(mocks.category).toHaveBeenCalledExactlyOnceWith({
    where: { id: "override-a", tenantId: "tenant-a", archivedAt: null },
    select: { id: true },
  });

  mocks.category.mockResolvedValueOnce(null);
  expect(await suggestMembershipCategory("tenant-a", "person-a")).toBeNull();
});

it("accepts only a valid effective date in the uniquely active season", async () => {
  mocks.seasons.mockResolvedValue([{id:"season-a",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}]);
  expect(await suggestMembershipCategory("tenant-a","person-a","2027-07-01")).toBeNull();
  expect(mocks.readPrimaries).not.toHaveBeenCalled();
  expect(await suggestMembershipCategory("tenant-a","person-a","2027-02-30")).toBeNull();
  expect(await suggestMembershipCategory("tenant-a","person-a","2027-06-30")).toMatchObject({categoryId:"category-a"});
});
