// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { getPublicTeams } from "@/lib/website/public-teams-feed";
import { readInfoboardEventTeamSeasons } from "@/lib/publishing/infoboard/team-event-visibility";
import { NextRequest } from "next/server";
import { PATCH as nested } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/route";
import { PATCH as direct } from "@/app/api/team-seasons/[teamSeasonId]/route";
import { PATCH as publication } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/publication/route";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!state.db) throw new Error("Missing isolated season fixture");
    return state.db;
  },
}));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const tenantId = "club";
const params = { teamId: "team", teamSeasonId: "current" };
const manager = { id: "editor", activeTenantId: tenantId, activeMembershipId: "membership-editor" };

const profile = { displayName: "Junioren", status: "ACTIVE" };
const routes = [
  { name: "direct", patch: direct, body: { ...profile, websiteVisible: false } },
  { name: "nested", patch: nested, body: { ...profile, websiteVisible: false } },
  { name: "publication", patch: publication, body: { squadWebsiteVisible: false } },
];
const original = {
  displayName: "Team", shortName: "T", websiteVisible: true, infoboardVisible: true,
  squadWebsiteVisible: true, trainingWebsiteVisible: true, trainerTeamWebsiteVisible: true,
};

async function submit(patch: typeof nested, body: unknown, afterGate?: () => Promise<unknown>, scope = params) {
  const request = new NextRequest("https://fixture.invalid/season", { method: "PATCH", body: JSON.stringify(body) });
  if (afterGate) {
    const read = request.json.bind(request);
    vi.spyOn(request, "json").mockImplementation(async () => {
      await afterGate();
      return read();
    });
  }
  return patch(request, { params: Promise.resolve(scope) });
}

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  state.db = db;
  await db.tenant.createMany({ data: [tenantId, "elsewhere"].map(id => ({ id, key: id, name: id })) });
  const users = ["editor", "helper"];
  await db.user.createMany({ data: users.map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: id, passwordHash: "fixture",
  })) });
  await db.tenantMembership.createMany({ data: users.map(userId => ({
    id: "membership-" + userId, userId, tenantId, isActive: true,
  })) });
  await db.permission.create({ data: {
    id: "manage", key: "teams.manage", module: "TEAMS", name: "Manager", grantableByAdmin: true,
  } });
  await db.userPermissionOverride.create({ data: {
    userId: "editor", tenantId, permissionId: "manage", effect: "ALLOW",
  } });
  await db.season.create({ data: {
    id: "season", key: "current", name: "Current", isActive: true,
    startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30"),
  } });
  for (const id of ["team", "other", "foreign"]) {
    await db.team.create({ data: {
      id, name: id, slug: id, category: "JUNIOREN", websiteVisible: true, infoboardVisible: true, tenantId: id === "foreign" ? "elsewhere" : tenantId,
    } });
    await db.teamSeason.create({ data: {
      id: id === "team" ? "current" : id, displayName: id, teamId: id, seasonId: "season", status: "ACTIVE",
    } });
  }
}, 60000);
afterAll(async () => { if (fixture) await fixture.close(); });
beforeEach(async () => {
  const db = fixture.db;
  state.auth.mockResolvedValue({ user: manager });
  await db.userPermissionOverride.updateMany({ data: { effect: "ALLOW" } });
  await db.tenantMembership.updateMany({ data: { isActive: true } });
  await db.season.updateMany({ data: { isActive: true } });
  await db.teamSeason.updateMany({ data: original });
  await db.auditLog.deleteMany();
});

const current = () => fixture.db.teamSeason.findUniqueOrThrow({ where: { id: "current" } });
async function unchanged() {
  expect(await current()).toMatchObject(original);
  expect(await fixture.db.auditLog.count()).toBe(0);
}

