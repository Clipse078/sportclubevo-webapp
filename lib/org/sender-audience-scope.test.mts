import { beforeEach, expect, test, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const f = vi.hoisted(() => ({
  member: vi.fn(), eventOrigin: vi.fn(), teamScope: vi.fn(), teamAccess: vi.fn(),
  units: vi.fn(), trainers: vi.fn(), self: vi.fn(), grants: vi.fn(), unitAudience: vi.fn(), teamAudience: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  tenant: { findFirst: async () => ({ key: "club" }) },
  tenantMembership: { findFirst: f.member },
  orgUnitMembership: { findMany: f.units }, trainerTeamMember: { findMany: f.trainers },
  person: { findFirst: f.self },
} }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  createEffectivePermissionResolver: () => ({ getEffectivePermissions: f.grants }),
  readFreshRecordSources: async (_db: unknown, { tenantId, userId }: { tenantId:string; userId:string }) => {
    const membership = await f.member({ where: { tenantId, userId, isActive:true, tenant:{status:"ACTIVE"},user:{isActive:true} }, select:{id:true} });
    if (!membership) return null;
    return {denied:new Set(),...await f.grants()};
  },
}));
vi.mock("@/lib/requirements/requirement-audience-resolvers", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/requirements/requirement-audience-resolvers")>(),
  resolveOrgUnitAudiencePersonIds: f.unitAudience, resolveTeamAudiencePersonIds: f.teamAudience,
}));
vi.mock("@/lib/communication/event/event-sender-scope", () => ({ resolveEventSenderOrigin: f.eventOrigin }));

vi.mock("@/lib/communication/team/team-communication-authorization-scope", () => ({
  getTeamCommunicationAuthorizationScope: f.teamScope, resolveTeamCommunicationFromScope: f.teamAccess,
}));
import { activeAudienceUnitWhere } from "@/lib/requirements/requirement-audience-resolvers";
import { resolveSenderCommunicationScope } from "@/lib/communication/platform/recipient-resolution/sender-communication-scope";

const sender = { tenantId: "club", senderUserId: "trainer", context: { kind: "DIRECT", tenantId: "club" } } as const;

