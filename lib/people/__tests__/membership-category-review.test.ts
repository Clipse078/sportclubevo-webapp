import { beforeEach, describe, expect, it, vi } from "vitest";
import { MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS } from "../membership-category-service";
import { readMembershipCategoryReview } from "../membership-category-review";

const m = vi.hoisted(() => ({ tenant: vi.fn(), groupBy: vi.fn(), transaction: vi.fn(), rights: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: m.transaction } }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordPermissions: m.rights }));

const tx = { tenant: { findFirst: m.tenant }, personMembership: { groupBy: m.groupBy } };
const actor = "local-account";
const club = "local-tenant";
const key = "local-club";
const now = new Date("2026-12-26T23:45:00Z");

describe("membership category coverage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.transaction.mockImplementation(fn => fn(tx));
    m.tenant.mockResolvedValue({ key, timezone: "Europe/Zurich" });
    m.rights.mockResolvedValue({ tenant: MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS, platform: [] });
  });

  it("returns only four aggregate classes from a consistent club-local calendar window", async () => {
    m.groupBy
      .mockResolvedValueOnce([{ membershipType: "ACTIVE_MEMBER", _count: { _all: 3 } }, { membershipType: "PASSIVE_MEMBER", _count: { _all: 2 } }])
      .mockResolvedValueOnce([{ membershipType: "ACTIVE_MEMBER", _count: { _all: 1 } }, { membershipType: "PASSIVE_MEMBER", _count: { _all: 2 } }])
      .mockResolvedValueOnce([{ membershipType: "ACTIVE_MEMBER", _count: { _all: 1 } }]);
    expect(await readMembershipCategoryReview(club, actor, now)).toEqual({
      day: "2026-12-27",
      rows: [
        { legacyType: "ACTIVE_MEMBER", current: 3, unclassified: 1, archived: 1 },
        { legacyType: "PASSIVE_MEMBER", current: 2, unclassified: 2, archived: 0 },
        { legacyType: "HONORARY_MEMBER", current: 0, unclassified: 0, archived: 0 },
        { legacyType: "OTHER", current: 0, unclassified: 0, archived: 0 },
      ],
    });
    expect(m.transaction).toHaveBeenCalledExactlyOnceWith(expect.any(Function), { isolationLevel: "RepeatableRead" });
    expect(m.tenant).toHaveBeenCalledExactlyOnceWith({
      where: { id: club, status: "ACTIVE" }, select: { key: true, timezone: true },
    });
    expect(m.rights).toHaveBeenCalledExactlyOnceWith(tx, { tenantId: club, tenantKey: key, userId: actor });
    const scope = {
      tenantId: club, person: { tenantId: club, isActive: true }, status: "ACTIVE",
      startsAt: { lt: new Date("2026-12-28") },
      OR: [{ endsAt: null }, { endsAt: { gte: new Date("2026-12-27") } }],
    };
    const group = { by: ["membershipType"], _count: { _all: true } };
    expect(m.groupBy.mock.calls).toEqual([
      [{ ...group, where: scope }],
      [{ ...group, where: { ...scope, categoryId: null } }],
      [{ ...group, where: { ...scope, category: { is: { tenantId: club, archivedAt: { not: null } } } } }],
    ]);
  });

  it("denies an inactive or unknown club before checking for membership data", async () => {
    m.tenant.mockResolvedValueOnce(null);
    expect(await readMembershipCategoryReview(club, actor, now)).toBeNull();
    expect(m.groupBy).not.toHaveBeenCalled();
    expect(m.rights).not.toHaveBeenCalled();
  });

  it("requires all existing tenant permissions and excludes equivalent platform permissions", async () => {
    const [first, ...other] = MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS;
    m.rights.mockResolvedValueOnce({ tenant: other, platform: [first] });
    expect(await readMembershipCategoryReview(club, actor, now)).toBeNull();
    expect(m.groupBy).not.toHaveBeenCalled();
  });
});
