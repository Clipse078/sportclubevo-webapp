import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PersonalContext } from "@/lib/dashboard/personal-context/types";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { personalScopeFingerprint } from "../read-model/personal-scope-fingerprint";
import { readPersonalDashboardProjection } from "../read-model/read";
import { encodePersonalDashboardReadModelPayload } from "../read-model/payload-codec";
import { PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION } from "../read-model/constants";
import type { PersonalDashboardReadModelPayloadV1 } from "../read-model/types";
import { buildTrainingActivityPresentation } from "@/lib/sporting-activity-presentation/builders";

const mock = vi.hoisted(() => ({ find: vi.fn(), training: vi.fn(), scope: vi.fn(), fresh: vi.fn(), family: vi.fn(), rebuild: vi.fn(), schedule: vi.fn(), actor: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { personalDashboardReadModel: { findUnique: mock.find }, trainingSession: { findMany: mock.training }, tenant: { findUnique: vi.fn().mockResolvedValue({ name: "Synthetic" }) } } }));
vi.mock("@/lib/dashboard/personal-context", () => ({ resolvePersonalContext: mock.scope, resolvePersonalContextFresh: mock.fresh }));
vi.mock("../read-model/personal-participation-scope", () => ({ loadLivePersonalParticipationScope: mock.family }));
vi.mock("../read-model/rebuild", () => ({ rebuildPersonalDashboardReadModel: mock.rebuild }));
vi.mock("../read-model/invalidate", () => ({ schedulePersonalDashboardReadModelRebuild: mock.schedule }));
vi.mock("@/lib/server/request-cache", () => ({ getTenantClubCrestUrlCached: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/visibility/get-actor-context", () => ({ getActorContext: mock.actor }));

const context = (): PersonalContext => ({
  tenantId: "alpha", userId: "user", personId: "person", hasLinkedPerson: true, hasActiveTenantMembership: true,
  teams: [{ teamId: "own", teamName: "Own", kinds: ["TRAINER"], teamSeasonIds: ["own-current"], assignmentFunctionKeys: [] },
    { teamId: "second", teamName: "Second", kinds: ["PLAYER"], teamSeasonIds: ["second-current"], assignmentFunctionKeys: [] }],
  orgUnits: [{ orgUnitId: "org", orgUnitName: "Org", sources: ["PERSON_MEMBERSHIP"], assignmentFunctionKeys: [] }],
  assignments: [],
});
const family = () => ({ personIds: ["person", "child"], rosterPairs: [["child", "child-current"]] as const });
const keys = [PERMISSIONS.TRAININGS_VIEW];
const now = new Date("2026-12-28T12:00:00Z");
const args = { tenantId: "alpha", userId: "user", permissionKeys: keys, fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" }, now };
const payload = (): PersonalDashboardReadModelPayloadV1 => ({
  v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
  scopeHints: { hasLinkedPerson: true, hasActiveTenantMembership: true, participationNavCapable: true, requirementRecipientCapable: false,
    currentScopeFingerprint: personalScopeFingerprint(context(), keys, family()) },
  programme: { supported: true, items: [{ id: "training-session:one", sourceType: "TRAINING", programmeScopeTeamId: "own", startsAt: now,
    title: "Scoped synthetic training", deepLink: "/training/one", typeLabel: "Training", ariaLabel: "Training",
    activityPresentation: buildTrainingActivityPresentation({ resourceKey: "training-session:one", title: "Synthetic training", typeLabel: "Training", startAt: now }) }] },
  personalWork: { attentionItems: [], attentionTotalCount: 0, viewAllHref: null, operationalSourcesDegraded: false, taskCount: 0, taskPreview: [] },
});
const row = (body = payload()) => ({ tenantId: "alpha", userId: "user", updatedAt: new Date(), payloadJson: encodePersonalDashboardReadModelPayload(body) });

beforeEach(() => {
  vi.clearAllMocks();
  mock.find.mockResolvedValue(row());
  mock.training.mockReset().mockResolvedValue([{ id: "one", teamSeasonId: "own-current", trainingSeriesId: "series-one",
    teamSeason: { teamId: "own", team: { orgUnitId: null } }, trainingSeries: { teamSeasonId: "own-current" } }]);
  mock.scope.mockResolvedValue(context());
  mock.fresh.mockReset().mockResolvedValue(context());
  mock.family.mockReset().mockResolvedValue(family());
  mock.actor.mockResolvedValue({ userId: "user", permissionKeys: keys, roleKeys: [], orgUnitIds: [], targetGroupIds: [] });
});

describe("CR075 — persisted dashboard current-scope guard", () => {
  it("serves an unchanged current scope and permission snapshot without rebuilding", async () => {
    const result = await readPersonalDashboardProjection(args);
    expect(result.status).toBe("hit");
    if (result.status === "hit") expect(result.data.programmeItems.map(item => item.title)).toEqual(["Scoped synthetic training"]);
    expect(mock.rebuild).not.toHaveBeenCalled();
    expect(mock.training).toHaveBeenCalledTimes(1);
    expect(mock.actor).not.toHaveBeenCalled(); // no meeting cards
  });
  it.each(["trainer", "org", "inactive-account", "new-person"])("withholds a warm row after hydration changes %s", async change => {
    const final = context();
    if (change === "trainer") final.teams.shift();
    if (change === "org") final.orgUnits = [];
    if (change === "inactive-account") final.hasActiveTenantMembership = false;
    if (change === "new-person") final.personId = "different";
    mock.fresh.mockResolvedValue(final);
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_changed" });
    expect(mock.training).toHaveBeenCalledTimes(1);
    expect(mock.scope).toHaveBeenCalledTimes(1);
    expect(mock.fresh).toHaveBeenCalledTimes(1);
  });
  it("fails closed on a fresh relationship lookup outage after successful hydration", async () => {
    mock.fresh.mockRejectedValueOnce(new Error("Synthetic relationship lookup unavailable"));
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_unverified" });
    expect(mock.training).toHaveBeenCalledTimes(1);
  });
  it("fails closed when the current resource lookup is unavailable", async () => {
    mock.training.mockRejectedValueOnce(new Error("Synthetic resource unavailable"));
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_unverified" });
  });
  it.each(["tenant", "user"] as const)("denies a substituted resolved %s before hydration", async scope => {
    mock.scope.mockResolvedValue({ ...context(), ...(scope === "tenant" ? { tenantId: "other" } : { userId: "other" }) });
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_changed" });
    expect(mock.family).not.toHaveBeenCalled();
    expect(mock.training).not.toHaveBeenCalled();
    expect(mock.actor).not.toHaveBeenCalled();
  });
  it("never queries training for an empty stored programme", async () => {
    const p = payload(); p.programme.items = [];
    mock.find.mockResolvedValue(row(p));
    expect((await readPersonalDashboardProjection(args)).status).toBe("hit");
    expect(mock.training).not.toHaveBeenCalled();
  });
  it.each(["lost-team", "changed-season", "lost-org", "relinked-person", "revoked-membership", "changed-role"])("denies even fresh stored data after %s", async change => {
    const current = context();
    if (change === "lost-team") current.teams.pop();
    if (change === "changed-season") current.teams[0].teamSeasonIds = ["own-next"];
    if (change === "lost-org") current.orgUnits = [];
    if (change === "relinked-person") current.personId = "different";
    if (change === "revoked-membership") current.hasActiveTenantMembership = false;
    if (change === "changed-role") current.teams[0].kinds = ["PLAYER"];
    mock.scope.mockResolvedValue(current);
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_changed" });
    expect(mock.actor).not.toHaveBeenCalled();
  });
  it("denies old snapshots without a scope token, even if freshly written", async () => {
    const p = payload(); delete p.scopeHints.currentScopeFingerprint;
    mock.find.mockResolvedValue(row(p));
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_unverified" });
    expect(mock.rebuild).not.toHaveBeenCalled();
  });
  it("denies current scope check failure without returning the stale payload", async () => {
    mock.scope.mockRejectedValue(new Error("Synthetic unavailable"));
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_unverified" });
  });
  it("denies a substituted user or tenant row and a changed permission set", async () => {
    mock.find.mockResolvedValueOnce({ ...row(), userId: "other" });
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "tenant_mismatch" });
    mock.find.mockResolvedValueOnce({ ...row(), tenantId: "other" });
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "tenant_mismatch" });
    expect(await readPersonalDashboardProjection({ ...args, permissionKeys: [] })).toEqual({ status: "miss", reason: "scope_changed" });
  });
  it("rejects a presentation refresh that returns a differently scoped row", async () => {
    const stalePresentation = payload(); delete stalePresentation.programme.items[0].activityPresentation;
    const refreshed = payload(); refreshed.scopeHints.currentScopeFingerprint = personalScopeFingerprint({ ...context(), personId: "different" }, keys, family());
    mock.find.mockResolvedValueOnce(row(stalePresentation)).mockResolvedValueOnce(row(refreshed));
    mock.rebuild.mockResolvedValue({ id: "synthetic", rebuilt: true });
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_changed" });
    expect(mock.rebuild).toHaveBeenCalledTimes(1);
  });
  it.each([
    { personIds: ["person"], rosterPairs: [] },
    { personIds: ["person", "child"], rosterPairs: [] },
    { personIds: ["person", "child"], rosterPairs: [["child", "new-season"]] },
    null,
  ])("rejects stale family or roster scope: %j", async current => {
    mock.family.mockResolvedValue(current);
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_changed" });
    expect(mock.actor).not.toHaveBeenCalled();
  });
  it("rejects a v5 projection even when its former fingerprint is present", async () => {
    mock.find.mockResolvedValue({ ...row(), payloadJson: { ...row().payloadJson, v: 5 } });
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_unverified" });
    expect(mock.family).not.toHaveBeenCalled();
  });
  it("does not fall back after a failed presentation rebuild and lost guardian scope", async () => {
    const p = payload(); delete p.programme.items[0].activityPresentation;
    mock.find.mockResolvedValue(row(p));
    mock.rebuild.mockRejectedValueOnce(new Error("Synthetic failed rebuild"));
    mock.family.mockResolvedValueOnce(family()).mockResolvedValueOnce({ personIds: ["person"], rosterPairs: [] });
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_changed" });
  });
  it("withholds a warm row if the final live scope read fails", async () => {
    mock.family.mockResolvedValueOnce(family()).mockRejectedValueOnce(new Error("Synthetic scope unavailable"));
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_unverified" });
  });
  it("fingerprints reorder and dedup stably, but binds tenant, user and permissions", () => {
    const a = context(), b = context(); b.teams.reverse(); b.teams[0].teamSeasonIds.push(b.teams[0].teamSeasonIds[0]);
    expect(personalScopeFingerprint(a, keys, family())).toBe(personalScopeFingerprint(b, [...keys, ...keys], { personIds: ["child", "person", "child"], rosterPairs: [["child", "child-current"], ["child", "child-current"]] }));
    expect(personalScopeFingerprint({ ...a, tenantId: "other" }, keys, family())).not.toBe(personalScopeFingerprint(a, keys, family()));
    expect(personalScopeFingerprint({ ...a, userId: "other" }, keys, family())).not.toBe(personalScopeFingerprint(a, keys, family()));
    expect(personalScopeFingerprint(a, [], family())).not.toBe(personalScopeFingerprint(a, keys, family()));
  });
});
