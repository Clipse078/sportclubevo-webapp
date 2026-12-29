import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { loadPublicTournamentViewModel, PublicTournamentNotFoundError } from "@/lib/tournaments/public/load-public-tournament-view-model.server";
import * as tournaments from "@/lib/tournaments/tournament-service";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/public/[tenant]/website/tournaments/[tournamentId]/route";
import { findNextTournamentEventForTeamSeason } from "@/lib/tournaments/queries";
import { listTeamSeasonMatches, type TeamMatchQueryDatabase } from "@/lib/teams/team-match-query-service";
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
  await db.tenant.createMany({data: ["club", "other"].map(id => ({ id, key: id, name: id, websiteEnabled: true }))});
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

const detail = (tournamentId: string) => loadPublicTournamentViewModel({
  tenantId: "club", tenantKey: "club", tournamentId, timezone: "Europe/Zurich",
  tenantName: "club", tenantLogoUrl: null,
});

it.each(["hidden", "conflict", "other-team", "other-club", "unresolved", "draft", "off", "match"])(
  "direct detail denies the same unpublished owner as the website feed: %s", async id => {
    await expect(detail(id)).rejects.toBeInstanceOf(PublicTournamentNotFoundError);
  },
);

it("shows a published tournament without the legacy season on its direct link", async () => {
  const model = await detail("published");
  expect(model.tournament.id).toBe("published");
});

it("withdraws a direct link when the season leaves the website, even if Infoboard stays on", async () => {
  const db = fixture.db;
  await db.teamSeason.update({ where: { id: "home" }, data: { websiteVisible: false } });
  try {
    await expect(detail("published")).rejects.toBeInstanceOf(PublicTournamentNotFoundError);
  } finally {
    await db.teamSeason.update({ where: { id: "home" }, data: { websiteVisible: true } });
  }
});

it("rechecks the seasonal owner when publication is revoked while preparing the schedule", async () => {
  const db = fixture.db;
  const original = tournaments.getTournament;
  const duringLoad = vi.spyOn(tournaments, "getTournament").mockImplementationOnce(async (...args) => {
    const result = await original(...args);
    await db.teamSeason.update({ where: { id: "home" }, data: { websiteVisible: false } });
    return result;
  });
  try {
    await expect(detail("published")).rejects.toBeInstanceOf(PublicTournamentNotFoundError);
    expect(duringLoad).toHaveBeenCalledOnce();
  } finally {
    duringLoad.mockRestore();
    await db.teamSeason.update({ where: { id: "home" }, data: { websiteVisible: true } });
  }
});

it("the public API returns a generic 404 for a hidden owner and never caches a previous grant", async () => {
  const request = (tournamentId: string) => GET(
    new NextRequest("https://test.invalid/api/public/club/website/tournaments/" + tournamentId),
    { params: Promise.resolve({ tenant: "club", tournamentId }) },
  );
  const published = await request("published");
  expect(published.status).toBe(200);
  expect(published.headers.get("Cache-Control")).toBe("private, no-store");
  const hidden = await request("hidden");
  expect(hidden.status).toBe(404);
  expect(await hidden.json()).toEqual({ error: "Turnier nicht gefunden." });
});

it("keeps club-wide and legacy teams visible only within their original scope", async () => {
  const db = fixture.db;
  await db.team.create({ data: {
    id: "legacy", name: "Legacy", slug: "legacy", tenantId: "club", category: "JUNIOREN", websiteVisible: true,
  } });
  for (const [id, teamId] of [["open-club", null], ["legacy-club", "legacy"]] as const) {
    await db.event.create({ data: {
      id, title: id, teamId, tenantId: "club", startAt: new Date("2027-04-12T12:00:00Z"),
      type: "TOURNAMENT", source: "MANUAL", homeAway: "HOME", reviewStage: "APPROVED",
      status: "SCHEDULED", websiteVisible: true,
    } });
  }
  try {
    expect((await detail("open-club")).tournament.id).toBe("open-club");
    expect((await detail("legacy-club")).tournament.id).toBe("legacy-club");
    await db.team.update({ where: { id: "legacy" }, data: { websiteVisible: false } });
    await expect(detail("legacy-club")).rejects.toBeInstanceOf(PublicTournamentNotFoundError);
  } finally {
    await db.event.deleteMany({ where: { id: { in: ["open-club", "legacy-club"] } } });
    await db.team.delete({ where: { id: "legacy" } });
  }
});

