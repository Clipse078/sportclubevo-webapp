import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Prisma, PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { buildPublicCurrentWeekFeed } from "../public-feed";
import type { WeekplannerItem, WeekplannerItemBase, WeekplannerMatchItem, WeekplannerTournamentItem, WeekplannerTrainingItem } from "@/lib/weekplanner/types";

const fixtures = vi.hoisted(() => ({ db: null as PrismaClient | null, week: vi.fn(), tournaments: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() {
  if (!fixtures.db) throw new Error("Disposable database not initialised");
  return fixtures.db;
} }));
vi.mock("@/lib/weekplanner/queries", () => ({ getWeekplannerWeek: fixtures.week }));
vi.mock("@/lib/tournaments/tournament-service", () => ({ listTournamentsByIds: fixtures.tournaments }));

const date = new Date("2027-04-12T12:00:00Z");
const end = new Date(+date + 3_600_000);
const club = "week-public-fixture";
const foreignClub = "week-foreign-fixture";
const season = "fixture-week-season";
const otherSeason = "fixture-other-season";
const base = (id: string): Omit<WeekplannerItemBase, "type"> => ({
  id, tenantId: club, startAt: date, endAt: end, canonicalStartAt: date, canonicalEndAt: end,
  timeOverridden: false, title: id, teamNames: ["Fixture club team"],
  pitchAllocations: [], dressingRoomAllocations: [], canonicalPitchAllocations: [], canonicalDressingRoomAllocations: [],
  pitchOverridden: false, dressingRoomOverridden: false, conflicts: [],
  dressingRoomOccupancyMode: "DEFAULT", dressingRoomOccupancyBeforeMinutes: null, dressingRoomOccupancyAfterMinutes: null,
  dressingRoomResolvedBeforeMinutes: 0, dressingRoomResolvedAfterMinutes: 0,
});
const tournament = (id: string): WeekplannerTournamentItem => ({
  ...base(id), type: "TOURNAMENT", eventId: id, homeAway: "HOME", teamSeasonIds: [], participantAllocations: [],
});
const match = (id: string, teamSeasonId: string | null = "week-public"): WeekplannerMatchItem => ({
  ...base(id), type: "MATCH", eventId: id, teamSeasonId, opponentName: "Synthetic opponent", eventSource: "MANUAL",
  homeAway: "HOME", homeSide: { displayName: "Fixture public team", logoUrl: null, isOwnTeam: true, canonicalTeamId: "week-home" },
  awaySide: { displayName: "Fixture opponent", logoUrl: null, isOwnTeam: false }, awayDressingRoomAllocations: [],
});
const training = (id: string, teamSeasonId = "week-public", series = id): WeekplannerTrainingItem => ({
  ...base(id), type: "TRAINING", trainingSessionId: id, trainingSeriesId: series, teamSeasonId,
});

