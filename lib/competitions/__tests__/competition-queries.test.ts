/**
 * Tests for lib/competitions/queries.ts
 *
 * Covers:
 *   A. listCompetitions — filtering, search, tenant isolation
 *   B. getCompetitionById — found / not found
 *   C. getEligibleCompetitions — season filtering, archived exclusion
 *   D. resolveCompetitionByProviderIds — exact match, not found
 */

import { describe, it, expect, beforeEach, vi } from "vitest";

const transaction = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    $transaction: transaction,
    competition: {
      count: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/db/prisma";
import {
  listCompetitions,
  getCompetitionDirectoryPage,
  getCompetitionById,
  getEligibleCompetitions,
  resolveCompetitionByProviderIds,
} from "../queries";

// ── Fixtures ───────────────────────────────────────────────────────────────────

const TENANT_A = "tenant-a";
const TENANT_B = "tenant-b";

const baseRow = {
  id: "comp-01",
  tenantId: TENANT_A,
  provider: "SFV",
  externalCompetitionId: 200,
  externalSeasonId: 2027,
  officialName: "3. Liga Frauen",
  shortName: null,
  groupName: null,
  competitionType: "LEAGUE",
  gender: "FEMALE",
  ageCategory: null,
  isArchived: false,
  lastSyncedAt: null,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-01"),
  _count: { teamSeasonCompetitions: 2 },
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ── A. listCompetitions ────────────────────────────────────────────────────────

describe("A. listCompetitions", () => {
  it("returns competitions for the tenant", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([baseRow] as never);

    const result = await listCompetitions(TENANT_A);
    expect(result).toHaveLength(1);
    expect(result[0].officialName).toBe("3. Liga Frauen");
  });

  it("scopes query to tenantId", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([] as never);

    await listCompetitions(TENANT_A);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findMany).mock.calls[0] as any)[0];
    expect(call.where.tenantId).toBe(TENANT_A);
  });

  it("excludes archived by default", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([] as never);

    await listCompetitions(TENANT_A);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findMany).mock.calls[0] as any)[0];
    expect(call.where.isArchived).toBe(false);
  });

  it("includes archived when includeArchived = true", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([] as never);

    await listCompetitions(TENANT_A, { includeArchived: true });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findMany).mock.calls[0] as any)[0];
    expect(call.where.isArchived).toBeUndefined();
  });

  it("filters by provider", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([] as never);

    await listCompetitions(TENANT_A, { provider: "SFV" });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findMany).mock.calls[0] as any)[0];
    expect(call.where.provider).toBe("SFV");
  });

  it("filters by externalSeasonId", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([] as never);

    await listCompetitions(TENANT_A, { externalSeasonId: 2027 });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findMany).mock.calls[0] as any)[0];
    expect(call.where.externalSeasonId).toBe(2027);
  });

  it("includes search filter when search is provided", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([] as never);

    await listCompetitions(TENANT_A, { search: "Frauen" });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findMany).mock.calls[0] as any)[0];
    expect(call.where.OR).toBeDefined();
    expect(call.where.OR[0].officialName.contains).toBe("Frauen");
  });

  it("maps assignedTeamCount from _count", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([baseRow] as never);

    const result = await listCompetitions(TENANT_A);
    expect(result[0].assignedTeamCount).toBe(2);
  });

  it("does not return data for a different tenant (isolation)", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([] as never);

    const result = await listCompetitions(TENANT_B);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findMany).mock.calls[0] as any)[0];
    expect(call.where.tenantId).toBe(TENANT_B);
    expect(result).toHaveLength(0);
  });
});

// ── B. getCompetitionById ──────────────────────────────────────────────────────

describe("B. getCompetitionById", () => {
  it("returns competition when found", async () => {
    vi.mocked(prisma.competition.findFirst).mockResolvedValue(baseRow as never);

    const result = await getCompetitionById(TENANT_A, "comp-01");
    expect(result).not.toBeNull();
    expect(result!.id).toBe("comp-01");
  });

  it("returns null when not found", async () => {
    vi.mocked(prisma.competition.findFirst).mockResolvedValue(null as never);

    const result = await getCompetitionById(TENANT_A, "missing");
    expect(result).toBeNull();
  });

  it("scopes by tenantId", async () => {
    vi.mocked(prisma.competition.findFirst).mockResolvedValue(null as never);

    await getCompetitionById(TENANT_A, "comp-01");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findFirst).mock.calls[0] as any)[0];
    expect(call.where.tenantId).toBe(TENANT_A);
    expect(call.where.id).toBe("comp-01");
  });
});

// ── C. getEligibleCompetitions ────────────────────────────────────────────────

