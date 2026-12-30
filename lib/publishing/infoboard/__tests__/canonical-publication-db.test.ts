import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { createCanonicalInfoboardSourceLoader, type CanonicalInfoboardPolicyDatabase } from "../canonical-source-loader";
import { evaluatePublication } from "../../policy/publication-policy";
import type { WeekplannerItem, WeekplannerItemBase, WeekplannerTournamentItem, WeekplannerTrainingItem } from "@/lib/weekplanner/types";

const fixtures = vi.hoisted(() => ({ db: null as PrismaClient | null, day: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() {
  if (!fixtures.db) throw new Error("Disposable database not initialised");
  return fixtures.db;
} }));
vi.mock("@/lib/weekplanner/queries", () => ({ getWeekplannerDay: fixtures.day }));
vi.mock("@/lib/weekplanner/plan-service", () => ({ getOperationalWeekplannerPlan: async () => null }));

const date = new Date("2027-04-12T12:00:00Z");
const end = new Date(+date + 3_600_000);
const base = (id: string): Omit<WeekplannerItemBase, "type"> => ({
  id, tenantId: "club", startAt: date, endAt: end, canonicalStartAt: date, canonicalEndAt: end,
  timeOverridden: false, title: id, teamNames: ["Synthetic team"],
  pitchAllocations: [], dressingRoomAllocations: [], canonicalPitchAllocations: [], canonicalDressingRoomAllocations: [],
  pitchOverridden: false, dressingRoomOverridden: false, conflicts: [],
  dressingRoomOccupancyMode: "DEFAULT", dressingRoomOccupancyBeforeMinutes: null, dressingRoomOccupancyAfterMinutes: null,
  dressingRoomResolvedBeforeMinutes: 0, dressingRoomResolvedAfterMinutes: 0,
});
const tournament = (id: string): WeekplannerTournamentItem => ({
  ...base(id), type: "TOURNAMENT", eventId: id, homeAway: "HOME", teamSeasonIds: [], participantAllocations: [],
});
const training = (id: string, series = id): WeekplannerTrainingItem => ({
  ...base(id), type: "TRAINING", trainingSessionId: id, trainingSeriesId: series, teamSeasonId: "published",
});

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixtures.db = fixture.db;
  await db.tenant.createMany({ data: ["club", "other"].map(id => ({ id, key: id, name: id })) });
  await db.season.create({ data: { id: "season", name: "Synthetic", key: "season", startDate: date, endDate: end } });
  await db.team.createMany({ data: ["home", "private", "foreign"].map(id => ({
    id, slug: id, name: id, category: "JUNIOREN", tenantId: id === "foreign" ? "other" : "club",
    infoboardVisible: id !== "private",
  })) });
  await db.teamSeason.createMany({ data: [
    { id: "published", teamId: "home", infoboardVisible: true, websiteVisible: false },
    { id: "hidden", teamId: "private", infoboardVisible: false, websiteVisible: true },
    { id: "foreign", teamId: "foreign", infoboardVisible: true, websiteVisible: true },
  ].map(row => ({ ...row, displayName: row.id, seasonId: "season" })) });
  await db.event.createMany({ data: [
    { id: "approved", reviewStage: "APPROVED" as const },
    { id: "published-event", reviewStage: "PUBLISHED" as const },
    { id: "draft", reviewStage: "DRAFT" as const },
    { id: "submitted", reviewStage: "SUBMITTED" as const },
    { id: "rejected", reviewStage: "REJECTED" as const },
    { id: "wrong-team", reviewStage: "APPROVED" as const, teamId: "private" },
    { id: "wrong-club", reviewStage: "APPROVED" as const, teamId: "foreign" },
    { id: "private-season", reviewStage: "APPROVED" as const, teamId: "private", teamSeasonId: "hidden" },
    { id: "club-wide", reviewStage: "APPROVED" as const, teamSeasonId: null, teamId: null },
    { id: "foreign-event", reviewStage: "APPROVED" as const, tenantId: "other" },
  ].map(row => ({
    tenantId: "club", teamId: "home", teamSeasonId: "published", seasonId: "season", type: "TOURNAMENT",
    source: "MANUAL", title: row.id, startAt: date, endAt: end, homeAway: "HOME",
    infoboardVisible: true, websiteVisible: false, ...row,
  })) });
  await db.trainingSeries.createMany({ data: [
    { id: "training-ok", planningStage: "APPROVED" as const },
    { id: "training-draft", planningStage: "DRAFT" as const },
    { id: "training-archived", planningStage: "APPROVED" as const, archivedAt: date },
    { id: "training-wrong-owner", planningStage: "APPROVED" as const, teamSeasonId: "hidden" },
  ].map(row => ({
    tenantId: "club", teamSeasonId: "published", title: row.id, startsAt: "12:00", endsAt: "13:00", ...row,
  })) });
  await db.trainingSession.createMany({ data: ["training-ok", "training-draft", "training-archived", "training-wrong-owner"].map(id => ({
    id, tenantId: "club", trainingSeriesId: id, teamSeasonId: "published",
    date, weekday: "MONDAY", startAt: date, endAt: end, timezone: "UTC",
  })) });
}, 60_000);
afterAll(async () => { if (fixture) await fixture.close(); });