for (const { name, patch, body } of routes) {
  it(name + " preserves omitted fields and audits the exact season once", async () => {
    const response = await submit(patch, body);
    expect(response.status).toBe(200);
    expect(await current()).toMatchObject({ ...original, ...body });
    const entries = await fixture.db.auditLog.findMany();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      entityId: "current", entityType: "TeamSeason", tenantId, actorUserId: manager.id,
      action: "UPDATE", beforeJson: { websiteVisible: true }, afterJson: body,
    });
    expect(await fixture.db.teamSeason.findUniqueOrThrow({ where: { id: "other" } })).toMatchObject(original);
  });

  it(name + " rejects malformed channel flags without publishing", async () => {
    for (const value of ["false", 1, null]) {
      expect((await submit(patch, { ...body, websiteVisible: value })).status).toBe(400);
    }
    await unchanged();
  });

  it(name + " rejects impersonation, mismatched actors and stale membership ids", async () => {
    for (const mismatch of [
      { isImpersonating: true }, { effectiveUserId: "editor", actorUserId: "helper" },
      { activeMembershipId: "membership-helper" }, { activeMembershipId: null },
    ]) {
      state.auth.mockResolvedValue({ user: { ...manager, ...mismatch } });
      expect((await submit(patch, body)).status).toBe(403);
    }
    await unchanged();
  });

  it(name + " rechecks direct denial and membership after the request gate", async () => {
    const db = fixture.db;
    expect((await submit(patch, body, () =>
      db.userPermissionOverride.updateMany({ data: { effect: "DENY" } }))).status).toBe(403);
    await db.userPermissionOverride.updateMany({ data: { effect: "ALLOW" } });
    expect((await submit(patch, body, () =>
      db.tenantMembership.updateMany({ data: { isActive: false } }))).status).toBe(403);
    await unchanged();
  });

  it(name + " rejects a foreign season and mismatched nested team", async () => {
    expect((await submit(patch, body, undefined, { teamId: "foreign", teamSeasonId: "foreign" })).status).toBe(404);
    if (patch !== direct) {
      expect((await submit(patch, body, undefined, { ...params, teamId: "other" })).status).toBe(404);
    }
    await unchanged();
  });

  it(name + " rolls back when history is unavailable", async () => {
    const db = fixture.db;
    await db.$executeRaw`ALTER TABLE "AuditLog" ADD CONSTRAINT "fixture_season_failure"
      CHECK ("entityType" <> 'TeamSeason')`;
    try {
      const response = await submit(patch, body);
      expect(response.status).toBe(500);
      expect(await response.text()).not.toMatch(/fixture_season_failure|prisma|constraint/i);
      await unchanged();
    } finally {
      await db.$executeRaw`ALTER TABLE "AuditLog" DROP CONSTRAINT "fixture_season_failure"`;
    }
  });
}

it.each([direct, nested])("allows explicit clearing without resetting the other channel", async patch => {
  const result = await submit(patch, { ...profile, shortName: null, infoboardVisible: false });
  expect(result.status).toBe(200);
  expect(await current()).toMatchObject({ ...profile, shortName: null, websiteVisible: true, infoboardVisible: false });
});

it("requires an own session for each individual publication switch", async () => {
  state.auth.mockResolvedValue({ user: { ...manager, isImpersonating: true } });
  for (const field of [
    "squadWebsiteVisible", "trainerTeamWebsiteVisible", "trainingWebsiteVisible",
    "showNextMatch", "showNextTournament", "standingsEnabled", "tournamentOnly", "websiteVisible", "infoboardVisible",
  ]) {
    expect((await submit(publication, { [field]: false })).status).toBe(403);
  }
  await unchanged();
});

it("checks the public directory and Infoboard independently after each save", async () => {
  const visible = async () => {
    const teams = await getPublicTeams({ tenantId });
    const board = await readInfoboardEventTeamSeasons(tenantId, [
      { ...params, seasonId: "season" }, { teamId: "foreign", teamSeasonId: "foreign", seasonId: "season" },
    ]);
    expect(teams.some(team => team.slug === "foreign")).toBe(false);
    expect(board.some(row => row.id === "foreign")).toBe(false);
    return { website: teams.some(team => team.slug === "team"), board: board.some(row => row.id === "current") };
  };
  expect(await visible()).toEqual({ website: true, board: true });
  expect((await submit(direct, { ...profile, websiteVisible: false })).status).toBe(200);
  expect(await visible()).toEqual({ website: false, board: true });
  expect((await submit(nested, { ...profile, infoboardVisible: false })).status).toBe(200);
  expect(await visible()).toEqual({ website: false, board: false });
  expect((await submit(publication, { websiteVisible: true })).status).toBe(200);
  expect(await visible()).toEqual({ website: true, board: false });
  expect((await submit(direct, { ...profile, status: "INACTIVE", infoboardVisible: true })).status).toBe(200);
  expect(await visible()).toEqual({ website: false, board: false });
  expect(await fixture.db.auditLog.count()).toBe(4);
});
