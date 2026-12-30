import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  requireApiPermission: vi.fn(),
  getCandidates: vi.fn(),
  rollover: vi.fn(),
  revalidatePath: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("@/lib/permissions/require-api-permission", () => ({
  requireApiPermission: mocks.requireApiPermission,
}));
vi.mock("@/lib/teams/team-registration-service", () => ({
  getBulkRolloverCandidateTeams: mocks.getCandidates,
  bulkRegisterExistingTeamsForSeason: mocks.rollover,
}));
vi.mock("@/lib/audit/log-action", () => ({ logAction: mocks.audit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { GET, POST } from "../route";

const context = { params: Promise.resolve({ seasonId: "season-target" }) };
const url = "http://localhost/api/seasons/season-target/team-rollover";
const session = (activeTenantId: string | null, isImpersonating = false) => ({
  ok: true,
  session: { user: { id: "synthetic-manager", activeTenantId, isImpersonating } },
});
const post = (body: Record<string, unknown>) => new NextRequest(url, {
  method: "POST",
  body: JSON.stringify(body),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireApiPermission.mockResolvedValue(session("tenant-active"));
  mocks.getCandidates.mockResolvedValue([]);
  mocks.rollover.mockResolvedValue({
    outcomes: [], createdCount: 1, alreadyPresentCount: 0, rejectedCount: 0, sportOfferCarriedCount: 0,
  });
});

it.each([401, 403])("keeps permission denials (%i) ahead of any read or write", async (status) => {
  mocks.requireApiPermission.mockResolvedValue({ ok: false, status, error: "Denied" });
  expect((await GET(new NextRequest(url), context)).status).toBe(status);
  expect((await POST(post({ teamIds: ["team-a"] }), context)).status).toBe(status);
  expect(mocks.requireApiPermission).toHaveBeenCalledWith(PERMISSIONS.TEAMS_MANAGE);
  expect(mocks.getCandidates).not.toHaveBeenCalled();
  expect(mocks.rollover).not.toHaveBeenCalled();
  expect(mocks.audit).not.toHaveBeenCalled();
});

it("requires an active tenant for both reads and writes", async () => {
  mocks.requireApiPermission.mockResolvedValue(session(null));
  expect((await GET(new NextRequest(url), context)).status).toBe(403);
  expect((await POST(post({ teamIds: ["team-a"] }), context)).status).toBe(403);
  expect(mocks.getCandidates).not.toHaveBeenCalled();
  expect(mocks.rollover).not.toHaveBeenCalled();
});

it("reads and writes in the active tenant and ignores requested publication flags", async () => {
  expect((await GET(new NextRequest(url), context)).status).toBe(200);
  expect(mocks.getCandidates).toHaveBeenCalledExactlyOnceWith("tenant-active", "season-target");
  const result = await POST(post({
    teamIds: ["team-a"],
    tenantId: "different-tenant",
    websiteVisible: true,
    infoboardVisible: true,
  }), context);
  expect(result.status).toBe(200);
  expect(mocks.rollover).toHaveBeenCalledExactlyOnceWith({
    teamIds: ["team-a"], tenantId: "tenant-active", seasonId: "season-target",
  });
  expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    afterJson: expect.objectContaining({ tenantId: "tenant-active", createdCount: 1 }),
  }));
});

it("reports an unexpected failure without returning provider or database details", async () => {
  mocks.rollover.mockRejectedValue(new Error("synthetic private error detail"));
  const response = await POST(post({ teamIds: ["team-a"] }), context);
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: "Teams konnten nicht übernommen werden." });
  expect(mocks.audit).not.toHaveBeenCalled();
});

it("reports an absent target season without offering unrelated candidates", async () => {
  mocks.getCandidates.mockRejectedValue(new Error("SEASON_NOT_FOUND"));
  const response = await GET(new NextRequest(url), context);
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Saison nicht gefunden." });
  expect(mocks.rollover).not.toHaveBeenCalled();
});

it("accepts a boolean sport offer choice from the active manager and records the result", async () => {
  mocks.rollover.mockResolvedValue({
    outcomes: [], createdCount: 1, alreadyPresentCount: 0, rejectedCount: 0, sportOfferCarriedCount: 1,
  });
  const result = await POST(post({ teamIds: ["team-a"], carrySportOffer: true }), context);
  expect(result.status).toBe(200);
  expect(mocks.rollover).toHaveBeenCalledExactlyOnceWith({
    teamIds: ["team-a"], tenantId: "tenant-active", seasonId: "season-target", carrySportOffer: true,
  });
  expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    afterJson: expect.objectContaining({ carrySportOffer: true, sportOfferCarriedCount: 1 }),
  }));
});

it("rejects malformed sport settings and denies sport changes in an impersonated session", async () => {
  expect((await POST(post({ teamIds: ["team-a"], carrySportOffer: "true" }), context)).status).toBe(400);
  mocks.requireApiPermission.mockResolvedValue(session("tenant-active", true));
  expect((await POST(post({ teamIds: ["team-a"], carrySportOffer: true }), context)).status).toBe(403);
  expect(mocks.rollover).not.toHaveBeenCalled();
  expect(mocks.audit).not.toHaveBeenCalled();
});

it("accepts only one exact reviewed source revision per selected team", async()=>{
  const revision="a".repeat(64);
  for(const sourceRevisions of [{},{"team-a":"bad"},{"team-a":revision,"other":revision}]) {
    expect((await POST(post({teamIds:["team-a"],sourceRevisions}),context)).status).toBe(400);
  }
  expect(mocks.rollover).not.toHaveBeenCalled();
  expect((await POST(post({teamIds:["team-a"],sourceRevisions:{"team-a":revision}}),context)).status).toBe(200);
  expect(mocks.rollover).toHaveBeenCalledWith({tenantId:"tenant-active",seasonId:"season-target",teamIds:["team-a"],sourceRevisions:{"team-a":revision}});
});
