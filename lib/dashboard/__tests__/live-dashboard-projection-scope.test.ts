import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PersonalContext } from "@/lib/dashboard/personal-context/types";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { personalScopeFingerprint } from "../read-model/personal-scope-fingerprint";
import { readPersonalDashboardProjection } from "../read-model/read";
import { encodePersonalDashboardReadModelPayload } from "../read-model/payload-codec";
import { PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION } from "../read-model/constants";
import type { PersonalDashboardReadModelPayloadV1 } from "../read-model/types";
import { buildTrainingActivityPresentation } from "@/lib/sporting-activity-presentation/builders";

const mock = vi.hoisted(() => ({ find: vi.fn(), scope: vi.fn(), rebuild: vi.fn(), schedule: vi.fn(), actor: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { personalDashboardReadModel: { findUnique: mock.find }, tenant: { findUnique: vi.fn().mockResolvedValue({ name: "Synthetic" }) } } }));
vi.mock("@/lib/dashboard/personal-context", () => ({ resolvePersonalContext: mock.scope }));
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
const keys = [PERMISSIONS.TRAININGS_VIEW];
const now = new Date("2026-12-28T12:00:00Z");
const args = { tenantId: "alpha", userId: "user", permissionKeys: keys, fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" }, now };
const payload = (): PersonalDashboardReadModelPayloadV1 => ({
  v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
  scopeHints: { hasLinkedPerson: true, hasActiveTenantMembership: true, participationNavCapable: true, requirementRecipientCapable: false,
    currentScopeFingerprint: personalScopeFingerprint(context(), keys) },
  programme: { supported: true, items: [{ id: "training-session:one", sourceType: "TRAINING", startsAt: now,
    title: "Scoped synthetic training", deepLink: "/training/one", typeLabel: "Training", ariaLabel: "Training",
    activityPresentation: buildTrainingActivityPresentation({ resourceKey: "training-session:one", title: "Synthetic training", typeLabel: "Training", startAt: now }) }] },
  personalWork: { attentionItems: [], attentionTotalCount: 0, viewAllHref: null, operationalSourcesDegraded: false, taskCount: 0, taskPreview: [] },
});
const row = (body = payload()) => ({ tenantId: "alpha", userId: "user", updatedAt: new Date(), payloadJson: encodePersonalDashboardReadModelPayload(body) });

beforeEach(() => {
  vi.clearAllMocks();
  mock.find.mockResolvedValue(row());
  mock.scope.mockResolvedValue(context());
  mock.actor.mockResolvedValue({ userId: "user", permissionKeys: keys, roleKeys: [], orgUnitIds: [], targetGroupIds: [] });
});

describe("CR075 — persisted dashboard current-scope guard", () => {
  it("serves an unchanged current scope and permission snapshot without rebuilding", async () => {
    const result = await readPersonalDashboardProjection(args);
    expect(result.status).toBe("hit");
    if (result.status === "hit") expect(result.data.programmeItems.map(item => item.title)).toEqual(["Scoped synthetic training"]);
    expect(mock.rebuild).not.toHaveBeenCalled();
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
    const refreshed = payload(); refreshed.scopeHints.currentScopeFingerprint = personalScopeFingerprint({ ...context(), personId: "different" }, keys);
    mock.find.mockResolvedValueOnce(row(stalePresentation)).mockResolvedValueOnce(row(refreshed));
    mock.rebuild.mockResolvedValue({ id: "synthetic", rebuilt: true });
    expect(await readPersonalDashboardProjection(args)).toEqual({ status: "miss", reason: "scope_changed" });
    expect(mock.rebuild).toHaveBeenCalledTimes(1);
  });
  it("fingerprints reorder and dedup stably, but binds tenant, user and permissions", () => {
    const a = context(), b = context(); b.teams.reverse(); b.teams[0].teamSeasonIds.push(b.teams[0].teamSeasonIds[0]);
    expect(personalScopeFingerprint(a, keys)).toBe(personalScopeFingerprint(b, [...keys, ...keys]));
    expect(personalScopeFingerprint({ ...a, tenantId: "other" }, keys)).not.toBe(personalScopeFingerprint(a, keys));
    expect(personalScopeFingerprint({ ...a, userId: "other" }, keys)).not.toBe(personalScopeFingerprint(a, keys));
    expect(personalScopeFingerprint(a, [])).not.toBe(personalScopeFingerprint(a, keys));
  });
});
