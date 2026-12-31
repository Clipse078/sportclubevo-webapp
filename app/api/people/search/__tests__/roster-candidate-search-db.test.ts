// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../../../scripts/stage/access-memory.mjs";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/people/search/route";

const state = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!state.db) throw new Error("Missing isolated search fixture");
    return state.db;
  },
}));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const tenantId = "club";

async function search(params: string) {
  return GET(new NextRequest("https://fixture.invalid/api/people/search?" + params));
}

async function ids(params: string) {
  const response = await search(params);
  expect(response.status).toBe(200);
  return (await response.json() as { id: string }[]).map(p => p.id);
}

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  state.db = db;
  await db.tenant.createMany({ data: [tenantId, "elsewhere"].map(id => ({ id, key: id, name: id })) });
  await db.user.create({ data: {
    id: "editor", email: "editor@fixture.invalid", firstName: "Synthetic", lastName: "Manager", passwordHash: "fixture",
  } });
  await db.tenantMembership.create({ data: { id: "membership", userId: "editor", tenantId, isActive: true } });
  await db.permission.create({ data: {
    id: "manage", key: "teams.manage", module: "TEAMS", name: "Manager", grantableByAdmin: true,
  } });
  await db.userPermissionOverride.create({ data: {
    userId: "editor", tenantId, permissionId: "manage", effect: "ALLOW",
  } });
  state.auth.mockResolvedValue({ user: { id: "editor", activeTenantId: tenantId, activeMembershipId: "membership" } });
  await db.season.create({ data: {
    id: "season", key: "current", name: "Current", isActive: true,
    startDate: new Date("2025-07-01"), endDate: new Date("2026-06-30"),
  } });
  for (const id of ["junior", "adult", "foreign", "archived", "disabled-team"]) {
    await db.team.create({ data: {
      id, name: id, slug: id, isActive: id !== "disabled-team", category: "JUNIOREN", ageGroup: id === "adult" ? "40+" : "D9",
      tenantId: id === "foreign" ? "elsewhere" : tenantId,
    } });
    await db.teamSeason.create({ data: {
      id, displayName: id, teamId: id, seasonId: "season", status: id === "archived" ? "ARCHIVED" : "ACTIVE",
    } });
  }
  const start = new Date("2012-01-01T00:00:00.000Z");
  const end = new Date("2013-12-31T23:59:59.999Z");
  const batch = Array.from({ length: 105 }, (_, i) => String(i).padStart(3, "0"));
  const person = (id: string, firstName: string, lastName: string, dateOfBirth: Date | null) => ({
    id, tenantId, firstName, lastName, dateOfBirth, isPlayer: false, isTrainer: false,
  });
  await db.person.createMany({ data: [
    ...batch.map(i => person("year" + i, "Junior", "Early", new Date("2011-12-31"))),
    ...batch.map(i => person("role" + i, "Coaches", "Early", null)),
    ...batch.map(i => ({ ...person("noDOB" + i, "General", "Early", null), isPlayer: true })),
    ...batch.slice(0, 27).reverse().map(i => person("tie" + i, "Identical", "Surname", null)),
    person("low", "Junior", "Start", start),
    person("high", "Junior", "Upper", end),
    person("unknown", "Junior", "Verify", null),
    person("late", "Junior", "Young", new Date("2014-01-01")),
    person("existing", "Junior", "Current", start),
    person("available", "Coaches", "Later", null),
    { ...person("player", "General", "Later", start), isPlayer: true },
    { ...person("external", "Junior", "Outside", start), tenantId: "elsewhere" },
    { ...person("disabled", "Junior", "Disabled", start), isActive: false },
  ] });
  await db.playerSquadMember.createMany({ data: [
    { teamSeasonId: "junior", personId: "existing" },
    { teamSeasonId: "junior", personId: "low", status: "ARCHIVED" },
    { teamSeasonId: "adult", personId: "high" },
  ] });
  await db.trainerTeamMember.createMany({ data: [
    ...batch.map(i => ({ teamSeasonId: "junior", personId: "role" + i })),
    { teamSeasonId: "junior", personId: "available", status: "INACTIVE" },
    { teamSeasonId: "adult", personId: "available" },
  ] });
}, 60000);

afterAll(async () => { if (fixture) await fixture.close(); });

it("applies UTC junior boundaries, roster and club filters before limiting candidates", async () => {
  expect(await ids("q=junior&mode=player&teamSeasonId=junior")).toEqual(["low", "high", "unknown"]);
});

it("finds an inactive trainer after more than 100 current trainers", async () => {
  expect(await ids("q=coaches&mode=trainer&teamSeasonId=junior")).toEqual(["available"]);
});

it("keeps the birth-date and capacity requirements for general player searches", async () => {
  expect(await ids("q=general&mode=player")).toEqual(["player"]);
  expect(await ids("q=coaches&mode=trainer")).toEqual([]);
});

it("retains the adult roster path without birth year or capacity filtering", async () => {
  expect(await ids("q=verify&mode=player&teamSeasonId=adult")).toEqual(["unknown"]);
  expect(await ids("q=young&mode=player&teamSeasonId=adult")).toEqual(["late"]);
});

it("caps matching candidates deterministically when names tie", async () => {
  const expected = Array.from({ length: 20 }, (_, i) => "tie" + String(i).padStart(3, "0"));
  expect(await ids("q=identical")).toEqual(expected);
});

it.each(["player", "trainer"])("masks foreign and archived %s contexts", async mode => {
  for (const id of ["foreign", "archived", "disabled-team"]) {
    expect((await search(`q=junior&mode=${mode}&teamSeasonId=${id}`)).status).toBe(404);
  }
});

it("prevents shared caching of contact details", async () => {
  expect((await search("q=junior")).headers.get("cache-control")).toBe("private, no-store");
});