let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  const db = fixtures.db = fixture.db;
  await db.tenant.createMany({ data: [club, foreignClub].map(id => ({ id, key: id, name: "Synthetic club" })) });
  await db.season.createMany({ data: [season, otherSeason].map(id => ({
    id, name: id, key: id, startDate: new Date("2027-01-01"), endDate: new Date("2028-01-01"),
  })) });
  await db.team.createMany({ data: [
    {id:"week-home",slug:"public-team",name:"Fixture public team"},
    {id:"week-private-team",slug:"private-team",name:"Fixture private team",websiteVisible:false},
    {id:"week-hidden-team",slug:"hidden-season",name:"Fixture hidden seasonal team"},
    {id:"week-foreign-team",slug:"foreign-team",name:"Fixture foreign team",tenantId:foreignClub},
   ].map<Prisma.TeamCreateManyInput>(row=>({ tenantId:club,category:"JUNIOREN",...row })) });
  await db.teamSeason.createMany({ data: [
    {id:"week-public",teamId:"week-home",displayName:"Fixture public team"},
    {id:"week-hidden",teamId:"week-hidden-team",displayName:"Fixture hidden seasonal team",websiteVisible:false},
    {id:"week-private",teamId:"week-private-team",displayName:"Fixture private team"},
    {id:"week-foreign",teamId:"week-foreign-team",displayName:"Fixture foreign team"},
    {id:"week-other-season",teamId:"week-home",displayName:"Other public season",seasonId:otherSeason},
  ].map(row=>({ seasonId:season,websiteVisible:true,trainingWebsiteVisible:true,...row })) });
  await db.event.createMany({ data: [
    {id:"week-match",type:"MATCH" as const},
    {id:"week-match-legacy",type:"MATCH" as const,teamSeasonId:null},
    {id:"week-draft",reviewStage:"DRAFT" as const},
    {id:"week-submitted",reviewStage:"SUBMITTED" as const},
    {id:"week-rejected",reviewStage:"REJECTED" as const},
    {id:"week-approved",reviewStage:"APPROVED" as const},
    {id:"week-published",reviewStage:"PUBLISHED" as const},
    {id:"week-hidden-event",teamId:"week-hidden-team",teamSeasonId:"week-hidden"},
    {id:"week-private-event",teamId:"week-private-team",teamSeasonId:"week-private"},
    {id:"week-foreign-owner",teamId:"week-foreign-team",teamSeasonId:"week-foreign"},
    {id:"week-conflicting-owner",teamId:"week-private-team"},
    {id:"week-conflicting-season",seasonId:otherSeason},
    {id:"week-unpublished-channel",wochenplanVisible:false},
    {id:"week-hidden-channel",websiteVisible:false},
    {id:"week-club-wide",teamId:null,teamSeasonId:null},
    {id:"week-foreign-event",tenantId:foreignClub,teamId:"week-foreign-team",teamSeasonId:"week-foreign"},
   ].map<Prisma.EventCreateManyInput>(row=>({ tenantId:club,teamId:"week-home",teamSeasonId:"week-public",seasonId:season,
    type:"TOURNAMENT",source:"MANUAL",title:row.id,startAt:date,endAt:end,homeAway:"HOME",reviewStage:"APPROVED",
    websiteVisible:true,wochenplanVisible:true,infoboardVisible:false,...row })) });
  await db.trainingSeries.createMany({ data: [
    {id:"week-training-ok"},
    {id:"week-training-draft",planningStage:"DRAFT" as const},
    {id:"week-training-archived",archivedAt:date},
    {id:"week-training-owner-conflict",teamSeasonId:"week-hidden"},
    {id:"week-training-private",teamSeasonId:"week-private"},
    {id:"week-training-hidden",teamSeasonId:"week-hidden"},
   ].map<Prisma.TrainingSeriesCreateManyInput>(row=>({ tenantId:club,teamSeasonId:"week-public",title:row.id,startsAt:"12:00",endsAt:"13:00",planningStage:"APPROVED",...row })) });
  await db.trainingSession.createMany({ data: [
    {id:"week-training-ok"}, {id:"week-training-draft"}, {id:"week-training-archived"}, {id:"week-training-owner-conflict"},
    {id:"week-training-private",teamSeasonId:"week-private"}, {id:"week-training-hidden",teamSeasonId:"week-hidden"},
   ].map<Prisma.TrainingSessionCreateManyInput>(row=>({ tenantId:club,trainingSeriesId:row.id,teamSeasonId:"week-public",date,weekday:"MONDAY",startAt:date,endAt:end,timezone:"UTC",...row })) });
  fixtures.tournaments.mockResolvedValue([]);
}, 120_000);
afterAll(async () => { if (fixture) await fixture.close(); });

async function load(items: WeekplannerItem[], teamSlug?: string, seasonKey?: string) {
  fixtures.week.mockResolvedValue({ days:[{dayKey:"2027-04-12",items}] });
  return buildPublicCurrentWeekFeed({ tenantId:club,tenantName:"Synthetic club",now:date,teamSlug,seasonKey });
}
const ids = (feed: Awaited<ReturnType<typeof load>>) => feed.days.flatMap(day=>day.events.map(event=>event.id));