it("does not let a legacy flag override the current season and still requires an active team", async () => {
  const db = fixture.db;
  await db.team.update({ where: { id: "home" }, data: { websiteVisible: false } });
  try {
    expect((await detail("published")).tournament.id).toBe("published");
    await db.team.update({ where: { id: "home" }, data: { isActive: false } });
    await expect(detail("published")).rejects.toBeInstanceOf(PublicTournamentNotFoundError);
  } finally {
    await db.team.update({ where: { id: "home" }, data: { websiteVisible: true, isActive: true } });
  }
});

it("skips draft and conflicting tournament owners before picking the next team card", async () => {
  const db = fixture.db;
  await db.teamSeason.update({ where: { id: "home" }, data: { showNextTournament: true } });
  const ids = ["conflict", "draft", "published"];
  await db.event.create({ data: {
    id: "wrong-legacy-team", title: "Wrong team", teamId: "sibling", teamSeasonId: "home",
    seasonId: "current", tenantId: "club", startAt: new Date("2027-04-12T07:00:00Z"),
    type: "TOURNAMENT", source: "MANUAL", homeAway: "HOME", reviewStage: "PUBLISHED",
    status: "SCHEDULED", websiteVisible: true, teamPageVisible: true,
  } });
  try {
    for (const [index, id] of ids.entries()) {
      await db.event.update({ where: { id }, data: {
        teamPageVisible: true, startAt: new Date(Date.UTC(2027, 3, 12, index + 8)),
      } });
    }
    const read = () => findNextTournamentEventForTeamSeason("club", "home", new Date("2027-01-01"));
    expect((await read())?.id).toBe("published");
    await db.event.update({ where: { id: "published" }, data: { seasonId: "current" } });
    expect((await read())?.id).toBe("published");
    await db.teamSeason.update({ where: { id: "home" }, data: { showNextTournament: false } });
    expect(await read()).toBeNull();
  } finally {
    await db.event.delete({ where: { id: "wrong-legacy-team" } });
    await db.event.update({ where: { id: "published" }, data: { seasonId: null } });
    await db.event.updateMany({ where: { id: { in: ids } }, data: {
      teamPageVisible: false, startAt: new Date("2027-04-12T12:00:00Z"),
    } });
    await db.teamSeason.update({ where: { id: "home" }, data: { showNextTournament: false } });
  }
});

it("hides draft matches on the website and keeps them in the staff programme", async () => {
  const db = fixture.db;
  const ids = ["staff-match", "public-match"];
  await db.event.createMany({ data: ids.map((id, index) => ({
    id, title: id, teamId: "home", teamSeasonId: "home", seasonId: "current", tenantId: "club",
    startAt: new Date("2027-04-12T12:00:00Z"), type: "MATCH" as const, source: "MANUAL" as const,
    reviewStage: index ? "APPROVED" as const : "DRAFT" as const, homeAway: "HOME" as const,
    status: "SCHEDULED" as const, websiteVisible: true,
  })) });
  const read = async (websiteVisibleOnly: boolean) => {
    const { upcoming } = await listTeamSeasonMatches(db as unknown as TeamMatchQueryDatabase, {
      tenantId: "club", teamSeasonId: "home", websiteVisibleOnly, now: new Date("2027-01-01"),
    });
    return upcoming.map(match => match.eventId).sort();
  };
  try {
    expect(await read(false)).toEqual(["public-match", "staff-match"]);
    expect(await read(true)).toEqual(["public-match"]);
  } finally {
    await db.event.deleteMany({ where: { id: { in: ids } } });
  }
});
