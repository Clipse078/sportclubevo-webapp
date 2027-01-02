import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { previewTrialSessions } from "../trial-session-preview";

const session=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:session}));
vi.mock("@/lib/db/prisma",()=>({prisma:{}}));
let fixture:Awaited<ReturnType<typeof accessMigratedDatabase>>;
const tenantId="trial-club",userId="coordinator",teamSeasonId="trial-team";
const date=(day:number,hour=0)=>new Date(Date.UTC(2090,0,day,hour));
const input={entryId:"queue",teamSeasonId,sessionIds:["two","one"],expiresAt:date(3)};
const user={id:userId,activeTenantId:tenantId,activeMembershipId:"membership"};
const read=(args=input)=>previewTrialSessions(fixture.db,args);

beforeAll(async()=>{
  fixture=await accessMigratedDatabase();
  const db=fixture.db;
  await db.tenant.createMany({data:[tenantId,"other"].map(id=>({id,key:id,name:id}))});
  await db.user.create({data:{id:userId,email:"staff@test.invalid",firstName:"Synthetic",lastName:"Preview",passwordHash:"unused"}});
  await db.tenantMembership.create({data:{id:"membership",tenantId,userId}});
  const role=await db.role.create({data:{key:"trial",name:"Coordinator",scope:"TENANT",tenantId}});
  for(const key of [P.REGISTRATIONS_EDIT,P.TRAININGS_VIEW,P.TEAMS_VIEW]){
    const permission=await db.permission.upsert({where:{key},update:{},create:{key,name:key,module:"TEAMS",scope:"TENANT",grantableByAdmin:true}});
    await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  }
  await db.userRole.create({data:{tenantId,userId,roleId:role.id}});
  await db.season.create({data:{id:"season",key:"trial",name:"Trial",isActive:true,startDate:date(1),endDate:date(31)}});
  for(const id of [teamSeasonId,"other-team"]){
    await db.team.create({data:{id,name:id,slug:id,tenantId,category:"JUNIOREN"}});
    await db.teamSeason.create({data:{id,teamId:id,seasonId:"season",displayName:id}});
    await db.trainingSeries.create({data:{id,tenantId,teamSeasonId:id,title:"Private series",startsAt:"17:00",endsAt:"18:00",
      planningStage:"APPROVED",timezone:"Europe/Zurich"}});
  }
  for(const [id,n] of [["one",10],["two",17],["wrong",24],["foreign",25]] as const){
    await db.trainingSession.create({data:{id,tenantId:id==="foreign"?"other":tenantId,teamSeasonId,
      trainingSeriesId:id==="wrong"?"other-team":teamSeasonId,date:date(n),weekday:"TUESDAY",
      startAt:date(n,16),endAt:date(n,17),timezone:"Europe/Zurich"}});
  }
  await db.registration.create({data:{id:"intake",tenantId,type:"PROBETRAINING",status:"WAITING",firstName:"Private",lastName:"Child",email:"synthetic@test.invalid"}});
  await db.waitingListEntry.create({data:{id:"queue",tenantId,teamSeasonId,registrationId:"intake",scopeType:"TEAM_SEASON",internalNote:"private note"}});
},120000);
afterAll(async()=>{await fixture?.close();});
beforeEach(()=>session.mockReset().mockResolvedValue({user}));

function afterSnapshot(callback: () => Promise<void> | void) {
  const { db } = fixture;
  return new Proxy(db, {
    get(target, key) {
      if (key !== "$transaction") return Reflect.get(target, key);
      return async (...args: Parameters<typeof db.$transaction>) => {
        const result = await db.$transaction(...args);
        await callback();
        return result;
      };
    },
  });
}

it("withholds the trial dates if the session membership changes after the snapshot", async () => {
  const { db } = fixture;
  const original = user.activeMembershipId;
  const replacement = original + "-replacement";
  let changed = false;
  // Change only the exact membership after the real transaction completes.
  // The account, tenant and role assignments remain valid.
  const client = afterSnapshot(async () => {
    await db.tenantMembership.update({ where: { id: original }, data: { id: replacement } });
    changed = true;
  });
  try {
    await expect(previewTrialSessions(client, input)).rejects.toThrow("Probetraining");
    expect(changed).toBe(true);
  } finally {
    if (changed) await db.tenantMembership.update({ where: { id: replacement }, data: { id: original } });
  }
  await expect(read()).resolves.toBeDefined();
});

