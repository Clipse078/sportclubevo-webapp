// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { getTeamDetailData, getTeamsListData } from "../queries";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("Missing synthetic team database");
    return holder.db;
  },
}));
let fixture: Awaited<ReturnType<typeof accessDatabase>>;

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = holder.db = fixture.db;
  await db.tenant.createMany({ data: ["club", "other"].map(id => ({ id, key: id, name: id })) });
  await db.season.createMany({ data: ["current", "history"].map((id, i) => ({
    id, key: id, name: id, isActive: !i,
    startDate: new Date(2026 - i, 6, 1), endDate: new Date(2027 - i, 5, 30),
  })) });
  await db.orgUnit.createMany({ data: [
    { id: "local", tenantId: "club", key: "local", name: "Local" },
    { id: "foreign", tenantId: "other", key: "foreign", name: "Foreign" },
    { id: "unowned", tenantId: null, key: "unowned", name: "Unowned" },
  ] });
  await db.competition.createMany({ data: [
    { id: "local", tenantId: "club", provider: "MANUAL", officialName: "Local league" },
    { id: "foreign", tenantId: "other", provider: "MANUAL", officialName: "Foreign league" },
  ] });
  for (const id of ["good", "mixed", "orphan"]) {
    await db.team.create({ data: {
      id, tenantId: "club", name: id, slug: id, category: "JUNIOREN",
      orgUnitId: id === "good" ? "local" : id === "mixed" ? "foreign" : "unowned",
    } });
    for (const seasonId of ["current", "history"]) {
      const teamSeasonId = id + "-" + seasonId;
      await db.teamSeason.create({ data: {
        id: teamSeasonId, teamId: id, seasonId, status: "ACTIVE", displayName: id,
      } });
      await db.teamSeasonOrgUnit.create({ data: {
        tenantId: id === "mixed" && seasonId === "history" ? "other" : "club",
        teamSeasonId, isPrimary: true,
        orgUnitId: id === "orphan" ? "unowned" : id === "mixed" && seasonId === "current" ? "foreign" : "local",
      } });
      await db.teamSeasonCompetition.create({ data: {
        teamSeasonId, isPrimary: true, competitionId: id === "good" ? "local" : "foreign",
      } });
    }
  }
  await db.teamExternalMapping.createMany({ data: [
    { tenantId: "club", teamId: "good", externalTeamId: 1, providerTeamName: "Local provider" },
    { tenantId: "other", teamId: "good", externalTeamId: 2, providerTeamName: "Foreign provider" },
    { tenantId: "other", teamId: "mixed", externalTeamId: 3, providerTeamName: "Foreign provider" },
  ].map(entry => ({
    ...entry, provider: "SFV", externalSeasonId: 1, lastSyncedAt: new Date(2026, 0, entry.externalTeamId),
  })) });
}, 60000);

afterAll(async () => { if (fixture) await fixture.close(); });

it.each(["mixed", "orphan"])("omits inconsistent relations from %s across all seasons", async id => {
  const team = await getTeamDetailData("club", id);
  expect(team).toMatchObject({ id, orgUnitId: null, orgUnit: null, currentSeasonOrgUnit: null, competition: null });
  expect(team?.teamSeasons).toHaveLength(2);
  for (const season of team?.teamSeasons ?? []) {
    expect(season.orgUnits).toEqual([]);
    expect(season.competitions).toEqual([]);
  }
  expect(JSON.stringify(team)).not.toMatch(/foreign|unowned|tenantId/i);
});

it("retains valid legacy and seasonal labels without including tenant markers", async () => {
  const team = await getTeamDetailData("club", "good");
  const unit = { id: "local", key: "local", name: "Local", type: "DEPARTMENT" };
  expect(team?.orgUnitId).toBe("local");
  expect(team?.orgUnit).toEqual(unit);
  expect(team?.currentSeasonOrgUnit).toEqual(unit);
  expect(team?.competition?.name).toBe("Local league");
  for (const season of team?.teamSeasons ?? []) {
    expect(season.orgUnits).toEqual([{ isPrimary: true, orgUnit: unit }]);
  }
  expect(JSON.stringify(team)).not.toMatch(/tenantId|foreign/i);
});

it.each(["current", "history"])("filters before picking the latest provider for %s", async key => {
  const list = await getTeamsListData("club", key);
  expect(list).toHaveLength(3);
  expect(list.find(team => team.id === "good")).toMatchObject({
    competition: { name: "Local league" }, providerMapping: { teamName: "Local provider" },
  });
  expect(list.find(team => team.id === "mixed")).toMatchObject({ competition: null, providerMapping: null });
  expect(JSON.stringify(list)).not.toMatch(/foreign|tenantId/i);
});

it("requires the club and the exact team and does not repair stored links on read", async () => {
  expect(await getTeamDetailData("other", "mixed")).toBeNull();
  expect(await getTeamDetailData("", "mixed")).toBeNull();
  expect(await getTeamsListData("")).toEqual([]);
  expect(await fixture.db.teamSeasonOrgUnit.count()).toBe(6);
  expect(await fixture.db.teamSeasonCompetition.count()).toBe(6);
  expect(await fixture.db.teamExternalMapping.count()).toBe(3);
});

it("keeps contact details out of team roster payloads without clearing person records", async () => {
  const db = fixture.db;
  const contact = { email: "contact@fixture.invalid", phone: "+41000000000" };
  await db.person.create({ data: {
    id: "dual", tenantId: "club", firstName: "Test", lastName: "Member", ...contact,
  } });
  for (const teamSeasonId of ["good-current", "good-history"]) {
    await db.playerSquadMember.create({ data: { teamSeasonId, personId: "dual" } });
    await db.trainerTeamMember.create({ data: { teamSeasonId, personId: "dual", roleLabel: "Trainer" } });
  }
  const team = await getTeamDetailData("club", "good");
  expect(team?.teamSeasons).toHaveLength(2);
  for (const season of team?.teamSeasons ?? []) {
    const identity = { id: "dual", firstName: "Test", lastName: "Member", email: null, phone: null };
    expect(season.playerSquadMembers[0].person).toMatchObject(identity);
    expect(season.trainerTeamMembers[0]).toMatchObject({ roleLabel: "Trainer", person: identity });
  }
  expect(JSON.stringify(team)).not.toContain(contact.email);
  expect(JSON.stringify(team)).not.toContain(contact.phone);
  expect(await db.person.findUniqueOrThrow({ where: { id: "dual" } })).toMatchObject(contact);
});
