import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireApiPermission: vi.fn(),
  tx: { $queryRaw: vi.fn() },
  updateTeamSeasonPublication: vi.fn(),
  writeAuditRecord: vi.fn(),
}));

vi.mock("@/lib/permissions/require-api-permission", () => ({
  requireApiPermission: mocks.requireApiPermission,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { $transaction: (apply: (tx: typeof mocks.tx) => unknown) => apply(mocks.tx) },
}));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  readFreshRecordSources: async () => ({ tenant: ["teams.manage"], denied: new Set() }),
}));
vi.mock("@/lib/teams/team-season-service", () => ({
  updateTeamSeasonPublication: mocks.updateTeamSeasonPublication,
}));
vi.mock("@/lib/audit/audit-record", () => ({
  writeAuditRecord: mocks.writeAuditRecord,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { PATCH } from "../route";

const context = {
  params: Promise.resolve({ teamId: "team-a", teamSeasonId: "season-a" }),
};

function request(body: unknown) {
  return new NextRequest(
    "http://localhost/api/teams/team-a/team-seasons/season-a/publication",
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireApiPermission.mockResolvedValue({
    ok: true,
    status: 200,
    error: null,
    session: {
      user: { id: "user-a", activeTenantId: "tenant-a", activeMembershipId: "membership-a" },
    },
  });
  mocks.tx.$queryRaw.mockResolvedValue([{ key: "club-a" }]);
  mocks.updateTeamSeasonPublication.mockResolvedValue({
    ok: true,
    before: {
      showNextMatch: true,
      showNextTournament: false,
      squadWebsiteVisible: true,
      trainerTeamWebsiteVisible: true,
      trainingWebsiteVisible: true,
    },
    publication: {
      showNextMatch: false,
      showNextTournament: false,
      squadWebsiteVisible: true,
      trainerTeamWebsiteVisible: true,
      trainingWebsiteVisible: true,
    },
  });
});

describe("PATCH TeamSeason publication", () => {
  it("passes the exact reviewed state and reports a stale revision as conflict", async () => {
    const expected = { websiteVisible:true, infoboardVisible:false, showNextMatch:true, showNextTournament:false, standingsEnabled:true, tournamentOnly:false, squadWebsiteVisible:false, trainerTeamWebsiteVisible:false, trainingWebsiteVisible:false };
    mocks.updateTeamSeasonPublication.mockResolvedValueOnce({ok:false, code:"PUBLICATION_CHANGED", message:"Neu laden"});
    expect((await PATCH(request({ standingsEnabled:false, expected }), context)).status).toBe(409);
    expect(mocks.updateTeamSeasonPublication).toHaveBeenCalledWith(mocks.tx, {tenantId:"tenant-a",teamId:"team-a",teamSeasonId:"season-a",standingsEnabled:false,expected});
    expect(mocks.writeAuditRecord).not.toHaveBeenCalled();
    expect((await PATCH(request({ standingsEnabled:false, expected:{standingsEnabled:true} }),context)).status).toBe(400);
  });
  it("updates one seasonal channel without accepting a different tenant or an implicit second channel", async () => {
    expect((await PATCH(request({ tenantId: "another-tenant", websiteVisible: false }), context)).status).toBe(400);
    expect(mocks.updateTeamSeasonPublication).not.toHaveBeenCalled();
    expect((await PATCH(request({ infoboardVisible: false }), context)).status).toBe(200);
    expect(mocks.updateTeamSeasonPublication).toHaveBeenCalledExactlyOnceWith(mocks.tx, {
      tenantId: "tenant-a", teamId: "team-a", teamSeasonId: "season-a", infoboardVisible: false,
    });
  });

  it("denies visibility changes while impersonating", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce({
      ok: true,
      session: { user: { id: "operator", activeTenantId: "tenant-a", isImpersonating: true } },
    });
    expect((await PATCH(request({ websiteVisible: true }), context)).status).toBe(403);
    expect(mocks.updateTeamSeasonPublication).not.toHaveBeenCalled();
  });

  it("passes an explicit standings opt-out to the tenant-scoped update", async () => {
    const response = await PATCH(request({ standingsEnabled: false }), context);

    expect(response.status).toBe(200);
    expect(mocks.updateTeamSeasonPublication).toHaveBeenCalledExactlyOnceWith(mocks.tx, {
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      standingsEnabled: false,
    });
  });

  it("accepts the explicit tournament mode without changing the next tournament publication preference", async () => {
    const response = await PATCH(request({ tournamentOnly: true }), context);

    expect(response.status).toBe(200);
    expect(mocks.updateTeamSeasonPublication).toHaveBeenCalledExactlyOnceWith(mocks.tx, {
      tenantId: "tenant-a", teamId: "team-a", teamSeasonId: "season-a", tournamentOnly: true,
    });
  });

  it("rejects a forged standings value", async () => {
    const response = await PATCH(request({ standingsEnabled: "false" }), context);

    expect(response.status).toBe(400);
    expect(mocks.updateTeamSeasonPublication).not.toHaveBeenCalled();
  });

  it("denies a standings write while impersonating", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce({
      ok: true,
      session: { user: { id: "operator", activeTenantId: "tenant-a", isImpersonating: true } },
    });

    const response = await PATCH(request({ standingsEnabled: true }), context);

    expect(response.status).toBe(403);
    expect(mocks.updateTeamSeasonPublication).not.toHaveBeenCalled();
  });

  it("requires tenant context before resolving publication settings", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce({
      ok: true,
      session: { user: { id: "operator" } },
    });

    const response = await PATCH(request({ standingsEnabled: false }), context);

    expect(response.status).toBe(403);
    expect(mocks.tx.$queryRaw).not.toHaveBeenCalled();
    expect(mocks.updateTeamSeasonPublication).not.toHaveBeenCalled();
  });
  it("allows teams.manage and derives the tenant server-side", async () => {
    const response = await PATCH(request({ showNextMatch: false }), context);

    expect(response.status).toBe(200);
    expect(mocks.requireApiPermission).toHaveBeenCalledWith("teams.manage");
    expect(mocks.updateTeamSeasonPublication).toHaveBeenCalledWith(mocks.tx, {
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      showNextMatch: false,
    });
  });

  it("rejects unauthenticated callers", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce({
      ok: false,
      status: 401,
      error: "Unauthorized",
      session: null,
    });

    const response = await PATCH(request({ showNextMatch: false }), context);

    expect(response.status).toBe(401);
    expect(mocks.updateTeamSeasonPublication).not.toHaveBeenCalled();
  });

  it("rejects callers without teams.manage", async () => {
    mocks.requireApiPermission.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: "Forbidden",
      session: null,
    });

    const response = await PATCH(request({ showNextTournament: true }), context);

    expect(response.status).toBe(403);
    expect(mocks.updateTeamSeasonPublication).not.toHaveBeenCalled();
  });

  it("supports changing only showNextTournament", async () => {
    await PATCH(request({ showNextTournament: true }), context);

    expect(mocks.updateTeamSeasonPublication).toHaveBeenCalledWith(mocks.tx, {
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      showNextTournament: true,
    });
  });

  it("supports changing squadWebsiteVisible and trainerTeamWebsiteVisible", async () => {
    await PATCH(
      request({
        squadWebsiteVisible: false,
        trainerTeamWebsiteVisible: false,
      }),
      context,
    );

    expect(mocks.updateTeamSeasonPublication).toHaveBeenCalledWith(mocks.tx, {
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      squadWebsiteVisible: false,
      trainerTeamWebsiteVisible: false,
    });
  });

  it("supports changing trainingWebsiteVisible", async () => {
    await PATCH(request({ trainingWebsiteVisible: false }), context);

    expect(mocks.updateTeamSeasonPublication).toHaveBeenCalledWith(mocks.tx, {
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      trainingWebsiteVisible: false,
    });
  });

  it("preserves explicit false when tournament-only OFF/ON is saved together", async () => {
    mocks.updateTeamSeasonPublication.mockResolvedValueOnce({
      ok: true,
      before: {
        showNextMatch: true,
        showNextTournament: false,
        squadWebsiteVisible: true,
        trainerTeamWebsiteVisible: true,
      },
      publication: {
        showNextMatch: false,
        showNextTournament: true,
        squadWebsiteVisible: true,
        trainerTeamWebsiteVisible: true,
      },
    });

    const response = await PATCH(
      request({ showNextMatch: false, showNextTournament: true }),
      context,
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.updateTeamSeasonPublication).toHaveBeenCalledWith(mocks.tx, {
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      showNextMatch: false,
      showNextTournament: true,
    });
    expect(body.publication).toEqual({
      showNextMatch: false,
      showNextTournament: true,
      squadWebsiteVisible: true,
      trainerTeamWebsiteVisible: true,
    });
  });

  it("rejects invalid or empty publication payloads", async () => {
    const wrongType = await PATCH(request({ showNextMatch: "yes" }), context);
    const empty = await PATCH(request({}), context);

    expect(wrongType.status).toBe(400);
    expect(empty.status).toBe(400);
    expect(mocks.updateTeamSeasonPublication).not.toHaveBeenCalled();
  });

  it("maps cross-tenant and mismatched ownership failures", async () => {
    mocks.updateTeamSeasonPublication.mockResolvedValueOnce({
      ok: false,
      code: "TEAM_SEASON_TENANT_MISMATCH",
      message: "Wrong tenant",
    });
    const crossTenant = await PATCH(
      request({ showNextTournament: true }),
      context,
    );

    mocks.updateTeamSeasonPublication.mockResolvedValueOnce({
      ok: false,
      code: "TEAM_SEASON_NOT_FOUND",
      message: "Not found",
    });
    const mismatchedTeam = await PATCH(
      request({ showNextTournament: true }),
      context,
    );

    expect(crossTenant.status).toBe(403);
    expect(mismatchedTeam.status).toBe(404);
  });
});