it("withholds a preview that expires while the snapshot is being read", async () => {
  let completed = false;
  const client = afterSnapshot(() => {
    completed = true;
    vi.setSystemTime(input.expiresAt);
  });
  try {
    await expect(previewTrialSessions(client, input)).rejects.toThrow("Probetraining");
    expect(completed).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});

it("returns two ordered dates without private intake data, seats or queue transitions",async()=>{
  const result=await read();
  expect(result.options.map(o=>o.id)).toEqual(["one","two"]);
  expect(result.reserved).toBe(false);
  expect(JSON.stringify(result)).not.toMatch(/private|intake|queue|test\.invalid|terms|membership/i);
  expect(await fixture.db.waitingListEntry.findUnique({where:{id:"queue"}})).toMatchObject({status:"WAITING",offeredAt:null});
  expect(await fixture.db.person.count()).toBe(0);
});
it("rejects foreign occurrences, cross-team parent series and stale session identity",async()=>{
  for(const id of ["foreign","wrong"])await expect(read({...input,sessionIds:["one",id]})).rejects.toThrow();
  for(const change of [{activeMembershipId:"old"},{activeTenantId:"other"},{isImpersonating:true}]){
    session.mockResolvedValueOnce({user:{...user,...change}});
    await expect(read()).rejects.toThrow();
  }
});
it("honours unpublication and effective moves across season boundaries",async()=>{
  const db=fixture.db;
  await db.trainingSeries.update({where:{id:teamSeasonId},data:{planningStage:"DRAFT"}});
  try{await expect(read()).rejects.toThrow();}finally{
    await db.trainingSeries.update({where:{id:teamSeasonId},data:{planningStage:"APPROVED"}});
  }
  await db.trainingSession.update({where:{id:"two"},data:{overrideDate:date(32),overrideStartAt:date(32,16),overrideEndAt:date(32,17)}});
  try{await expect(read()).rejects.toThrow();}finally{
    await db.trainingSession.update({where:{id:"two"},data:{overrideDate:null,overrideStartAt:null,overrideEndAt:null}});
  }
});
it("requires the published calendar day to agree with the local start after a move",async()=>{
  const sessions=fixture.db.trainingSession, where={id:"two"};
  try {
    // 23:00 UTC on the 17th is already the 18th in Zurich.
    await sessions.update({where,data:{overrideDate:date(18),overrideStartAt:date(17,23),overrideEndAt:date(18,1)}});
    expect((await read()).options[1].day).toBe("2090-01-18");
    await sessions.update({where,data:{overrideDate:date(19)}});
    await expect(read()).rejects.toThrow("Probetraining nicht mehr verfügbar. Bitte Termine und Warteliste prüfen.");
    await sessions.update({where,data:{overrideDate:null}});
    await expect(read()).rejects.toThrow("Probetraining nicht mehr verfügbar. Bitte Termine und Warteliste prüfen.");
    await sessions.update({where,data:{overrideDate:date(18),overrideStartAt:null,overrideEndAt:null}});
    await expect(read()).rejects.toThrow("Probetraining nicht mehr verfügbar. Bitte Termine und Warteliste prüfen.");
  } finally {
    await sessions.update({where,data:{overrideDate:null,overrideStartAt:null,overrideEndAt:null}});
  }
});
it("withholds both dates when the same intake already has another live queue entry", async () => {
  const queue = fixture.db.waitingListEntry;
  // A foreign row must neither suppress our preview nor disclose a second club.
  const duplicate = { registrationId: "intake", scopeType: "TEAM_SEASON" as const, teamSeasonId: "other-team" };
  await queue.create({ data: { ...duplicate, id: "foreign-queue", tenantId: "other", status: "OFFERED" } });
  expect((await read()).options).toHaveLength(2);
  const where = { id: "second-queue" };
  await queue.create({ data: { ...duplicate, ...where, tenantId } });
  try {
    for (const status of ["WAITING", "CONTACTED", "OFFERED"] as const) {
      await queue.update({ where, data: { status } });
      await expect(read()).rejects.toThrow("Probetraining nicht verfügbar.");
    }
    for (const status of ["WITHDRAWN", "PLACED", "REJECTED", "ARCHIVED"] as const) {
      await queue.update({ where, data: { status, resolvedAt: date(2) } });
      expect((await read()).options).toHaveLength(2);
    }
    expect(await queue.findUnique({ where: { id: "queue" } })).toMatchObject({ status: "WAITING", offeredAt: null });
  } finally {
    await queue.update({ where, data: { status: "ARCHIVED", resolvedAt: date(2) } });
  }
});
it("allows a rescheduled session up to local midnight but not a minute beyond the season",async()=>{
  const sessions=fixture.db.trainingSession, where={id:"two"};
  try {
    await sessions.update({where,data:{overrideDate:date(31),overrideStartAt:date(31,22),overrideEndAt:date(31,23)}});
    expect((await read()).options[1].day).toBe("2090-01-31");
    await sessions.update({where,data:{overrideEndAt:new Date(+date(31,23)+60000)}});
    await expect(read()).rejects.toThrow(/Probetraining/);
  } finally {
    await sessions.update({where,data:{overrideDate:null,overrideStartAt:null,overrideEndAt:null}});
  }
});
it("stops on live coordinator denial even if the training view is still granted",async()=>{
  const db=fixture.db;
  const grant=await db.permission.findUniqueOrThrow({where:{key:P.REGISTRATIONS_EDIT}});
  await db.userPermissionOverride.create({data:{tenantId,userId,permissionId:grant.id,effect:"DENY"}});
  await expect(read()).rejects.toThrow("Probetraining nicht verfügbar");
});
