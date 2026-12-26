import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  userFindUnique: vi.fn(),
  membershipFindFirst: vi.fn(),
  hasPermission: vi.fn(),
  getActiveTenant: vi.fn(),
  resolvePerson: vi.fn(),
  record: vi.fn(),
}));

vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    user: { findUnique: mocks.userFindUnique },
    tenantMembership: { findFirst: mocks.membershipFindFirst },
  },
}));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  createEffectivePermissionResolver: () => ({ hasPermission: mocks.hasPermission }),
}));
vi.mock("@/lib/tenants/active-tenant", () => ({ getActiveTenant: mocks.getActiveTenant }));
vi.mock("@/lib/sce/activity-governance/persistence/resolve-person-id", () => ({
  resolvePersonIdForUser: mocks.resolvePerson,
}));
vi.mock("@/lib/training/composer/training-approval-service", () => ({
  recordTrainingApprovalDecision: mocks.record,
}));
vi.mock("@/lib/tournaments/composer/tournament-approval-service", () => ({
  recordTournamentApprovalDecision: mocks.record,
}));
vi.mock("@/lib/matchcenter/composer/match-approval-service", () => ({
  recordMatchApprovalDecision: mocks.record,
}));
vi.mock("@/lib/club-events/composer/club-event-approval-service", () => ({
  recordClubEventApprovalDecision: mocks.record,
}));

import { POST as training } from "@/app/api/training/governance/decisions/route";
import { POST as tournament } from "@/app/api/tournament/governance/decisions/route";
import { POST as match } from "@/app/api/match/governance/decisions/route";
import { POST as event } from "@/app/api/club-events/governance/decisions/route";

const tenantId = "synthetic-tenant";
const userId = "synthetic-actor";
const actorSession = {
  user: { id: userId, effectiveUserId: userId, actorUserId: userId,
    activeTenantId: tenantId, isImpersonating: false, permissionKeys: [] as string[] },
};
const body = { revisionId: "synthetic-revision", decision: "APPROVE" };
function request(payload: unknown = body) {
  return new Request("http://localhost/api/test", { method: "POST", body: JSON.stringify(payload) });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue(actorSession);
  mocks.userFindUnique.mockResolvedValue({ isActive: true });
  mocks.membershipFindFirst.mockResolvedValue({ id: "synthetic-membership" });
  mocks.hasPermission.mockResolvedValue(true);
  mocks.getActiveTenant.mockResolvedValue({ id: tenantId, timezone: "Europe/Zurich" });
  mocks.resolvePerson.mockResolvedValue("synthetic-person");
  mocks.record.mockResolvedValue({ ok: true });
});

describe.each([
  ["training", training, PERMISSIONS.ACTIVITIES_TRAINING_APPROVE],
  ["tournament", tournament, PERMISSIONS.ACTIVITIES_TOURNAMENT_APPROVE],
  ["match", match, PERMISSIONS.ACTIVITIES_MATCH_APPROVE],
  ["club event", event, PERMISSIONS.ACTIVITIES_CLUB_EVENT_APPROVE],
] as const)("%s approval live access", (_label, handler, permission) => {
  it("denies a revoked grant despite a cached permission and never calls the approval service", async () => {
    mocks.auth.mockResolvedValue({ user: { ...actorSession.user, permissionKeys: [permission] } });
    mocks.hasPermission.mockResolvedValue(false);
    expect((await handler(request())).status).toBe(403);
    expect(mocks.resolvePerson).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("honours a live grant absent from the cached session and passes the verified actor", async () => {
    expect((await handler(request())).status).toBe(200);
    expect(mocks.hasPermission).toHaveBeenCalledWith({ userId, tenantId, permission });
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({
      tenantId, actorUserId: userId, approverPersonId: "synthetic-person",
      approverHeldApprovePermission: true,
    }));
  });

  it("rejects impersonation independently of live target rights", async () => {
    mocks.auth.mockResolvedValue({ user: { ...actorSession.user, isImpersonating: true,
      effectiveUserId: "other-user" } });
    expect((await handler(request())).status).toBe(403);
    expect(mocks.hasPermission).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("rejects revoked tenant membership", async () => {
    mocks.membershipFindFirst.mockResolvedValue(null);
    expect((await handler(request())).status).toBe(403);
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("rejects a changed tenant context before resolving people or approving", async () => {
    mocks.getActiveTenant.mockResolvedValue({ id: "another-tenant" });
    expect((await handler(request())).status).toBe(403);
    expect(mocks.resolvePerson).not.toHaveBeenCalled();
    expect(mocks.record).not.toHaveBeenCalled();
  });

  it.each([ { ...body, decision: "OTHER" }, { ...body, comment: 123 }, { ...body, revisionId: 42 } ])(
    "rejects malformed decisions before reaching the approval service",
    async (payload) => {
      expect((await handler(request(payload))).status).toBe(400);
      expect(mocks.record).not.toHaveBeenCalled();
    },
  );

  it("preserves denial by the case-specific validator service", async () => {
    mocks.record.mockResolvedValue({ ok: false, error: "not a validator" });
    expect([400,403]).toContain((await handler(request())).status);
  });
});
