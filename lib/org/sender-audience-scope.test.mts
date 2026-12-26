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

test.each(["DIRECT", "ORGANISATION"] as const)("rejects mismatched %s tenant before resolving any grants", async (kind) => {
  f.grants.mockResolvedValueOnce({ tenant: [PERMISSIONS.COMMUNICATION_CLUB_SEND] });
  const result = await resolveSenderCommunicationScope({ ...sender, context: { kind, tenantId: "other" } });
  expect(result.previewScopeLimited).toBe(true);
  expect(result.scope.allowedSubjectPersonIds).toEqual(new Set());
  expect(f.grants).not.toHaveBeenCalled();
  expect(f.self).not.toHaveBeenCalled();
});

test("a failed team lookup cannot produce a partial preview", async () => {
  f.units.mockResolvedValueOnce([{ orgUnitId: "unit" }]);
  f.trainers.mockResolvedValueOnce([{ teamSeason: { teamId: "current" } }]);
  f.unitAudience.mockResolvedValueOnce(["one"]);
  f.teamAudience.mockRejectedValueOnce(new Error("lookup failed"));
  await expect(resolveSenderCommunicationScope(sender)).rejects.toThrow("lookup failed");
});

test("independent membership reads start without waiting for the unit query", async () => {
  let finish!: (rows: never[]) => void;
  f.units.mockReturnValueOnce(new Promise<never[]>((resolve) => { finish = resolve; }));
  const result = resolveSenderCommunicationScope(sender);
  try {
    await vi.waitFor(() => expect(f.units).toHaveBeenCalledOnce());
    expect(f.trainers).toHaveBeenCalledOnce();
    expect(f.self).toHaveBeenCalledOnce();
  } finally {
    finish([]);
  }
  expect((await result).scope.allowedSubjectPersonIds).toEqual(new Set(["self"]));
});

test("overlapping memberships expand once each and retain a stable union regardless of completion order", async () => {
  const trainer = { teamSeason: { teamId: "current" } };
  f.trainers.mockResolvedValueOnce([trainer, trainer]);
  f.units.mockResolvedValueOnce([{ orgUnitId: "unit" }, { orgUnitId: "unit" }]);
  f.self.mockResolvedValueOnce(null);
  let finish!: (rows: string[]) => void;
  f.unitAudience.mockReturnValueOnce(new Promise<string[]>((resolve) => { finish = resolve; }));
  f.teamAudience.mockResolvedValueOnce(["team", "shared"]);
  const result = resolveSenderCommunicationScope(sender);
  try {
    await vi.waitFor(() => expect(f.unitAudience).toHaveBeenCalledOnce());
    expect(f.teamAudience).toHaveBeenCalledOnce();
    expect(f.teamAudience).toHaveBeenCalledWith("club", ["current"]);
    expect(f.unitAudience).toHaveBeenCalledWith("club", ["unit"]);
  } finally {
    finish(["unit", "shared"]);
  }
  expect([...(await result).scope.allowedSubjectPersonIds]).toEqual(["unit", "shared", "team"]);
});
