/** Synthetic fixtures only. Never connect this suite to a hosted database. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";

// Opt-in, network-free migration replay for environments without local PostgreSQL.
// The normal PostgreSQL safety guard remains unchanged. Never fall back to a
// hosted connection after fixture failure.
const memoryMode = process.env.SCE_DISPOSABLE_MEMORY_TEST === "1";
const memoryClient = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db/prisma", async importOriginal => {
  if (process.env.SCE_DISPOSABLE_MEMORY_TEST !== "1") return importOriginal();
  return { get prisma() {
    if (!memoryClient.db) throw Error("Disposable migration fixture not initialized");
    return memoryClient.db;
  } };
});
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>> | undefined;

import { cleanupTestFixtures, createTestTenant, prisma, uniqueSuffix } from "@/lib/roles/__tests__/test-helpers";
import { getPublicTeams, getPublicTeamDetail } from "../public-teams-feed";

vi.mock("server-only",()=>({}));
vi.mock("@/lib/integrations/sfv/standings-resolution",()=>({resolveStandingsForTeamSeason:vi.fn().mockResolvedValue(null)}));
vi.mock("@/lib/teams/team-match-query-service",()=>({listTeamSeasonMatches:vi.fn().mockResolvedValue({upcoming:[],completed:[]})}));
vi.mock("@/lib/teams/team-training-schedule",()=>({getTeamTrainingSchedule:vi.fn().mockResolvedValue([])}));

describe.runIf(memoryMode || process.env.SCE_DISPOSABLE_ORG_TEST==="1")("Public directory and roster: real disposable tenant boundary",()=>{
  let safe=false, a="", b="", team="", teamSeason="", season="", seasonKey="", unit="", foreignUnit="";
  const tenants:string[]=[], teams:string[]=[], units:string[]=[];
  beforeAll(async()=>{
    if (memoryMode) {
      if (process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || process.env.DIRECT_URL) throw Error("Migration fixture requires no external database configuration");
      fixture = await accessMigratedDatabase();
      memoryClient.db = fixture.db;
    } else {
      const url=new URL(process.env.DATABASE_URL??"");
      if(url.hostname!=="127.0.0.1"||url.pathname!=="/sce_disposable_role_test")throw Error("Disposable loopback DB required");
      const [identity]=await prisma.$queryRaw<Array<{db:string;host:string;actor:string}>>`SELECT current_database() db, host(inet_server_addr()) host, current_user actor`;
      if(identity?.db!=="sce_disposable_role_test"||identity.host!=="127.0.0.1"||identity.actor!=="sce_test")throw Error("Disposable identity mismatch");
    }
    safe=true;
    a=(await createTestTenant("public-a")).id;tenants.push(a);
    b=(await createTestTenant("public-b")).id;tenants.push(b);
    const created=await prisma.season.create({data:{key:"test-"+uniqueSuffix(),name:"Synthetic season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
    season=created.id;seasonKey=created.key;
    team=(await prisma.team.create({data:{tenantId:a,name:"Synthetic Team",slug:"public-team",category:"JUNIOREN",websiteVisible:true}})).id;teams.push(team);
    teamSeason=(await prisma.teamSeason.create({data:{teamId:team,seasonId:season,displayName:"Synthetic Team",websiteVisible:true,trainingWebsiteVisible:false,showNextTournament:false}})).id;
    unit=(await prisma.orgUnit.create({data:{tenantId:a,key:"public-unit",name:"Synthetic Local Group"}})).id;units.push(unit);
    foreignUnit=(await prisma.orgUnit.create({data:{tenantId:b,key:"other-unit",name:"Synthetic Foreign Private Group"}})).id;units.push(foreignUnit);
    const local=(await prisma.person.create({data:{tenantId:a,firstName:"Fictional",lastName:"Local"}})).id;
    const foreign=(await prisma.person.create({data:{tenantId:b,firstName:"Fictional",lastName:"Foreign"}})).id;
    const inactive=(await prisma.person.create({data:{tenantId:a,firstName:"Fictional",lastName:"Inactive",isActive:false}})).id;
    const optedOut=(await prisma.person.create({data:{tenantId:a,firstName:"Fictional",lastName:"OptedOut"}})).id;
    for(const personId of [local,foreign,inactive,optedOut]){
      await prisma.playerSquadMember.create({data:{teamSeasonId:teamSeason,personId,isWebsiteVisible:personId!==optedOut}});
      await prisma.trainerTeamMember.create({data:{teamSeasonId:teamSeason,personId,isWebsiteVisible:personId!==optedOut}});
    }
    await prisma.teamSeasonOrgUnit.create({data:{tenantId:a,teamSeasonId:teamSeason,orgUnitId:unit,isPrimary:true}});
  },memoryMode ? 90000 : 30000);
  afterAll(async()=>{
    if(memoryMode){await fixture?.close();memoryClient.db=null;return;}
    if(!safe)return;
    if(teams.length)await prisma.team.deleteMany({where:{id:{in:teams}}});
    if(units.length)await prisma.orgUnit.deleteMany({where:{id:{in:units}}});
    if(season)await prisma.season.delete({where:{id:season}});
    await cleanupTestFixtures({tenantIds:tenants,userIds:[]});
    await prisma.$disconnect();
  },30000);
  const list=()=>getPublicTeams({tenantId:a,seasonKey});
  const detail=()=>getPublicTeamDetail({tenantId:a,slug:"public-team",seasonKey});
  it("scopes public members to same-tenant active opt-in rows; no foreign data",async()=>{
    const directory=await list();
    expect(directory).toHaveLength(1);
    expect(directory[0].orgUnit?.id).toBe(unit);
    const data=await detail();
    expect(data?.squad.map(p=>p.lastName)).toEqual(["Local"]);
    expect(data?.trainers.map(p=>p.lastName)).toEqual(["Local"]);
    expect(await getPublicTeams({tenantId:b,seasonKey})).toEqual([]);
    expect(await getPublicTeamDetail({tenantId:b,slug:"public-team",seasonKey})).toBeNull();
  });
  it("secondary foreign relationship, archived parent and opt-out fail closed",async()=>{
    const corrupt=await prisma.teamSeasonOrgUnit.create({data:{tenantId:a,teamSeasonId:teamSeason,orgUnitId:foreignUnit,isPrimary:false}});
    try {
      const [group]=await list();
      expect(group.orgUnit).toBeNull();
      expect(JSON.stringify(group)).not.toContain("Synthetic Foreign Private Group");
    } finally {await prisma.teamSeasonOrgUnit.delete({where:{id:corrupt.id}});}
    await prisma.orgUnit.update({where:{id:unit},data:{parentId:foreignUnit}});
    try {expect((await list())[0].orgUnit).toBeNull();}
    finally {await prisma.orgUnit.update({where:{id:unit},data:{parentId:null}});}
    await prisma.teamSeason.update({where:{id:teamSeason},data:{websiteVisible:false}});
    try {expect(await list()).toEqual([]);expect(await detail()).toBeNull();}
    finally {await prisma.teamSeason.update({where:{id:teamSeason},data:{websiteVisible:true}});}
    await prisma.teamSeason.update({where:{id:teamSeason},data:{status:"ARCHIVED"}});
    try {expect(await list()).toEqual([]);expect(await detail()).toBeNull();}
    finally {await prisma.teamSeason.update({where:{id:teamSeason},data:{status:"ACTIVE"}});}
  });
});
