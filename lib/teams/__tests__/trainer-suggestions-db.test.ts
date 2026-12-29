// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { listTrainerAssignmentOnlySuggestions as suggest } from "../roster-onboarding-queries";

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
  await db.team.create({ data: { id: "one", slug: "one", name: "One", category: "JUNIOREN", tenantId: "club" } });
  for (const seasonId of ["current", "history"]) {
    await db.teamSeason.create({ data: { id: seasonId, seasonId, teamId: "one", displayName: "One" } });
    await db.teamSeasonOrgUnit.create({ data: { tenantId: "club", teamSeasonId: seasonId, orgUnitId: "local", isPrimary: true } });
  }
  await db.orgUnit.create({ data: { id: "unrelated", key: "unrelated", name: "Unrelated", tenantId: "club" } });
  for (const id of ["active", "standing", "outdated", "foreign", "unrelated", "rostered"]) {
    await db.person.create({ data: {
      id, tenantId: "club", firstName: "Test", lastName: id, email: id + "@fixture.invalid", phone: "123",
    } });
    const data = {
      personId: id, tenantId: "club", teamId: "one", functionKey: "TRAINER",
      orgUnitId: ["foreign", "unrelated"].includes(id) ? id : "local",
      seasonId: id === "standing" ? null : id === "outdated" ? "history" : "current",
    };
    await db.personAssignment.create({ data });
    if (id === "active") await db.personAssignment.create({ data: { ...data, functionKey: "CO_TRAINER" } });
  }
  await db.trainerTeamMember.create({ data: { teamSeasonId: "current", personId: "rostered" } });
}, 60000);
afterAll(async () => { if (fixture) await fixture.close(); });

const scope = { tenantId: "club", teamId: "one", teamSeasonId: "current" };
it("retains only current or standing assignments in the exact placement, once per person", async () => {
  expect((await suggest(scope)).map(row => row.person.id)).toEqual(["active", "standing"]);
});
it.each(["history", "unknown", ""])("returns no candidates for season %s", async teamSeasonId => {
  expect(await suggest({ ...scope, teamSeasonId })).toEqual([]);
});
it("keeps contacts out of the initial projection", async () => {
  const rows = await suggest(scope);
  expect(rows[0].person).toMatchObject({ email: null, phone: null });
  expect(await fixture.db.person.findUniqueOrThrow({ where: { id: "active" } })).toMatchObject({ phone: "123" });
});
it("withdraws suggestions after the placement is archived", async () => {
  await fixture.db.orgUnit.update({ where: { id: "local" }, data: { status: "ARCHIVED" } });
  expect(await suggest(scope)).toEqual([]);
});