it("requires reviewed events and both website channel switches before enrichment; keeps Infoboard independent", async()=>{
  fixtures.tournaments.mockClear();
  const feed=await load(["week-approved","week-published","week-draft","week-submitted","week-rejected","week-unpublished-channel","week-hidden-channel","week-club-wide"]
    .map(tournament));
  expect(ids(feed)).toEqual(["week-approved","week-published","week-club-wide"]);
  expect(fixtures.tournaments).toHaveBeenLastCalledWith(club,["week-approved","week-published","week-club-wide"]);
});

it("checks live seasonal and team authority and rejects conflicting, foreign and stale ownership",async()=>{
  const feed=await load([
    match("week-match"),match("week-match-legacy",null),match("week-match","week-other-season"),
    {...match("week-match"),homeSide:{...match("week-match").homeSide,canonicalTeamId:"week-private-team"}},
    ...["week-hidden-event","week-private-event","week-foreign-owner","week-conflicting-owner","week-conflicting-season","week-foreign-event"].map(tournament),
    {...tournament("week-approved"),tenantId:foreignClub},tournament("week-match"),
  ]);
  expect(ids(feed)).toEqual(["week-match","week-match-legacy"]);
  expect(feed.days.flatMap(day=>day.events).every(event=>event.team?.slug==="public-team")).toBe(true);
});

it("requires an exact live approved unarchived training series and website permission",async()=>{
  const feed=await load([
    training("week-training-ok"),training("week-training-draft"),training("week-training-archived"),
    training("week-training-owner-conflict"),training("week-training-private","week-private"),
    training("week-training-hidden","week-hidden"),training("missing-session"),
    training("week-training-ok","week-hidden"),training("week-training-ok","week-public","week-training-draft"),
  ]);
  expect(ids(feed)).toEqual(["week-training-ok"]);
});

it("does not expose private or nonmatching-season labels through an empty team summary",async()=>{
  for (const [items,slug,seasonKey] of [
    [[training("week-training-private","week-private")],"private-team",season],
    [[training("week-training-hidden","week-hidden")],"hidden-season",season],
    [[match("week-match")],"public-team",otherSeason],
  ] as const) {
    const feed=await load([...items],slug,seasonKey);
    expect(ids(feed)).toEqual([]);
    expect(feed.summary.teamLabel).toBeNull();
  }
  const visible=await load([match("week-match")],"public-team",season);
  expect(visible.summary.teamLabel).toBe("Fixture public team");
});

it("withdraws previously visible items on the next read, preserving independent Infoboard permission",async()=>{
  const db=fixture.db;
  const items=[match("week-match"),training("week-training-ok")];
  expect(ids(await load(items))).toEqual(["week-match","week-training-ok"]);
  await db.teamSeason.update({where:{id:"week-public"},data:{trainingWebsiteVisible:false,infoboardVisible:true}});
  try{
    expect(ids(await load(items))).toEqual(["week-match"]);
    await db.teamSeason.update({where:{id:"week-public"},data:{websiteVisible:false}});
    expect(ids(await load(items))).toEqual([]);
  }finally{
    await db.teamSeason.update({where:{id:"week-public"},data:{websiteVisible:true,trainingWebsiteVisible:true,infoboardVisible:false}});
  }
  await db.event.update({where:{id:"week-match"},data:{reviewStage:"DRAFT"}});
  try{expect(ids(await load(items))).toEqual(["week-training-ok"]);}
  finally{await db.event.update({where:{id:"week-match"},data:{reviewStage:"APPROVED"}});}
});

it("fails before resolving internal plan details when the tenant becomes inactive",async()=>{
  await fixture.db.tenant.update({where:{id:club},data:{status:"INACTIVE"}});
  fixtures.week.mockClear();
  try{
    await expect(load([tournament("week-club-wide"),training("week-training-ok")])).rejects.toThrow("Public tenant unavailable");
    expect(fixtures.week).not.toHaveBeenCalled();
  }finally{await fixture.db.tenant.update({where:{id:club},data:{status:"ACTIVE"}});}
});
