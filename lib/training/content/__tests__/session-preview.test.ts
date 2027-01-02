import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { TrainingPitchPlan } from "@/components/admin/training/content/TrainingPitchPlan";
import { accessMigratedDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { previewTrainingContent, type ClubDrill } from "../session-preview";

const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/get-request-auth-session", () => ({getRequestAuthSession:session}));
vi.mock("@/lib/db/prisma", () => ({get prisma(){return fixture.db;}}));

let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const tenantId="cw06", teamId="team", teamSeasonId="ts", userId="coach";
const account={id:userId,activeTenantId:tenantId,activeMembershipId:"member"};
const library = Array.from({length:10},(_,i)=>({
  id:"station-"+i,tenantId,approved:true,revision:1,title:"Station "+i,minAge:7,maxAge:9,
  equipment:["Ball"],points:["Blick heben"],privateObservation:"PRIVATE",
}));
const sequence = library.map((drill,i)=>({
  drillId:drill.id,revision:1,minutes:i%2 ? 5 : 10,assessment:"PRIVATE",
}));
const preview=(sessionId="first",catalogue:ClubDrill[]=library,blocks=sequence.map(({drillId,revision,minutes})=>({drillId,revision,minutes})))=>
  previewTrainingContent(fixture.db,{teamId,teamSeasonId,sessionId},catalogue,blocks);

beforeAll(async()=>{
  fixture=await accessMigratedDatabase();
  const db=fixture.db;
  await db.tenant.create({data:{id:tenantId,key:tenantId,name:"Fixture"}});
  await db.user.create({data:{id:userId,email:"coach@test.invalid",passwordHash:"fixture",firstName:"Test",lastName:"Fixture"}});
  await db.tenantMembership.create({data:{id:"member",tenantId,userId}});
  const role=await db.role.create({data:{tenantId,key:"coach",name:"Coach",scope:"TENANT"}});
  for (const key of [P.TEAMS_VIEW,P.TRAININGS_VIEW]){
    const permission=await db.permission.upsert({where:{key},update:{},create:{key,name:key,module:"TEAMS",scope:"TENANT"}});
    await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  }
  await db.userRole.create({data:{tenantId,userId,roleId:role.id}});
  await db.season.create({data:{id:"s",key:"s",name:"Season",isActive:true,startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  await db.team.create({data:{id:teamId,tenantId,name:"Team",slug:teamId,category:"JUNIOREN"}});
  await db.teamSeason.create({data:{id:teamSeasonId,teamId,seasonId:"s",displayName:"Team"}});
  await db.person.create({data:{id:"p",tenantId,userId,firstName:"Test",lastName:"Fixture"}});
  await db.trainerTeamMember.create({data:{personId:"p",teamSeasonId}});
  await db.trainingSeries.create({data:{id:"series",tenantId,teamSeasonId,title:"Training",description:"PRIVATE",
    planningStage:"APPROVED",startsAt:"17:00",endsAt:"18:15",timezone:"Europe/Zurich"}});
  for (const [id,day] of [["first","2027-01-06"],["next","2027-01-13"]]){
    await db.trainingSession.create({data:{id,tenantId,teamSeasonId,trainingSeriesId:"series",date:new Date(day),
      weekday:"WEDNESDAY",timezone:"Europe/Zurich",startAt:new Date(day+"T16:00Z"),endAt:new Date(day+"T17:15Z")}});
  }
},120000);
afterAll(async()=>{await fixture?.close();});
beforeEach(()=>session.mockReset().mockResolvedValue({user:account}));

it("fits ten drills in 75 minutes and clones only the drill references to a rescheduled session",async()=>{
  const first=await preview("first",library,sequence);
  expect(first.blocks).toHaveLength(10);
  expect(first.remainingMinutes).toBe(0);
  expect(first.blocks[9].until).toBe("2027-01-06T17:15:00.000Z");
  expect(JSON.stringify(first)).not.toContain("PRIVATE");
  expect(Object.keys(first.reusable[0]).sort()).toEqual(["drillId","minutes","revision"]);
  await fixture.db.trainingSession.update({where:{id:"next"},data:{status:"SCHEDULED",overrideDate:new Date("2027-01-14"),
    overrideStartAt:new Date("2027-01-14T17:00Z"),overrideEndAt:new Date("2027-01-14T18:15Z")}});
  const next=await preview("next",library,first.reusable);
  expect(next.blocks[0].from).toBe("2027-01-14T17:00:00.000Z");
  expect(next.blocks[9].until).toBe("2027-01-14T18:15:00.000Z");
});
it("withholds non-actionable occurrences even when complete replacement times remain", async () => {
  const sessions = fixture.db.trainingSession, where = { id: "first" };
  try {
    for (const status of ["MOVED", "POSTPONED", "CANCELLED", "RECURRENCE_REMOVED"] as const) {
      await sessions.update({ where, data: { status, overrideDate: new Date("2027-01-07"),
        overrideStartAt: new Date("2027-01-07T17:00Z"), overrideEndAt: new Date("2027-01-07T18:15Z") } });
      await expect(preview()).rejects.toThrow("Trainingsinhalt");
    }
  } finally {
    await sessions.update({ where, data: { status: "SCHEDULED", overrideDate: null, overrideStartAt: null, overrideEndAt: null } });
  }
});
it("refuses expired, ambiguous, foreign or unapproved content and malformed private objects",async()=>{
  for (const change of [{tenantId:"other"},{approved:false},{revision:2},{points:[{note:"PRIVATE"}] as unknown as string[]}])
    await expect(preview("first",[{...library[0],...change},...library.slice(1)])).rejects.toThrow();
  await expect(preview("first",[...library,library[0]])).rejects.toThrow();
});
it("prevents overrun, rejects fractional minutes and keeps unplanned time visible",async()=>{
  expect((await preview("first",library,sequence.slice(0,1))).remainingMinutes).toBe(65);
  for (const minutes of [0,2.5,76])
    await expect(preview("first",library,[{...sequence[0],minutes}])).rejects.toThrow();
});
it("uses the club day at midnight and rejects torn or out-of-season calendar changes",async()=>{
  const sessions=fixture.db.trainingSession, where={id:"first"};
  const reset={overrideDate:null,overrideStartAt:null,overrideEndAt:null};
  try {
    await sessions.update({where,data:{overrideDate:new Date("2027-01-07"),overrideStartAt:new Date("2027-01-06T23:00Z"),
      overrideEndAt:new Date("2027-01-07T00:15Z")}});
    expect((await preview()).blocks[0].from).toBe("2027-01-06T23:00:00.000Z");
    await sessions.update({where,data:{overrideDate:null}});
    await expect(preview()).rejects.toThrow("Trainingsinhalt");
    await sessions.update({where,data:{...reset,overrideDate:new Date("2027-01-07")}});
    await expect(preview()).rejects.toThrow("Trainingsinhalt");
    await sessions.update({where,data:{overrideDate:new Date("2027-06-30"),overrideStartAt:new Date("2027-06-30T21:00Z"),
      overrideEndAt:new Date("2027-06-30T22:15Z")}});
    await expect(preview()).rejects.toThrow("Trainingsinhalt");
  } finally {
    await sessions.update({where,data:reset});
  }
});
it("drops a copied session when its source series no longer covers the recurrence",async()=>{
  const series=fixture.db.trainingSeries,where={id:"series"};
  try {
    await series.update({where,data:{validUntil:new Date("2027-01-05")}});
    await expect(preview()).rejects.toThrow("Trainingsinhalt");
    await series.update({where,data:{validUntil:new Date("2027-01-06")}});
    expect((await preview()).remainingMinutes).toBe(0);
    await series.update({where,data:{planningStage:"DRAFT"}});
    await expect(preview()).rejects.toThrow("Trainingsinhalt");
  } finally {
    await series.update({where,data:{validUntil:null,planningStage:"APPROVED"}});
  }
});
it("copies only the approved elapsed minutes through both Zurich clock changes",async()=>{
  const reusable=(await preview()).reusable;
  for(const day of ["2026-10-25","2027-03-28"]){
    const start=new Date(day+"T00:30:00Z");
    const end=new Date(+start+75*60000);
    await fixture.db.trainingSession.update({where:{id:"next"},data:{
      overrideDate:new Date(day),overrideStartAt:start,overrideEndAt:end}});
    const copy=await preview("next",library,reusable);
    expect(copy.remainingMinutes).toBe(0);
    expect(copy.blocks[0].from).toBe(start.toISOString());
    expect(copy.blocks.at(-1)?.until).toBe(end.toISOString());
    expect(copy.reusable).toEqual(reusable);
    expect(JSON.stringify(copy)).not.toContain("PRIVATE");
    await fixture.db.trainingSession.update({where:{id:"next"},data:{overrideEndAt:new Date(+end-1)}});
    await expect(preview("next",library,reusable)).rejects.toThrow("länger");
  }
});

it("shows elapsed minutes, coaching cues and spare time without leaking source fields", async () => {
  const target = { teamId, teamSeasonId, sessionId:"first" };
  const view = async (blocks = sequence, drills = library) =>
    renderToStaticMarkup(await TrainingPitchPlan({ target, library:drills, sequence:blocks }));
  const full = await view();
  expect(full.match(/<li /g)).toHaveLength(10);
  for (const label of ["10 Übungen", "75 Min.", "0–10 Min.", "70–75 Min.", "Station 9", "7–9 Jahre", "Ball", "Blick heben"]) {
    expect(full).toContain(label);
  }
  expect(full).not.toMatch(/PRIVATE|station-0|cw06|noch frei|@test|checkbox/i);
  const short = await view(sequence.slice(0,1), [{...library[0], title:"<Wurf>", equipment:[], points:[]}]);
  expect(short).toContain("1 Übung");
  expect(short).toContain("65 Min. noch frei");
  expect(short).toContain("&lt;Wurf&gt;");
  expect(short).not.toMatch(/Material|Coachingpunkte/);
  session.mockResolvedValueOnce({user:{...account,activeMembershipId:"stale"}});
  await expect(view()).rejects.toThrow("Trainingsinhalt");
  await expect(view(sequence, [{...library[0],approved:false}])).rejects.toThrow("Trainingsinhalt");
});

it("denies stale and substituted identities, cancelled sessions and lost trainer allocations",async()=>{
  for(const stale of [{activeTenantId:"other"},{activeMembershipId:"other"},{isImpersonating:true}]){
    session.mockResolvedValueOnce({user:{...account,...stale}});
    await expect(preview()).rejects.toThrow();
  }
  const db=fixture.db;
  await db.trainingSession.update({where:{id:"next"},data:{status:"CANCELLED"}});
  await expect(preview("next")).rejects.toThrow();
  await db.trainerTeamMember.updateMany({where:{teamSeasonId},data:{status:"INACTIVE"}});
  await expect(preview()).rejects.toThrow();
});
