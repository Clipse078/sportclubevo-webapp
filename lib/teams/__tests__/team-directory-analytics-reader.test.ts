import { beforeAll,afterAll,beforeEach,expect,it,vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import type { Prisma } from "@prisma/client";
import { readTeamDirectoryAnalytics } from "../team-directory-analytics-reader";
const mocks=vi.hoisted(()=>({tx:vi.fn(),actor:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:mocks.tx}}));
vi.mock("@/lib/org/roster-access",()=>({rosterActor:mocks.actor}));
let fixture:Awaited<ReturnType<typeof accessDatabase>>;
beforeAll(async()=>{
  fixture=await accessDatabase();
  const {db}=fixture;
  await db.tenant.createMany({data:["a","b"].map(id=>({id,key:id,name:id}))});
  await db.season.createMany({data:["s1","s2"].map(id=>({id,key:id,name:id,startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}))});
  await db.orgUnit.createMany({data:[{id:"unit-a",tenantId:"a",key:"a",name:"Junioren"},{id:"unit-b",tenantId:"b",key:"b",name:"Foreign unit"}]});
  await db.team.createMany({data:[{id:"t1",name:"One",tenantId:"a",slug:"one",category:"JUNIOREN",websiteVisible:true,infoboardVisible:true},{id:"t2",name:"Two",tenantId:"b",slug:"two",category:"JUNIOREN",websiteVisible:true,infoboardVisible:true}]});
  await db.teamSeason.createMany({data:[{id:"ts1",teamId:"t1",seasonId:"s1",displayName:"One",websiteVisible:false},{id:"ts2",teamId:"t1",seasonId:"s2",displayName:"Another season"},{id:"ts3",teamId:"t2",seasonId:"s1",displayName:"Foreign team"}]});
  await db.teamSeasonOrgUnit.createMany({data:[{tenantId:"a",teamSeasonId:"ts1",orgUnitId:"unit-a",isPrimary:true},{tenantId:"b",teamSeasonId:"ts3",orgUnitId:"unit-b",isPrimary:true}]});
  await db.person.createMany({data:["active","absent","injured","inactive","foreign","archived"].map(id=>({id,tenantId:id==="foreign"?"b":"a",firstName:"SECRET",lastName:id,isActive:id!=="inactive"}))});
  await db.playerSquadMember.createMany({data:[
    {teamSeasonId:"ts1",personId:"active",status:"ACTIVE"},{teamSeasonId:"ts1",personId:"absent",status:"ABSENT"},
    {teamSeasonId:"ts1",personId:"injured",status:"INJURED"},{teamSeasonId:"ts1",personId:"inactive",status:"ACTIVE"},
    {teamSeasonId:"ts1",personId:"foreign",status:"ACTIVE"},{teamSeasonId:"ts1",personId:"archived",status:"ARCHIVED"},
    {teamSeasonId:"ts2",personId:"active",status:"ACTIVE"},{teamSeasonId:"ts3",personId:"foreign",status:"ACTIVE"}]});
  await db.teamStaffAssignment.createMany({data:[
    {teamSeasonId:"ts1",personId:"active",role:"TRAINER",updatedBy:"fixture"},{teamSeasonId:"ts1",personId:"active",role:"ASSISTANT",updatedBy:"fixture"},
    {teamSeasonId:"ts1",personId:"foreign",role:"TRAINER",updatedBy:"fixture"},{teamSeasonId:"ts1",personId:"inactive",role:"CARE",updatedBy:"fixture"}]});
  await db.trainerTeamMember.createMany({data:[{teamSeasonId:"ts1",personId:"active",status:"ACTIVE"},{teamSeasonId:"ts1",personId:"absent",status:"INACTIVE"},{teamSeasonId:"ts1",personId:"foreign",status:"ACTIVE"}]});
},45_000);
afterAll(async()=>fixture?.close());
beforeEach(()=>{
  mocks.tx.mockReset().mockImplementation((fn:(tx:Prisma.TransactionClient)=>Promise<unknown>,options)=>fixture.db.$transaction(fn,options));
  mocks.actor.mockReset().mockResolvedValue("admin");
});
it("counts only the selected season, active local people and local teams",async()=>{
  const result=await readTeamDirectoryAnalytics("a","s1");
  expect(result).toMatchObject({ok:true,totals:{teams:1,roster:3,staff:2,trainerAccess:1,website:0,infoboard:1},groups:[{id:"unit-a",teams:1,roster:3}]});
  expect(JSON.stringify(result)).not.toMatch(/SECRET|Foreign|unit-b|ts1/);
  expect(await readTeamDirectoryAnalytics("a","s2")).toMatchObject({ok:true,totals:{teams:1,roster:1,staff:0},unassigned:{teams:1}});
});
it("denies before the query and discards results on live revocation or actor switch",async()=>{
  mocks.actor.mockResolvedValueOnce(null);
  expect(await readTeamDirectoryAnalytics("a","s1")).toBeNull();
  expect(mocks.tx).not.toHaveBeenCalled();
  mocks.actor.mockResolvedValueOnce("admin").mockResolvedValueOnce(null);
  expect(await readTeamDirectoryAnalytics("a","s1")).toBeNull();
  mocks.actor.mockResolvedValueOnce("admin").mockResolvedValueOnce("other");
  expect(await readTeamDirectoryAnalytics("a","s1")).toBeNull();
});