async function load(items: WeekplannerItem[]) {
  fixtures.day.mockResolvedValue({ dayKey: "2027-04-12", items });
  const db = fixture.db;
  const source = createCanonicalInfoboardSourceLoader(db as unknown as CanonicalInfoboardPolicyDatabase);
  const rows = await source({ tenantId: "club", dateFrom: date, dateTo: date });
  for (const channel of ["INFOBOARD_SCREEN_1", "INFOBOARD_SCREEN_2"] as const) {
    expect(rows.filter(row => evaluatePublication(row, channel, "club").eligible).map(row => row.id))
      .toEqual(rows.filter(row => evaluatePublication(row, "INFOBOARD_SCREEN_1", "club").eligible).map(row => row.id));
  }
  return rows.filter(row => evaluatePublication(row, "INFOBOARD_SCREEN_1", "club").eligible).map(row => row.id);
}

it("shows only approved/published events on either screen independently of website visibility", async () => {
  expect(await load(["approved", "published-event", "draft", "submitted", "rejected", "club-wide"].map(tournament)))
    .toEqual(["approved", "published-event", "club-wide"]);
});
it("rejects conflicting compatibility ownership and private seasons, including cross-tenant pointers", async () => {
  expect(await load(["approved", "wrong-team", "wrong-club", "private-season", "foreign-event"].map(tournament)))
    .toEqual(["approved"]);
});
it("requires a live approved training series with the same seasonal owner", async () => {
  expect(await load(["training-ok", "training-draft", "training-archived", "training-wrong-owner"].map(id => training(id))))
    .toEqual(["training-ok"]);
});
it("withdraws club-wide events and training immediately when the tenant is deactivated", async () => {
  await fixture.db.tenant.update({ where: { id: "club" }, data: { status: "INACTIVE" } });
  try {
    expect(await load([tournament("club-wide"), training("training-ok")])).toEqual([]);
  } finally {
    await fixture.db.tenant.update({ where: { id: "club" }, data: { status: "ACTIVE" } });
  }
});
it("rechecks approved events and training after publication withdrawal", async () => {
  const db = fixture.db;
  expect(await load([tournament("approved"), training("training-ok")])).toEqual(["approved", "training-ok"]);
  await db.event.update({ where: { id: "approved" }, data: { reviewStage: "DRAFT" } });
  await db.trainingSeries.update({ where: { id: "training-ok" }, data: { planningStage: "DRAFT" } });
  try {
    expect(await load([tournament("approved"), training("training-ok")])).toEqual([]);
  } finally {
    await db.event.update({ where: { id: "approved" }, data: { reviewStage: "APPROVED" } });
    await db.trainingSeries.update({ where: { id: "training-ok" }, data: { planningStage: "APPROVED" } });
  }
});

it("does not map a stale training projection after the referenced owner or series changes", async () => {
  expect(await load([
    { ...training("training-ok"), teamSeasonId: "hidden" },
    { ...training("training-ok"), trainingSeriesId: "training-draft" },
    { ...tournament("approved"), tenantId: "other" },
  ])).toEqual([]);
});

it("keeps the public website flag independent while enforcing both Infoboard switches", async () => {
  const db = fixture.db;
  const items = [tournament("approved"), training("training-ok")];
  expect(await load(items)).toEqual(["approved", "training-ok"]);
  await db.teamSeason.update({ where: { id: "published" }, data: { infoboardVisible: false, websiteVisible: true } });
  try {
    expect(await load(items)).toEqual([]);
  } finally {
    await db.teamSeason.update({ where: { id: "published" }, data: { infoboardVisible: true, websiteVisible: false } });
  }
  await db.team.update({ where: { id: "home" }, data: { infoboardVisible: false } });
  try {
    expect(await load(items)).toEqual([]);
  } finally {
    await db.team.update({ where: { id: "home" }, data: { infoboardVisible: true } });
  }
});