describe("C. getEligibleCompetitions", () => {
  it("excludes archived competitions", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([baseRow] as never);

    await getEligibleCompetitions(TENANT_A);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findMany).mock.calls[0] as any)[0];
    expect(call.where.isArchived).toBe(false);
  });

  it("includes both season-specific and manual (null-season) competitions when seasonId provided", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([] as never);

    await getEligibleCompetitions(TENANT_A, 2027);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findMany).mock.calls[0] as any)[0];
    expect(call.where.OR).toBeDefined();
    expect(call.where.OR).toContainEqual({ externalSeasonId: 2027 });
    expect(call.where.OR).toContainEqual({ externalSeasonId: null });
  });

  it("does not filter by externalSeasonId when seasonId is undefined", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([baseRow] as never);

    await getEligibleCompetitions(TENANT_A, undefined);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findMany).mock.calls[0] as any)[0];
    expect(call.where.OR).toBeUndefined();
    expect(call.where.externalSeasonId).toBeUndefined();
  });

  it("returns all non-archived when no seasonId provided", async () => {
    vi.mocked(prisma.competition.findMany).mockResolvedValue([baseRow] as never);

    const result = await getEligibleCompetitions(TENANT_A);
    expect(result).toHaveLength(1);
  });
});

// ── D. resolveCompetitionByProviderIds ────────────────────────────────────────

describe("D. resolveCompetitionByProviderIds", () => {
  it("resolves competition by provider identifiers", async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(baseRow as never);

    const result = await resolveCompetitionByProviderIds(TENANT_A, "SFV", 200, 2027);

    expect(result).not.toBeNull();
    expect(result!.externalCompetitionId).toBe(200);
    expect(result!.externalSeasonId).toBe(2027);
  });

  it("returns null when not found", async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(null as never);

    const result = await resolveCompetitionByProviderIds(TENANT_A, "SFV", 999, 2027);
    expect(result).toBeNull();
  });

  it("passes correct composite key to Prisma", async () => {
    vi.mocked(prisma.competition.findUnique).mockResolvedValue(null as never);

    await resolveCompetitionByProviderIds(TENANT_A, "SFV", 200, 2027);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const call = (vi.mocked(prisma.competition.findUnique).mock.calls[0] as any)[0];
    expect(call.where.tenantId_provider_externalCompetitionId_externalSeasonId).toEqual({
      tenantId: TENANT_A,
      provider: "SFV",
      externalCompetitionId: 200,
      externalSeasonId: 2027,
    });
  });
});

describe("Paged competition directory", () => {
  beforeEach(() => {
    transaction.mockImplementation(async (callback: (tx: typeof prisma) => unknown) => callback(prisma));
  });

  it("uses one snapshot, identical filters, a stable order and tenant-limited team counts", async () => {
    vi.mocked(prisma.competition.count).mockResolvedValueOnce(51);
    vi.mocked(prisma.competition.findMany).mockResolvedValueOnce([baseRow] as never);
    const result = await getCompetitionDirectoryPage(TENANT_A, {
      search: "Cup", provider: "SFV", externalSeasonId: 2027, competitionType: "CUP", gender: "FEMALE",
    }, 100);
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {isolationLevel:"RepeatableRead"});
    expect(result).toMatchObject({page:3, pageCount:3, pageSize:25, totalItems:51, competitions:[{assignedTeamCount:2}]});
    const where = vi.mocked(prisma.competition.count).mock.calls[0]![0]!.where;
    expect(where).toMatchObject({tenantId:TENANT_A,isArchived:false,provider:"SFV",externalSeasonId:2027,
      competitionType:"CUP",gender:"FEMALE",OR:expect.arrayContaining([{officialName:{contains:"Cup",mode:"insensitive"}}])});
    expect(prisma.competition.findMany).toHaveBeenCalledWith({
      where, skip:50, take:25, orderBy:[{isArchived:"asc"},{officialName:"asc"},{id:"asc"}],
      include:{_count:{select:{teamSeasonCompetitions:{where:{teamSeason:{team:{tenantId:TENANT_A}}}}}}},
    });
  });

  it.each([NaN,-1,1.5,Infinity,0])("uses page one for an unsafe page %s",async page=>{
    vi.mocked(prisma.competition.count).mockResolvedValueOnce(60);
    vi.mocked(prisma.competition.findMany).mockResolvedValueOnce([]);
    expect((await getCompetitionDirectoryPage(TENANT_B,{includeArchived:true},page)).page).toBe(1);
    expect(prisma.competition.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:TENANT_B},skip:0,take:25}));
  });

  it("rejects missing scope before reading, and skips the list for zero hits",async()=>{
    await expect(getCompetitionDirectoryPage(" ",{},1)).rejects.toThrow("Tenant required");
    expect(prisma.$transaction).not.toHaveBeenCalled();
    vi.mocked(prisma.competition.count).mockResolvedValueOnce(0);
    expect(await getCompetitionDirectoryPage(TENANT_A,{},2)).toEqual({competitions:[],page:1,pageCount:1,pageSize:25,totalItems:0});
    expect(prisma.competition.findMany).not.toHaveBeenCalled();
  });
});
