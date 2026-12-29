import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { getPublicEvents } from "../public-event-feed";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("No synthetic database");
    return holder.db;
  },
}));
vi.mock("@/lib/facilities/display-helpers", () => ({ batchGetEventAllocationDisplayForTenant: vi.fn() }));
let fixture: Awaited<ReturnType<typeof accessDatabase>>;

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = holder.db = fixture.db;
  await db.tenant.createMany({data: ["club", "other"].map(id => ({ id, key: id, name: id }))});
  const startAt = new Date("2027-04-12T12:00:00Z");
  await db.season.createMany({ data: ["old","current"].map(id => ({
    id, key: id, name: id, startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30"),
    isActive: id === "current",
  })) });
  await db.team.createMany({ data: ["home","sibling","foreign"].map(id => ({
    id, slug: id, name: id, category: "JUNIOREN", tenantId: id === "foreign" ? "other" : "club",
  })) });
  await db.teamSeason.createMany({ data: ["home","sibling","foreign","private"].map(id => ({
    id, displayName: id, teamId: id === "private" ? "home" : id,
    seasonId: id === "private" ? "old" : "current", status: "ACTIVE",
    websiteVisible: id !== "private", infoboardVisible: id !== "private",
  })) });
  for (const [id, teamSeasonId, seasonId] of [
    ["published", "home", null], ["conflict", "home", "old"], ["hidden", "private", null],
    ["other-team", "sibling", null], ["other-club", "foreign", null], ["unresolved", null, null],
    ["draft", "home", null], ["off", "home", null], ["match", "home", null],
  ] as const) {
    await db.event.create({data:{
      id, title: id, teamId: "home", teamSeasonId, seasonId, tenantId: "club",
      startAt, type: id === "match" ? "MATCH" : "TOURNAMENT", source: "MANUAL", homeAway: "HOME",
      reviewStage: id === "draft" ? "DRAFT" : "APPROVED", status: "SCHEDULED",
      websiteVisible: id !== "off", infoboardVisible: id !== "off", homepageVisible: true,
    }});
  }
}, 60_000);
afterAll(async () => { if (fixture) await fixture.close(); });

it.each(["all","homepage","infoboard"] as const)("requires the exact published tournament owner on %s", async surface => {
  const all = await getPublicEvents({ surface, tenantId: "club" });
  expect(all.map(row => row.id)).toEqual(["published"]);
  for (const seasonKey of [undefined, "current", "old"]) {
    const rows = await getPublicEvents({ surface, tenantId: "club", teamSlug: "home", seasonKey, limit: 1 });
    expect(rows.map(row => row.id)).toEqual(seasonKey === "old" ? [] : ["published"]);
    if (rows.length) {
      expect(rows[0].season?.key).toBe("current");
      expect(rows[0].team).not.toHaveProperty("teamSeasons");
    }
  }
});

it("keeps website and Infoboard season switches independent", async () => {
  const db = fixture.db;
  await db.teamSeason.update({ where: { id: "home" }, data: { websiteVisible: false } });
  try {
    expect(await getPublicEvents({ surface: "all", tenantId: "club" })).toEqual([]);
    const rows = await getPublicEvents({ surface: "infoboard", tenantId: "club" });
    expect(rows.map(row => row.id)).toEqual(["published"]);
  } finally {
    await db.teamSeason.update({ where: { id: "home" }, data: { websiteVisible: true } });
  }
});
