// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/roster-onboarding/person-context/route";

const state = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!state.db) throw new Error("Missing isolated roster fixture");
    return state.db;
  },
}));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const tenantId = "club";
const params = { teamId: "team", teamSeasonId: "current" };
const manager = { id: "editor", activeTenantId: tenantId, activeMembershipId: "membership-editor" };

async function read(personId = "helper", target = params) {
  return GET(new NextRequest("https://fixture.invalid/context?personId=" + personId), {
    params: Promise.resolve(target),
  });
}

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  state.db = db;
  await db.tenant.createMany({ data: [tenantId, "elsewhere"].map(id => ({ id, key: id, name: id })) });
  const users = ["editor", "helper", "staff"];
  await db.user.createMany({ data: users.map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: id, passwordHash: "fixture",
  })) });
  await db.tenantMembership.createMany({ data: users.map(userId => ({
    id: "membership-" + userId, userId, tenantId, isActive: true,
  })) });
  await db.person.createMany({ data: [...users, "foreign"].map(id => ({
    id, firstName: "Synthetic", lastName: id, userId: id === "foreign" ? null : id,
    tenantId: id === "foreign" ? "elsewhere" : tenantId,
  })) });
  await db.permission.create({ data: {
    id: "manage", key: "teams.manage", module: "TEAMS", name: "Manager", grantableByAdmin: true,
  } });
  await db.userPermissionOverride.create({ data: {
    userId: "editor", tenantId, permissionId: "manage", effect: "ALLOW",
  } });
  await db.permission.create({ data: {
    id: "view", key: "teams.view", module: "TEAMS", name: "View", grantableByAdmin: true,
  } });
  await db.userPermissionOverride.create({ data: {
    userId: "editor", tenantId, permissionId: "view", effect: "ALLOW",
  } });
  await db.season.create({ data: {
    id: "season", key: "current", name: "Current", isActive: true,
    startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30"),
  } });
  for (const id of ["team", "other", "foreign"]) {
    await db.team.create({ data: {
      id, name: id, slug: id, category: "JUNIOREN", tenantId: id === "foreign" ? "elsewhere" : tenantId,
    } });
    await db.teamSeason.create({ data: {
      id: id === "team" ? "current" : id, displayName: id, teamId: id, seasonId: "season", status: "ACTIVE",
    } });
  }
  await db.person.update({ where: { id: "helper" }, data: { dateOfBirth: new Date("2000-02-03") } });
  await db.playerSquadMember.create({ data: { teamSeasonId: "current", personId: "helper" } });
  await db.trainerTeamMember.create({ data: { teamSeasonId: "current", personId: "staff" } });
  for (const teamSeasonId of ["other", "foreign"]) {
    await db.playerSquadMember.create({ data: { teamSeasonId, personId: "helper" } });
    await db.trainerTeamMember.create({ data: { teamSeasonId, personId: "helper" } });
  }
}, 60000);
afterAll(async () => { if (fixture) await fixture.close(); });
beforeEach(async () => {
  const db = fixture.db;
  state.auth.mockResolvedValue({ user: manager });
  await db.userPermissionOverride.updateMany({ data: { effect: "ALLOW" } });
  await db.tenantMembership.updateMany({ data: { isActive: true } });
  await db.season.updateMany({ data: { isActive: true } });
  await db.team.updateMany({ data: { isActive: true } });
  await db.person.updateMany({ data: { isActive: true } });
  await db.teamSeason.updateMany({ data: { status: "ACTIVE" } });
});

async function viewOnly() {
  await fixture.db.userPermissionOverride.updateMany({ where: { permissionId: "manage" }, data: { effect: "DENY" } });
}

it("allows onboarding hints for managers with no birth date, foreign records or shared caches", async () => {
  const response = await read();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toContain("no-store");
  const data = await response.json();
  expect(data.person.dateOfBirth).toBeNull();
  for (const rows of [data.otherActivePlayerSquads, data.otherActiveTrainerTeams]) {
    expect(rows).toEqual([expect.objectContaining({ teamId: "other" })]);
  }
  expect((await read("editor")).status).toBe(200);
  expect((await read("foreign")).status).toBe(404);
});

it.each(["helper", "staff"])("keeps the current roster hint for %s private to this team", async personId => {
  await viewOnly();
  const response = await read(personId);
  expect(response.status).toBe(200);
  const data = await response.json();
  expect(data.squadMembership ?? data.trainerMembership).toMatchObject({ status: "ACTIVE" });
  expect(data.otherActivePlayerSquads).toEqual([]);
  expect(data.otherActiveTrainerTeams).toEqual([]);
  expect(data.person.dateOfBirth).toBeNull();
});

it("does not turn teams.view into a club-wide people directory", async () => {
  await viewOnly();
  for (const id of ["editor", "missing", "foreign"]) expect((await read(id)).status).toBe(404);
});

it.each([
  { activeMembershipId: "membership-helper" }, { activeMembershipId: null },
  { isImpersonating: true }, { actorUserId: "helper" },
])("rejects stale or substituted sessions %j", async changed => {
  state.auth.mockResolvedValue({ user: { ...manager, ...changed } });
  expect((await read()).status).toBe(403);
});

it("masks archived, inactive, mismatched and historical contexts", async () => {
  const db = fixture.db;
  expect((await read("helper", { ...params, teamId: "other" })).status).toBe(404);
  await db.teamSeason.update({ where: { id: "current" }, data: { status: "ARCHIVED" } });
  expect((await read()).status).toBe(404);
  await db.teamSeason.update({ where: { id: "current" }, data: { status: "ACTIVE" } });
  await db.team.update({ where: { id: "team" }, data: { isActive: false } });
  expect((await read()).status).toBe(404);
  await db.team.updateMany({ data: { isActive: true } });
  await db.season.updateMany({ data: { isActive: false } });
  expect((await read()).status).toBe(404);
});

it("filters inactive people and inactive sibling teams", async () => {
  await fixture.db.team.update({ where: { id: "other" }, data: { isActive: false } });
  const response = await read();
  expect(await response.json()).toMatchObject({ otherActivePlayerSquads: [], otherActiveTrainerTeams: [] });
  await fixture.db.person.update({ where: { id: "helper" }, data: { isActive: false } });
  expect((await read()).status).toBe(404);
});

it.each(["manage", "view", "membership", "person", "season", "roster"])("rechecks %s after loading the person", async key => {
  const db = fixture.db;
  if (key === "roster") await viewOnly();
  const reader: { findFirst(...args: Parameters<typeof db.person.findFirst>): Promise<unknown> } = db.person;
  const original = reader.findFirst.bind(reader);
  const spy = vi.spyOn(reader, "findFirst").mockImplementationOnce(async args => {
    const result = await original(args);
    if (key === "season") await db.season.updateMany({ data: { isActive: false } });
    else if (key === "person") await db.person.update({ where: { id: "editor" }, data: { isActive: false } });
    else if (key === "roster") await db.playerSquadMember.updateMany({ data: { status: "ARCHIVED" } });
    else if (key === "membership") await db.tenantMembership.updateMany({ data: { isActive: false } });
    else await db.userPermissionOverride.updateMany({ where: { permissionId: key }, data: { effect: "DENY" } });
    return result;
  });
  try {
    const response = await read(key === "roster" ? "helper" : "editor");
    expect(response.status).toBe(key === "view" || key === "membership" ? 403 : 404);
  } finally {
    spy.mockRestore();
    if (key === "roster") await db.playerSquadMember.updateMany({ data: { status: "ACTIVE" } });
  }
});
