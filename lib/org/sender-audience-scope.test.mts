import { beforeEach, expect, test, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const f = vi.hoisted(() => ({
  units: vi.fn(), trainers: vi.fn(), self: vi.fn(), grants: vi.fn(), unitAudience: vi.fn(), teamAudience: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  orgUnitMembership: { findMany: f.units }, trainerTeamMember: { findMany: f.trainers },
  person: { findFirst: f.self },
} }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  createEffectivePermissionResolver: () => ({ getEffectivePermissions: f.grants }),
}));
vi.mock("@/lib/requirements/requirement-audience-resolvers", () => ({
  resolveOrgUnitAudiencePersonIds: f.unitAudience, resolveTeamAudiencePersonIds: f.teamAudience,
}));
vi.mock("@/lib/communication/event/event-participation-anchor", () => ({ resolveTeamIdForEventContextRef: vi.fn() }));

import { resolveSenderCommunicationScope } from "@/lib/communication/platform/recipient-resolution/sender-communication-scope";

const sender = { tenantId: "club", senderUserId: "trainer", context: { kind: "DIRECT", tenantId: "club" } } as const;

beforeEach(() => {
  vi.resetAllMocks();
  f.grants.mockResolvedValue({ tenant: [PERMISSIONS.COMMUNICATION_TEAM_SEND] });
  f.units.mockResolvedValue([]);
  f.trainers.mockResolvedValue([]);
  f.self.mockResolvedValue({ id: "self" });
});

test("restricts limited sender authority to current trainer assignments and effective organisational memberships", async () => {
  expect((await resolveSenderCommunicationScope(sender)).scope.allowedSubjectPersonIds).toEqual(new Set(["self"]));
  expect(f.trainers).toHaveBeenCalledWith({
    where: {
      status: "ACTIVE", person: { userId: "trainer", tenantId: "club", isActive: true },
      teamSeason: { status: "ACTIVE", team: { tenantId: "club", isActive: true }, season: { isActive: true } },
    },
    select: { teamSeason: { select: { teamId: true } } },
  });
  expect(f.units).toHaveBeenCalledWith({
    where: {
      tenantId: "club", userId: "trainer", status: "ACTIVE",
      orgUnit: { tenantId: "club", status: "ACTIVE", archivedAt: null },
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: expect.any(Date) } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: expect.any(Date) } }] },
      ],
    },
    select: { orgUnitId: true },
  });
  expect(f.teamAudience).not.toHaveBeenCalled();
  expect(f.unitAudience).not.toHaveBeenCalled();
});

test("expands only the current team and active organisation scope and deduplicates it", async () => {
  f.trainers.mockResolvedValueOnce([{ teamSeason: { teamId: "current" } }]);
  f.units.mockResolvedValueOnce([{ orgUnitId: "effective" }]);
  f.teamAudience.mockResolvedValueOnce(["one", "self"]);
  f.unitAudience.mockResolvedValueOnce(["one", "two"]);
  expect((await resolveSenderCommunicationScope(sender)).scope.allowedSubjectPersonIds)
    .toEqual(new Set(["one", "two", "self"]));
  expect(f.teamAudience).toHaveBeenCalledWith("club", ["current"]);
  expect(f.unitAudience).toHaveBeenCalledWith("club", ["effective"]);
});

test("a sender without direct-message scope cannot query trainer or organisation membership", async () => {
  f.grants.mockResolvedValueOnce({ tenant: [] });
  expect((await resolveSenderCommunicationScope(sender)).scope.allowedSubjectPersonIds).toEqual(new Set());
  expect(f.trainers).not.toHaveBeenCalled();
  expect(f.units).not.toHaveBeenCalled();
});
