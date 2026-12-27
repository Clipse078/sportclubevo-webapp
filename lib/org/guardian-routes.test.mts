import { beforeEach, expect, test, vi } from "vitest";
import type { RecipientResolutionInput } from "@/lib/communication/platform/recipient-resolution/types";
import { audienceCount } from "./audience-count";
import { resolveCommunicationRecipients, resolveCommunicationRecipientsForDispatch } from "@/lib/communication/platform/recipient-resolution/resolve-recipients";
import { resolveStructuralAudiencePersonIds } from "@/lib/communication/platform/recipient-resolution/structural-resolution";

// Exercise the actual recipient loop, safeguarding, delivery identity mapping,
// preferences and organisation accumulator. No delivery adapter is connected.
const ports = vi.hoisted(() => ({
  people: vi.fn(), guardians: vi.fn(), contexts: vi.fn(), preferences: vi.fn(),
  policy: vi.fn(), pipeline: vi.fn(), profiles: vi.fn(), teams: vi.fn(), accounts: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({prisma: {
  person: {findMany: ports.people}, guardianRelationship: {findMany: ports.guardians},
  team: {findMany: ports.teams}, user: {findMany: ports.accounts},
}}));
vi.mock("@/lib/communication/platform/recipient-resolution/audience-candidate-resolver", () => ({
  resolveAudienceCandidates: async ({ tenantId, audience }: Pick<RecipientResolutionInput, "tenantId" | "audience">) => ({
    candidatePersonIds: audience.components[0]?.structural?.teamIds
      ? await resolveStructuralAudiencePersonIds({ tenantId, selectors: audience.components[0].structural, mode: audience.composition })
      : ["child1", "child2", "adult", "orphan", "inactive", "outside"],
    excludedRecipients: [],
  }),
  createAudienceCandidateResolutionPort: vi.fn(),
}));
vi.mock("@/lib/communication/platform/recipient-resolution/channel-eligibility", () => ({
  loadPersonChannelProfiles: ports.profiles, isPersonEligibleForChannel: () => true,
}));
vi.mock("@/lib/communication/platform/recipient-resolution/guardian-expansion", () => ({
  loadGuardianExpansionsForSubjects: async () => [], createGuardianExpansionPortForTenant: vi.fn(),
}));
vi.mock("@/lib/communication/preferences/communication-preference-service", () => ({
  loadExplicitUserPreferenceMap: ports.preferences, loadExplicitSponsorContactPreferenceMap: vi.fn(),
}));
vi.mock("@/lib/notifications/requirement-recipient-resolution", () => ({loadSubjectPersonNotificationContexts: ports.contexts}));
vi.mock("@/lib/communication/platform/recipient-resolution/sender-communication-scope", () => ({
  resolveSenderCommunicationScope: async () => ({scope: {allowedSubjectPersonIds: new Set(["child1", "child2", "adult", "orphan", "inactive"])}, previewScopeLimited: true}),
}));
vi.mock("@/lib/communication/platform/recipient-resolution/pipeline", () => ({runRecipientResolutionPipeline: ports.pipeline}));
vi.mock("@/lib/communication/platform/safeguarding/tenant-safeguarding-policy", () => ({
  loadTenantCommunicationSafeguardingPolicy: ports.policy,
}));

const input: RecipientResolutionInput = {
  tenantId: "test", senderActor: {userId: "operator"}, context: {kind: "ORGANISATION", tenantId: "test"},
  audience: {composition: "UNION", components: [{structural: {orgUnitIds: ["unit"]}}, {explicit: {includePersonIds: ["child1", "child2"]}}]},
  mode: "PREVIEW", channel: "IN_APP", category: "CLUB_INFORMATION",
};
const policy = {
  safeguardingEnabled: true, minorAgeThresholdYears: 18, guardianOnlyDeliveryRequired: true,
  deliverToAllActiveGuardians: true, allowDirectMinorDelivery: false,
};
const link = (childPersonId: string, userId: string, isPrimary = false) => ({
  id: childPersonId + "-" + userId, childPersonId, guardianPersonId: "p-" + userId, isPrimary,
  guardianPerson: {isActive: true, userId},
});
beforeEach(() => {
  vi.resetAllMocks();
  ports.policy.mockResolvedValue(policy);
  const currentYear = new Date().getUTCFullYear();
  const rows = ["child1", "child2", "adult", "orphan", "inactive"].map(id => ({
    id, userId: id === "adult" ? "shared" : "self-" + id,
    dateOfBirth: new Date(Date.UTC(currentYear - (id === "adult" ? 35 : 9), 0, 1)),
  }));
  ports.people.mockImplementation(async ({where}) => where.isActive ? rows.filter(row => row.id !== "inactive") : rows);
  ports.profiles.mockResolvedValue(new Map(rows.map(row => [row.id, {...row, isActive: row.id !== "inactive"}])));
  ports.guardians.mockResolvedValue([
    link("child1", "shared", true), link("child1", "second"), link("child1", "muted"),
    link("child2", "shared", true), link("child2", "second"), link("child2", "expired"),
  ]);
  // A separate notification lookup can predate a new guardian relation.
  ports.contexts.mockResolvedValue(new Map([["adult", {selfUserId: "shared", guardianUserIds: []}]]));
  ports.accounts.mockImplementation(async ({where}) => where.id.in
    .filter((id: string) => id !== "expired")
    .map((id: string) => ({ id, email: id + "@example.test" })));
  ports.preferences.mockImplementation(async ({userIds}) => new Map(
    userIds.filter((id: string) => id === "muted").map((id: string) => [id + ":CLUB_INFORMATION:IN_APP", "DISABLED"]),
  ));
});
test("uses actual guardian identities for preferences and counts shared accounts once across siblings and roles", async () => {
  const counts = audienceCount();
  const resolution = await resolveCommunicationRecipients(input, {previewRoutes: counts.add});
  expect(counts.keys().sort()).toEqual(["second", "shared"]);
  expect(counts.summary(["shared", "second", "muted"])).toEqual({total: 2, viaGuardian: 2});
  expect(resolution.effectiveRecipientPersonIds).toEqual(["adult", "child1", "child2"]);
  expect(ports.contexts).not.toHaveBeenCalled();
  expect(ports.profiles).not.toHaveBeenCalled();
  expect(ports.people.mock.calls[0][0].select).toEqual({id: true, dateOfBirth: true, userId: true});
  expect(ports.preferences).toHaveBeenCalledTimes(1);
  expect(ports.preferences.mock.calls[0][0]).toMatchObject({
    tenantId: "test", categories: ["CLUB_INFORMATION"], channels: ["IN_APP"],
    userIds: expect.arrayContaining(["shared", "second", "muted"]),
  });
  expect(ports.guardians).toHaveBeenCalledTimes(1);
  expect(ports.accounts).toHaveBeenCalledTimes(1);
  expect(ports.accounts).toHaveBeenCalledWith({
    where: { id: { in: expect.arrayContaining(["shared", "expired", "muted"]) }, isActive: true,
      tenantMemberships: { some: { tenantId: "test", isActive: true, tenant: { status: "ACTIVE" } } } },
    select: { id: true },
  });
  const relationship = ports.guardians.mock.calls[0][0].where;
  expect(relationship).toMatchObject({
    tenantId: "test", childPerson: {tenantId: "test"}, guardianPerson: {tenantId: "test", isActive: true},
  });
  expect(relationship.childPersonId.in).toEqual(["child1", "child2", "adult", "orphan"]);
  expect(resolution.guardianExpansions).toContainEqual({
    sourcePersonId: "child1", guardianPersonId: "p-shared", policyReason: "PRIMARY_GUARDIAN",
  });
  expect(ports.pipeline).not.toHaveBeenCalled();
});
test("primary-only policy never substitutes an opted-out primary with another guardian or the child", async () => {
  ports.policy.mockResolvedValue({...policy, deliverToAllActiveGuardians: false});
  ports.guardians.mockResolvedValue([link("child1", "muted", true), link("child1", "second")]);
  const counts = audienceCount();
  await resolveCommunicationRecipients(input, {previewRoutes: counts.add});
  expect(counts.summary(["shared", "muted", "second", "self-child1"])).toEqual({total: 1, viaGuardian: 0});
});

test("a squad change at the current-season source reaches the preview with live guardian preferences", async () => {
  const teamAudience = {
    ...input,
    audience: { composition: "UNION" as const, components: [{ structural: { teamIds: ["team"] } }] },
  };
  const tenantPerson = { tenantId: "test", isActive: true };
  const row = (personId: string) => ({ personId });
  const team = (playerIds: string[]) => [{
    teamSeasons: [{ playerSquadMembers: playerIds.map(row), trainerTeamMembers: [row("adult")] }],
  }];
  ports.people.mockImplementation(async ({ where }) => where.id.in.map((id: string) => ({
    id, userId: id === "adult" ? "shared" : "self-" + id,
    dateOfBirth: new Date(Date.UTC(new Date().getUTCFullYear() - (id === "adult" ? 35 : 9), 0, 1)),
  })));
  ports.teams.mockResolvedValueOnce(team(["child2"]));
  const first = audienceCount();
  const before = await resolveCommunicationRecipients(teamAudience, { previewRoutes: first.add });
  expect(before.effectiveRecipientPersonIds).toEqual(["adult", "child2"]);
  expect(first.summary(["shared", "second"])).toEqual({ total: 2, viaGuardian: 2 });
  expect(ports.teams).toHaveBeenCalledWith({
    where: { id: { in: ["team"] }, tenantId: "test", isActive: true, tenant: { status: "ACTIVE" } },
    select: { teamSeasons: {
      where: { status: "ACTIVE", season: { isActive: true } },
      select: {
        playerSquadMembers: { where: { status: { in: ["ACTIVE", "INJURED", "ABSENT"] }, person: tenantPerson }, select: { personId: true } },
        trainerTeamMembers: { where: { status: "ACTIVE", person: tenantPerson }, select: { personId: true } },
      },
    } },
  });

  ports.teams.mockResolvedValueOnce(team(["child2", "child1"]));
  ports.preferences.mockResolvedValueOnce(new Map([
    ["shared:CLUB_INFORMATION:IN_APP", "DISABLED"], ["muted:CLUB_INFORMATION:IN_APP", "DISABLED"],
  ]));
  const second = audienceCount();
  const after = await resolveCommunicationRecipients(teamAudience, { previewRoutes: second.add });
  expect(after.effectiveRecipientPersonIds).toEqual(["child1", "child2"]);
  expect(second.summary(["shared", "second", "muted"])).toEqual({ total: 1, viaGuardian: 1 });
  expect(ports.pipeline).not.toHaveBeenCalled();
});

test("foreign, missing or archived teams are rejected before an audience is disclosed", async () => {
  ports.teams.mockResolvedValue([]);
  await expect(resolveCommunicationRecipients({
    ...input,
    audience: { composition: "UNION", components: [{ structural: { teamIds: ["unavailable"] } }] },
  })).rejects.toThrow("INVALID_TEAM_AUDIENCE");
  expect(ports.people).not.toHaveBeenCalled();
  expect(ports.preferences).not.toHaveBeenCalled();
});
test("dispatch cannot invoke the organisation preview collector", async () => {
  const collector = vi.fn();
  await resolveCommunicationRecipients({...input, mode: "DISPATCH"}, {previewRoutes: collector});
  expect(collector).not.toHaveBeenCalled();
  expect(ports.contexts).not.toHaveBeenCalled();
  expect(ports.pipeline).not.toHaveBeenCalled();
});

test("a detached account cannot re-enter the preview via an earlier profile lookup", async () => {
  ports.people.mockResolvedValue([{id: "adult", userId: null, dateOfBirth: new Date("1980-01-01")}]);
  ports.guardians.mockResolvedValue([]);
  const counts = audienceCount();
  await resolveCommunicationRecipients(input, {previewRoutes: counts.add});
  expect(counts.keys()).toEqual([]);
  expect(ports.preferences.mock.calls[0][0].userIds).toEqual([]);
  expect(ports.people.mock.calls[0][0].where).toMatchObject({tenantId: "test", isActive: true});
});

test("remains silent if preference reads fail or the channel is not the in-app preview", async () => {
  const routes = vi.fn();
  ports.preferences.mockRejectedValueOnce(new Error("read unavailable"));
  await expect(resolveCommunicationRecipients(input, {previewRoutes: routes})).rejects.toThrow("read unavailable");
  expect(routes).not.toHaveBeenCalled();
  await resolveCommunicationRecipients({...input, channel: "PUSH"}, {previewRoutes: routes});
  expect(routes).not.toHaveBeenCalled();
  expect(ports.pipeline).not.toHaveBeenCalled();
});

test("dispatch freezes the same eligible routes, not all guardians of an eligible subject", async () => {
  const result = await resolveCommunicationRecipientsForDispatch(input, "synthetic-draft");
  expect(result.pipeline.subjectPersonIds).toEqual(["adult", "child1", "child2"]);
  expect(result.pipeline.deliveryTargets.map(({subjectPersonId, deliveryUserId, viaGuardianSubstitution}) =>
    [subjectPersonId, deliveryUserId, viaGuardianSubstitution],
  )).toEqual(expect.arrayContaining([
    ["adult", "shared", false], ["child1", "shared", true], ["child1", "second", true],
    ["child2", "shared", true], ["child2", "second", true],
  ]));
  expect(result.pipeline.deliveryTargets).toHaveLength(5);
  expect(result.pipeline.deliveryTargets.some(r => ["muted", "expired"].includes(r.deliveryUserId))).toBe(false);
  expect(ports.pipeline).not.toHaveBeenCalled();
  expect(ports.preferences).toHaveBeenCalledTimes(1);
  expect(ports.guardians).toHaveBeenCalledTimes(1);
  expect(ports.accounts).toHaveBeenCalledTimes(1);
});

test("commercial route rules exclude minors and unknown ages before consent can be treated as delivery permission", async () => {
  const result = await resolveCommunicationRecipientsForDispatch({
    ...input, category: "SPONSOR_COMMERCIAL", channel: "EMAIL",
  }, "synthetic-draft");
  expect(result.pipeline.deliveryTargets).toEqual([]);
  expect(result.core.excludedRecipients).toContainEqual({personId: "child1", reasonCodes: ["SAFEGUARDING_POLICY"]});
  ports.preferences.mockResolvedValueOnce(new Map([["shared:SPONSOR_COMMERCIAL:EMAIL", "ENABLED"]]));
  const permitted = await resolveCommunicationRecipientsForDispatch({
    ...input, category: "SPONSOR_COMMERCIAL", channel: "EMAIL",
  }, "synthetic-draft");
  expect(permitted.pipeline.deliveryTargets).toEqual([expect.objectContaining({subjectPersonId: "adult", deliveryUserId: "shared", viaGuardianSubstitution: false})]);
});
