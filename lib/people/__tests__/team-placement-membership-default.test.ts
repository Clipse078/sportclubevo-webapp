import { beforeEach, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  rights: vi.fn(),
  teamSeason: vi.fn(),
  unit: vi.fn(),
  category: vi.fn(),
  categories: vi.fn(),
  update: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordPermissions: mocks.rights }));
vi.mock("@/lib/audit/audit-record", () => ({ writeAuditRecord: mocks.audit }));

import { getTeamPlacementMembershipDefault, setTeamPlacementMembershipDefault } from "../team-placement-membership-default";

const tenant = { id: "tenant-a", key: "club-a" };
const actor = { id: "editor" };
const scope = { teamId: "team-a", teamSeasonId: "team-season-a" };
const input = { orgUnitId: "org-a", categoryId: "guest", expectedCategoryId: null };
const placement = { id: "link-a", orgUnitId: "org-a", tenantId: "tenant-a", membershipCategoryOverrideId: null };
const inherited = { id: "juniors", name: "Junioren", archivedAt: null };

beforeEach(() => {
  vi.resetAllMocks();
  mocks.transaction.mockImplementation(run => run({
    teamSeason: { findFirst: mocks.teamSeason },
    orgUnit: { findFirst: mocks.unit },
    membershipCategory: { findFirst: mocks.category, findMany: mocks.categories },
    teamSeasonOrgUnit: { update: mocks.update },
  }));
  mocks.rights.mockResolvedValue({
    platform: [],
    tenant: [PERMISSIONS.TEAMS_MANAGE, PERMISSIONS.ORG_MANAGE, PERMISSIONS.PEOPLE_MANAGE, PERMISSIONS.USERS_MANAGE_MEMBERSHIPS],
  });
  mocks.teamSeason.mockResolvedValue({ orgUnits: [placement] });
  mocks.unit.mockResolvedValue({ name: "Junioren", defaultMembershipCategory: inherited });
  mocks.category.mockResolvedValue({ id: "guest" });
  mocks.categories.mockResolvedValue([{ id: "guest", name: "Gastmitgliedschaft", archivedAt: null }]);
  mocks.update.mockResolvedValue({ id: "link-a" });
});

it("lists the primary unit and inherited choice without changing the placement", async () => {
  const response = await getTeamPlacementMembershipDefault(tenant, actor, scope);

  expect(response).toMatchObject({
    ok: true,
    settings: {
      orgUnitId: "org-a", inheritedCategoryName: "Junioren", overrideCategoryId: null,
      categories: [{ id: "guest", name: "Gastmitgliedschaft", archived: false }],
    },
  });
  expect(mocks.update).not.toHaveBeenCalled();
});

it("updates only one primary placement and writes an audit entry in the transaction", async () => {
  expect(await setTeamPlacementMembershipDefault(tenant, actor, scope, input)).toEqual({ ok: true, overrideCategoryId: "guest" });

  expect(mocks.transaction).toHaveBeenCalledExactlyOnceWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(mocks.update).toHaveBeenCalledExactlyOnceWith({
    where: {
      id: "link-a", tenantId: "tenant-a", teamSeasonId: "team-season-a",
      orgUnitId: "org-a", isPrimary: true, membershipCategoryOverrideId: null,
    },
    data: { membershipCategoryOverrideId: "guest" },
    select: { id: true },
  });
  expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(expect.any(Object), expect.objectContaining({
    beforeJson: { membershipCategoryOverrideId: null },
    afterJson: { membershipCategoryOverrideId: "guest" },
  }));
});

it("rejects stale, ambiguous or foreign placements without altering links", async () => {
  for (const orgUnits of [
    [{ ...placement, tenantId: "tenant-b" }],
    [placement, { ...placement, id: "link-b", orgUnitId: "org-b" }],
    [{ ...placement, membershipCategoryOverrideId: "another" }],
    [{ ...placement, orgUnitId: "another" }],
  ]) {
    mocks.teamSeason.mockResolvedValueOnce({ orgUnits });
    expect(await setTeamPlacementMembershipDefault(tenant, actor, scope, input)).toMatchObject({ ok: false, status: 409 });
  }
  expect(mocks.update).not.toHaveBeenCalled();
});

it("rejects missing category, impersonation and platform-only catalogue grants", async () => {
  mocks.category.mockResolvedValueOnce(null);
  expect(await setTeamPlacementMembershipDefault(tenant, actor, scope, input)).toMatchObject({ ok: false, status: 404 });
  expect(await setTeamPlacementMembershipDefault(tenant, { ...actor, isImpersonating: true }, scope, input))
    .toMatchObject({ ok: false, status: 403 });
  mocks.rights.mockResolvedValueOnce({
    tenant: [PERMISSIONS.TEAMS_MANAGE, PERMISSIONS.ORG_MANAGE],
    platform: [PERMISSIONS.USERS_MANAGE_MEMBERSHIPS, PERMISSIONS.PEOPLE_MANAGE],
  });
  expect(await getTeamPlacementMembershipDefault(tenant, actor, scope)).toMatchObject({ ok: false, status: 403 });
  expect(mocks.update).not.toHaveBeenCalled();
});

it("clears the override to re-enable the inherited suggestion", async () => {
  mocks.teamSeason.mockResolvedValueOnce({ orgUnits: [{ ...placement, membershipCategoryOverrideId: "guest" }] });
  expect(await setTeamPlacementMembershipDefault(tenant, actor, scope, {
    ...input, categoryId: null, expectedCategoryId: "guest",
  })).toEqual({ ok: true, overrideCategoryId: null });
  expect(mocks.category).not.toHaveBeenCalled();
  expect(mocks.update.mock.calls[0][0].data).toEqual({ membershipCategoryOverrideId: null });
});