beforeEach(() => {
  vi.resetAllMocks();
  f.member.mockResolvedValue({ id: "active-member" });
  f.teamScope.mockResolvedValue({ tenantId: "club", userId: "trainer" });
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
      orgUnit: activeAudienceUnitWhere("club"),
      AND: [
        { OR: [{ personId: null }, { person: { tenantId: "club", isActive: true, userId: "trainer" } }] },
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

test("inactive, deleted or foreign membership cannot use stale grants or roster fallback", async () => {
  f.member.mockResolvedValueOnce(null);
  expect((await resolveSenderCommunicationScope(sender)).scope.allowedSubjectPersonIds.size).toBe(0);
  expect(f.member).toHaveBeenCalledWith({
    where: { tenantId: "club", userId: "trainer", isActive: true, tenant: { status: "ACTIVE" }, user: { isActive: true } },
    select: { id: true },
  });
  expect(f.grants).not.toHaveBeenCalled();
  expect(f.units).not.toHaveBeenCalled();
});

const team = { ...sender, context: { kind: "TEAM", teamId: "team-a" } } as const;

test.each([null, { canView: false, canSend: false }])("team preview denies a team without canonical view authority", async (access) => {
  f.teamAccess.mockReturnValueOnce(access);
  expect((await resolveSenderCommunicationScope(team)).scope.allowedSubjectPersonIds.size).toBe(0);
  expect(f.teamScope).toHaveBeenCalledWith("club", "trainer");
  expect(f.teamAudience).not.toHaveBeenCalled();
});

test("read-only team actor can preview but not dispatch", async () => {
  f.teamAccess.mockReturnValue({ canView: true, canSend: false });
  f.teamAudience.mockResolvedValue(["p-team"]);
  expect((await resolveSenderCommunicationScope({ ...team, mode: "PREVIEW" })).scope.allowedSubjectPersonIds)
    .toEqual(new Set(["p-team"]));
  expect((await resolveSenderCommunicationScope({ ...team, mode: "DISPATCH" })).scope.allowedSubjectPersonIds.size).toBe(0);
  expect(f.teamAudience).toHaveBeenCalledTimes(1);
});

test("authorised team sender, even with a wider target group grant, stays inside the requested team", async () => {
  f.teamAccess.mockReturnValue({ canView: true, canSend: true });
  f.teamAudience.mockResolvedValue(["p-team"]);
  f.grants.mockResolvedValue({ tenant: [PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE] });
  expect((await resolveSenderCommunicationScope({ ...team, mode: "DISPATCH" })).scope.allowedSubjectPersonIds)
    .toEqual(new Set(["p-team"]));
  expect(f.teamAudience).toHaveBeenCalledWith("club", ["team-a"]);
  expect(f.grants).not.toHaveBeenCalled();
});

test("team event uses canonical team authorization, not target group management", async () => {
  const event = { ...sender, context: { kind: "EVENT", eventId: "training-a" } } as const;
  f.eventOrigin.mockResolvedValue({ kind: "TEAMS", teamIds: ["team-a"] });
  f.teamAccess.mockReturnValue({ canView: true, canSend: false });
  expect((await resolveSenderCommunicationScope({ ...event, mode: "DISPATCH" })).scope.allowedSubjectPersonIds.size).toBe(0);
  expect(f.teamAudience).not.toHaveBeenCalled();
  expect(f.teamAccess).toHaveBeenCalledWith({ tenantId: "club", userId: "trainer" }, "team-a");
});

test("unknown or foreign event cannot use whole-club fallback", async () => {
  f.eventOrigin.mockResolvedValue(null);
  f.grants.mockResolvedValue({ tenant: [PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE] });
  const event = { ...sender, context: { kind: "EVENT", eventId: "foreign-event" } } as const;
  expect((await resolveSenderCommunicationScope(event)).scope.allowedSubjectPersonIds.size).toBe(0);
  expect(f.eventOrigin).toHaveBeenCalledWith({ tenantId: "club", eventId: "foreign-event" });
  expect(f.grants).not.toHaveBeenCalled();
});

test("multi-team event previews only authorised teams and rejects partial dispatch", async () => {
  const event = { ...sender, context: { kind: "EVENT", eventId: "synthetic-tournament" } } as const;
  f.eventOrigin.mockResolvedValue({ kind: "TEAMS", teamIds: ["team-a", "team-b"] });
  f.teamAccess.mockImplementation((_scope, id) => ({ canView: id === "team-a", canSend: id === "team-a" }));
  f.teamAudience.mockResolvedValue(["p-team-a"]);
  expect((await resolveSenderCommunicationScope({ ...event, mode: "PREVIEW" })).scope.allowedSubjectPersonIds)
    .toEqual(new Set(["p-team-a"]));
  expect((await resolveSenderCommunicationScope({ ...event, mode: "DISPATCH" })).scope.allowedSubjectPersonIds.size).toBe(0);
  expect(f.teamAudience).toHaveBeenCalledTimes(1);
  expect(f.teamAudience).toHaveBeenCalledWith("club", ["team-a"]);
  f.teamAccess.mockReturnValue({ canView: true, canSend: true });
  f.teamAudience.mockResolvedValue(["p-team-a", "p-team-b"]);
  expect((await resolveSenderCommunicationScope({ ...event, mode: "DISPATCH" })).scope.allowedSubjectPersonIds)
    .toEqual(new Set(["p-team-a", "p-team-b"]));
  expect(f.teamAudience).toHaveBeenLastCalledWith("club", ["team-a", "team-b"]);
});

test("teamless tournament has no organisation fallback", async () => {
  f.eventOrigin.mockResolvedValue({ kind: "TEAMS", teamIds: [] });
  const event = { ...sender, context: { kind: "EVENT", eventId: "synthetic-tournament" } } as const;
  expect((await resolveSenderCommunicationScope(event)).scope.allowedSubjectPersonIds.size).toBe(0);
  expect(f.grants).not.toHaveBeenCalled();
});

test("explicit club-send denial blocks legacy admin scope; independently granted team send stays narrow", async () => {
  f.grants.mockResolvedValueOnce({ tenant:[PERMISSIONS.USERS_MANAGE_MEMBERSHIPS],denied:new Set([PERMISSIONS.COMMUNICATION_CLUB_SEND]) });
  expect((await resolveSenderCommunicationScope(sender)).scope.allowedSubjectPersonIds.size).toBe(0);
  expect(f.units).not.toHaveBeenCalled();
  f.grants.mockResolvedValueOnce({ tenant:[PERMISSIONS.USERS_MANAGE_MEMBERSHIPS, PERMISSIONS.COMMUNICATION_TEAM_SEND],denied:new Set([PERMISSIONS.COMMUNICATION_CLUB_SEND]) });
  const scoped=await resolveSenderCommunicationScope(sender);
  expect(scoped.previewScopeLimited).toBe(true);
  expect(scoped.scope.allowedSubjectPersonIds).toEqual(new Set(["self"]));
});
