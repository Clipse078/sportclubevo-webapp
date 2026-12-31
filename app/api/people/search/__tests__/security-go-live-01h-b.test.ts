import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireContext: vi.fn(),
  teamSeasonFindFirst: vi.fn(),
  personFindMany: vi.fn(),
}));

vi.mock("@/lib/permissions/require-api-tenant-context", () => ({
  requireApiTenantPermissionContext: mocks.requireContext,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    teamSeason: { findFirst: mocks.teamSeasonFindFirst },
    person: { findMany: mocks.personFindMany },
  },
}));
import { GET } from "@/app/api/people/search/route";

const tenantAPerson = {
  id: "person-a",
  firstName: "Alice",
  lastName: "TenantA",
  displayName: "Alice A",
  email: "alice@a.test",
  phone: "+41000000000",
  dateOfBirth: new Date("2012-03-04T00:00:00.000Z"),
  isActive: true,
  isPlayer: true,
  isTrainer: false,
};

function request(params = "q=Alice") {
  return new NextRequest(`http://localhost/api/people/search?${params}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireContext.mockResolvedValue({
    ok: true,
    context: { tenantId: "tenant-a", actorUserId: "actor-a" },
  });
  mocks.personFindMany.mockImplementation(async (args: { where: { tenantId?: string } }) =>
    args.where.tenantId === "tenant-a" ? [tenantAPerson] : [],
  );
});

describe("SECURITY-GO-LIVE-01H-B GET /api/people/search", () => {
  it("1/2. returns Tenant A data and applies tenant ownership in the Person query", async () => {
    const response = await GET(request());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([
      { ...tenantAPerson, dateOfBirth: "2012-03-04T00:00:00.000Z" },
    ]);
    expect(mocks.personFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: "tenant-a", isActive: true }),
      }),
    );
  });

  it("3. rejects a Tenant B teamSeasonId before any Person query", async () => {
    mocks.teamSeasonFindFirst.mockResolvedValue(null);

    const response = await GET(request("q=Alice&mode=player&teamSeasonId=team-season-b"));

    expect(response.status).toBe(404);
    expect(mocks.teamSeasonFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "team-season-b", status: "ACTIVE", team: { tenantId: "tenant-a", isActive: true } },
      }),
    );
    expect(mocks.personFindMany).not.toHaveBeenCalled();
  });

  it("4. preserves player search fields, birth-year filtering, and roster exclusion", async () => {
    mocks.teamSeasonFindFirst.mockResolvedValue({
      season: { startDate: new Date("2025-07-01T00:00:00.000Z") },
      team: { ageGroup: "D9" },
    });
    mocks.personFindMany.mockResolvedValue([tenantAPerson]);

    const response = await GET(request("q=Alice&mode=player&teamSeasonId=team-season-a"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.personFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        tenantId: "tenant-a",
        isActive: true,
        AND: expect.objectContaining({ OR: expect.arrayContaining([
          { dateOfBirth: { gte: new Date("2012-01-01"), lt: new Date("2013-01-01") } },
        ]) }),
        playerSquadMembers: { none: { teamSeasonId: "team-season-a", status: "ACTIVE" } },
      }),
    }));
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({
      id: "person-a",
      email: "alice@a.test",
      phone: "+41000000000",
      dateOfBirth: "2012-03-04T00:00:00.000Z",
    });
  });

  it("scopes trainer team-season lookup to Tenant A as well", async () => {
    mocks.teamSeasonFindFirst.mockResolvedValue({ team: {}, season: {} });

    await GET(request("q=Alice&mode=trainer&teamSeasonId=team-season-a"));

    expect(mocks.teamSeasonFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "team-season-a", status: "ACTIVE", team: { tenantId: "tenant-a", isActive: true } },
      }),
    );
  });

  it("keeps internal query details out of the error response", async () => {
    mocks.personFindMany.mockRejectedValueOnce(new Error("private fixture detail"));
    const response = await GET(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Personensuche konnte nicht geladen werden." });
  });

  it("5. fails closed without valid tenant permission context", async () => {
    mocks.requireContext.mockResolvedValue({ ok: false, status: 403, error: "Forbidden" });

    const response = await GET(request());

    expect(response.status).toBe(403);
    expect(mocks.personFindMany).not.toHaveBeenCalled();
  });
});

it("matches every separate name token without widening tenant or active-person scope", async () => {
  const response = await GET(request("q=Alice%20TenantA"));
  expect(response.status).toBe(200);
  expect(mocks.personFindMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({tenantId:"tenant-a",isActive:true,OR:expect.arrayContaining([{
      AND: ["Alice","TenantA"].map(part=>({OR:[
        {firstName:{contains:part,mode:"insensitive"}},
        {lastName:{contains:part,mode:"insensitive"}},
        {displayName:{contains:part,mode:"insensitive"}},
      ]})),
    }])}),
    take:20,
  }));
});
it("bounds oversized name queries before querying the database", async () => {
  expect((await GET(request("q="+"a".repeat(161)))).status).toBe(400);
  expect(mocks.personFindMany).not.toHaveBeenCalled();
});
