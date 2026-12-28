import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { rebuildPersonalDashboardReadModel } from "../read-model/rebuild";
import { personalScopeFingerprint } from "../read-model/personal-scope-fingerprint";
import { PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION } from "../read-model/constants";
import type { PersonalContext } from "@/lib/dashboard/personal-context/types";

const mocks = vi.hoisted(() => ({
  scope: vi.fn(), context: vi.fn(), fresh: vi.fn(), work: vi.fn(), programme: vi.fn(),
  person: vi.fn(), upsert: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  person: { findFirst: mocks.person }, personalDashboardReadModel: { upsert: mocks.upsert },
} }));
vi.mock("@/lib/dashboard/personal-context", () => ({ resolvePersonalContext: mocks.context, resolvePersonalContextFresh: mocks.fresh }));
vi.mock("../read-model/personal-participation-scope", () => ({ loadLivePersonalParticipationScope: mocks.scope }));
vi.mock("@/lib/personal-agenda/load-personal-programme", () => ({ loadPersonalProgramme: mocks.programme }));
vi.mock("@/lib/dashboard/personal-attention", () => ({ loadDashboardPersonalWork: mocks.work }));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: vi.fn().mockResolvedValue({ platform: [], tenant: ["trainings.view"] }),
}));
vi.mock("@/lib/personal-actions/access", () => ({
  resolvePersonalParticipationNavCapability: vi.fn().mockResolvedValue(true),
  resolvePersonalRequirementNavCapability: vi.fn().mockResolvedValue(false),
}));

const context: PersonalContext = { tenantId: "alpha", userId: "user", personId: "person", hasLinkedPerson: true,
  hasActiveTenantMembership: true, teams: [], orgUnits: [], assignments: [] };
const family = { personIds: ["person", "child"], rosterPairs: [["child", "team-season"]] as const };
const input = { tenantId: "alpha", userId: "user", now: new Date("2026-12-28T12:00:00Z") };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.scope.mockReset();
  mocks.context.mockResolvedValue(context);
  mocks.fresh.mockReset().mockResolvedValue(context);
  mocks.scope.mockResolvedValue(family);
  mocks.work.mockResolvedValue({ attention: { items: [], totalCount: 0, viewAllHref: null }, tasks: { count: 0, preview: [] } });
  mocks.programme.mockResolvedValue({ supported: true, items: [] });
  mocks.person.mockResolvedValue({ id: "person" });
  mocks.upsert.mockResolvedValue({ id: "synthetic" });
});

describe("CR075 — persisted dashboard rebuild family guard", () => {
  it("writes a v6 fingerprint only after matching fresh checks and bypasses cached family lookup", async () => {
    expect(await rebuildPersonalDashboardReadModel(input)).toEqual({ id: "synthetic", rebuilt: true });
    expect(mocks.scope).toHaveBeenCalledTimes(2);
    expect(mocks.context).toHaveBeenCalledTimes(1);
    expect(mocks.fresh).toHaveBeenCalledTimes(1);
    expect(mocks.person).not.toHaveBeenCalled(); // reuse the final verified linked person
    expect(mocks.work).toHaveBeenCalledWith(expect.objectContaining({ freshParticipationScope: true }));
    expect(mocks.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ personId: "person", projectionVersion: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
        payloadJson: expect.objectContaining({ scopeHints: expect.objectContaining({
          currentScopeFingerprint: personalScopeFingerprint(context, [PERMISSIONS.TRAININGS_VIEW], family),
        }) }),
      }),
    }));
  });
  it("does not load protected content when the initial scope is invalid", async () => {
    mocks.scope.mockResolvedValueOnce(null);
    await expect(rebuildPersonalDashboardReadModel(input)).rejects.toThrow("scope changed before rebuild");
    expect(mocks.programme).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it("does not write content when the family was revoked during aggregation", async () => {
    mocks.scope.mockResolvedValueOnce(family).mockResolvedValueOnce({ personIds: ["person"], rosterPairs: [] });
    await expect(rebuildPersonalDashboardReadModel(input)).rejects.toThrow("scope changed during rebuild");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it.each([
    { ...context, teams: [{ teamId: "new", teamName: "New", kinds: ["TRAINER"] as const, teamSeasonIds: ["new-season"], assignmentFunctionKeys: [] }] },
    { ...context, orgUnits: [{ orgUnitId: "new", orgUnitName: "New", sources: ["USER_MEMBERSHIP"] as const, assignmentFunctionKeys: [] }] },
    { ...context, hasActiveTenantMembership: false },
    { ...context, personId: "relinked" },
  ])("does not persist scope changed during aggregation: %j", async final => {
    mocks.fresh.mockResolvedValue(final);
    await expect(rebuildPersonalDashboardReadModel(input)).rejects.toThrow("scope changed during rebuild");
    expect(mocks.programme).toHaveBeenCalledTimes(1);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it("does not persist on final relationship lookup outage", async () => {
    mocks.fresh.mockRejectedValueOnce(new Error("Synthetic relationship lookup unavailable"));
    await expect(rebuildPersonalDashboardReadModel(input)).rejects.toThrow("Synthetic relationship lookup unavailable");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it("does not write content when the final scope cannot be verified", async () => {
    mocks.scope.mockResolvedValueOnce(family).mockRejectedValueOnce(new Error("Synthetic DB unavailable"));
    await expect(rebuildPersonalDashboardReadModel(input)).rejects.toThrow("Synthetic DB unavailable");
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
