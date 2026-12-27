// Synthetic relation-integrity fixture. No hosted database or real profiles.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { NextRequest } from "next/server";
import { accessDatabase } from "./access-memory.mjs";
import { getPersonAssignments, getPersonMemberships, getPersonDirectoryRows, getPersonsForDirectory, getPersonSquadMemberships } from "../../lib/people/queries";
import { PATCH, DELETE } from "../../app/api/people/[id]/assignments/[assignmentId]/route";
import { GET, POST } from "../../app/api/people/[id]/assignments/route";
import { DELETE as deleteSquad } from "../../app/api/people/[id]/squad-memberships/[squadMemberId]/route";
import { DELETE as deleteTrainer } from "../../app/api/people/[id]/trainer-memberships/[trainerMemberId]/route";
import { assignRosterPrimary, readRosterPrimaries } from "../../lib/teams/roster-primary";
import { withPersonRosterPlacements } from "../../lib/people/person-roster-placement";
import { workflowRolePrerequisites } from "../../lib/permissions/workflow-role-prerequisites";
import { runPersonAssignmentMutation } from "../../lib/people/person-assignment-mutations";

const club = "fictional-club", other = "fictional-other";
const fixture = vi.hoisted(() => ({ db: null, audit: vi.fn(), rosterReadKeys: [] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return fixture.db; } }));
vi.mock("@/lib/permissions/require-api-permission", () => ({
  requireApiPermission: async () => ({ ok: true, session: { user: { id: "fictional-actor" } } }),
}));
vi.mock("@/lib/permissions/require-api-any-permission", () => ({
  requireApiAnyPermission: async () => ({ ok: true, session: { user: { id: "fictional-actor" } } }),
}));
vi.mock("@/lib/tenants/active-tenant", () => ({
  requireApiActiveTenantId: async () => ({ ok: true, tenantId: "fictional-club" }),
  requireActiveTenantId: async () => "fictional-club",
}));
vi.mock("@/lib/audit/log-action", () => ({ logAction: fixture.audit }));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: async () => ({user:{id:"fictional-actor"}}) }));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: async () => ({tenant:fixture.rosterReadKeys,platform:[]}),
}));

let memory, db;
const person = "fictional-person";
const foreignPerson = "fictional-foreign-person";
beforeAll(async () => {
  memory = await accessDatabase({primaryMigration:true});
  db = fixture.db = memory.db;
  await db.tenant.createMany({data:[club,other].map(id=>({id,key:id,name:"Testverein"}))});
  await db.user.create({data:{id:"fictional-actor",email:"actor@example.invalid",firstName:"Test",lastName:"Actor",passwordHash:"!",isActive:true}});
  await db.tenantMembership.create({data:{tenantId:club,userId:"fictional-actor"}});
  await db.role.create({data:{id:"fictional-role",tenantId:club,key:"fictional-people-manager",name:"Testrolle",scope:"TENANT"}});
  await db.permission.create({data:{id:"people.manage",key:"people.manage",name:"Test Personen",module:"PEOPLE",scope:"TENANT"}});
  await db.rolePermission.create({data:{roleId:"fictional-role",permissionId:"people.manage"}});
  await db.userRole.create({data:{userId:"fictional-actor",tenantId:club,roleId:"fictional-role"}});
  await db.person.createMany({data:[
    {id:person,tenantId:club,firstName:"Test",lastName:"Eigener"},
    {id:foreignPerson,tenantId:other,firstName:"Test",lastName:"Fremder"},
  ]});
  const units = [{id:"unit-local",tenantId:club},{id:"unit-foreign",tenantId:other},{id:"unit-global",tenantId:null}];
  await db.orgUnit.createMany({data:units.map(x=>({...x,key:x.id,name:x.id}))});
  const teams = [{id:"team-local",tenantId:club},{id:"team-foreign",tenantId:other},{id:"team-global",tenantId:null}];
  await db.team.createMany({data:teams.map(x=>({...x,slug:x.id,name:x.id,category:"JUNIOREN"}))});
  const assignment = (id, fields = {}) => ({id,tenantId:club,personId:person,orgUnitId:"unit-local",functionKey:"SPIELER",...fields});
  await db.personAssignment.createMany({data:[
    assignment("good-local"),
    assignment("good-team",{teamId:"team-local"}),
    assignment("legacy-global",{orgUnitId:"unit-global",teamId:"team-global"}),
    assignment("wrong-unit",{orgUnitId:"unit-foreign"}),
    assignment("wrong-team",{teamId:"team-foreign"}),
    assignment("wrong-row",{tenantId:other}),
    assignment("wrong-person",{personId:foreignPerson}),
  ]});
  await db.personMembership.createMany({data:[
    {id:"membership-local",tenantId:club,personId:person,startsAt:new Date("2026-01-01")},
    {id:"membership-foreign-row",tenantId:other,personId:person,startsAt:new Date("2026-01-01")},
    {id:"membership-foreign-person",tenantId:club,personId:foreignPerson,startsAt:new Date("2026-01-01")},
  ]});
});
afterAll(async()=>memory?.close());

const expected = ["good-local","good-team","legacy-global"].sort();
const ids = rows => rows.map(x=>x.id).sort();

test("detail, API, directory and filters exclude malformed joins without reclassifying legacy globals",async()=>{
  expect(ids(await getPersonAssignments(person,club))).toEqual(expected);
  expect(await getPersonAssignments(person,other)).toEqual([]);
  expect(await getPersonAssignments(foreignPerson,club)).toEqual([]);
  const rows = await getPersonDirectoryRows(club);
  expect(rows).toHaveLength(1);
  expect(ids(rows[0].assignments)).toEqual(expected);
  const filtered = await getPersonsForDirectory(club,{teamId:"team-foreign"});
  expect(filtered).toHaveLength(0);
  const response=await GET(new NextRequest("https://example.invalid/api/people/test/assignments"),{params:Promise.resolve({id:person})});
  expect(response.status).toBe(200);
  expect(ids((await response.json()).assignments)).toEqual(expected);
});

test("membership history requires both row and person's tenant; missing tenant fails closed",async()=>{
  expect(ids(await getPersonMemberships(person,club))).toEqual(["membership-local"]);
  expect(await getPersonMemberships(person,other)).toEqual([]);
  expect(await getPersonMemberships(foreignPerson,club)).toEqual([]);
  await expect(getPersonAssignments(person,"")).rejects.toThrow("Tenant required");
  await expect(getPersonMemberships(person,"")).rejects.toThrow("Tenant required");
});

test("malformed relations cannot be updated or removed by a tenant manager",async()=>{
  for(const [id,pid] of [["wrong-unit",person],["wrong-team",person],["wrong-row",person],["wrong-person",foreignPerson]]){
    const context = {params:Promise.resolve({id:pid,assignmentId:id})};
    const change = new NextRequest("https://example.invalid/api/test",{
      method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({functionKey:"TRAINER"}),
    });
    expect((await PATCH(change,context)).status).toBe(404);
    expect((await DELETE(new NextRequest("https://example.invalid/api/test",{method:"DELETE"}),context)).status).toBe(404);
  }
  expect(await db.personAssignment.count()).toBe(7);
  expect(fixture.audit).not.toHaveBeenCalled();
  expect(await db.auditLog.count()).toBe(0);
});

test("legacy roster removal checks relation and displayed version, commits only matching row and audit",async()=>{
  const season=await db.season.create({data:{id:"fictional-roster-season",key:"fictional-roster-season",name:"Testperiode",startDate:new Date("2026-08-01"),endDate:new Date("2027-06-30"),isActive:true}});
  await db.teamSeason.createMany({data:[
    {id:"fictional-local-roster",teamId:"team-local",seasonId:season.id,displayName:"Fiktiver Kader"},
    {id:"fictional-foreign-roster",teamId:"team-foreign",seasonId:season.id,displayName:"Fremder Kader"},
  ]});
  await db.team.create({data:{id:"fictional-secondary-team",tenantId:club,slug:"fictional-secondary-team",name:"Testzweites Team",category:"JUNIOREN"}});
  await db.teamSeason.create({data:{id:"fictional-secondary-roster",teamId:"fictional-secondary-team",seasonId:season.id,displayName:"Fiktiver Zusatzkader"}});
  await db.person.update({where:{id:person},data:{isPlayer:true}});
  const primary=await db.playerSquadMember.create({data:{id:"fictional-primary-player",personId:person,teamSeasonId:"fictional-local-roster"}});
  const local=await db.playerSquadMember.create({data:{id:"fictional-local-player",personId:person,teamSeasonId:"fictional-secondary-roster"}});
  await db.$transaction(tx=>assignRosterPrimary(tx,{tenantId:club,seasonId:season.id,teamSeasonId:"fictional-local-roster",personId:person}));
  const primaryUpdated=await db.playerSquadMember.findUnique({where:{id:primary.id}});
  await db.playerSquadMember.createMany({data:[
    {id:"fictional-wrong-team-player",personId:person,teamSeasonId:"fictional-foreign-roster"},
    {id:"fictional-wrong-person-player",personId:foreignPerson,teamSeasonId:"fictional-local-roster"},
  ]});
  // Full Prisma + applied additive migration + real live role check, using only
  // a disposable synthetic membership and request-session inputs.
  const rawRoster = await getPersonSquadMemberships(person,club);
  expect(rawRoster.map(row=>row.id).sort()).toEqual([primary.id,local.id].sort());
  expect((await withPersonRosterPlacements(club,person,season.id,rawRoster)).map(row=>row.rosterPlacement)).toEqual([undefined,undefined]);
  const keys = workflowRolePrerequisites.rosterRead.keys;
  fixture.rosterReadKeys = [...keys];
  for (const key of keys) {
    await db.permission.create({data:{id:key,key,name:key,module:"PEOPLE",scope:"TENANT"}});
    await db.rolePermission.create({data:{roleId:"fictional-role",permissionId:key}});
  }
  const labelled = await withPersonRosterPlacements(club,person,season.id,rawRoster);
  expect(Object.fromEntries(labelled.map(row=>[row.id,row.rosterPlacement]))).toEqual({[primary.id]:"primary",[local.id]:"additional"});
  expect((await withPersonRosterPlacements(other,person,season.id,rawRoster)).every(row=>!row.rosterPlacement)).toBe(true);
  const revoked = keys[0];
  await db.rolePermission.deleteMany({where:{roleId:"fictional-role",permissionId:revoked}});
  expect((await withPersonRosterPlacements(club,person,season.id,rawRoster)).every(row=>!row.rosterPlacement)).toBe(true);
  fixture.rosterReadKeys = [];
  const trainer=await db.trainerTeamMember.create({data:{id:"fictional-trainer",personId:person,teamSeasonId:"fictional-local-roster"}});
  const remove=(fn,id,entryId,version,kind)=>fn(
    new NextRequest("https://example.invalid/api/test"+(version?"?version="+encodeURIComponent(version):""),{method:"DELETE"}),
    {params:Promise.resolve({id,[kind]:entryId})},
  );
  expect((await remove(deleteSquad,person,"fictional-wrong-team-player",null,"squadMemberId")).status).toBe(404);
  expect((await remove(deleteSquad,foreignPerson,"fictional-wrong-person-player",null,"squadMemberId")).status).toBe(404);
  expect((await remove(deleteTrainer,person,trainer.id,"2000-01-01T00:00:00.000Z","trainerMemberId")).status).toBe(409);
  const primaryResponse=await remove(deleteSquad,person,primary.id,primaryUpdated.updatedAt.toISOString(),"squadMemberId");
  expect(primaryResponse.status).toBe(409);
  expect((await primaryResponse.json()).error).toContain("Hauptteam");
  expect((await remove(deleteSquad,person,local.id,local.updatedAt.toISOString(),"squadMemberId")).status).toBe(200);
  expect(await db.playerSquadMember.count()).toBe(3);
  expect(await readRosterPrimaries(db,{tenantId:club,seasonId:season.id},[person])).toMatchObject([{teamSeasonId:"fictional-local-roster",available:true}]);
  expect(await db.trainerTeamMember.count()).toBe(1);
  expect(await db.auditLog.findFirst({where:{entityId:local.id}})).toMatchObject({
    tenantId:club,actorUserId:"fictional-actor",action:"squad_membership_removed_from_person_workspace",
  });
  await db.tenantMembership.update({where:{tenantId_userId:{tenantId:club,userId:"fictional-actor"}},data:{isActive:false}});
  try {
    expect((await remove(deleteTrainer,person,trainer.id,trainer.updatedAt.toISOString(),"trainerMemberId")).status).toBe(403);
    expect(await db.trainerTeamMember.count()).toBe(1);
  } finally {
    await db.tenantMembership.update({where:{tenantId_userId:{tenantId:club,userId:"fictional-actor"}},data:{isActive:true}});
  }
  expect((await remove(deleteTrainer,person,trainer.id,trainer.updatedAt.toISOString(),"trainerMemberId")).status).toBe(200);
  expect(await db.auditLog.findFirst({where:{entityId:trainer.id}})).toMatchObject({
    tenantId:club,actorUserId:"fictional-actor",action:"trainer_membership_removed_from_person_workspace",
  });
});

test("assignment creation requires current manage authority, prevents duplicates and commits the audit", async()=>{
  const request=()=>new NextRequest("https://example.invalid/api/test",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({orgUnitId:"unit-local",functionKey:"TRAINER",notes:"Fiktive private Notiz"}),
  });
  const context={params:Promise.resolve({id:person})};
  const res=await POST(request(),context);
  expect(res.status).toBe(201);
  const {assignment}=await res.json();
  const audit=await db.auditLog.findFirst({where:{entityId:assignment.id,action:"assignment_created"}});
  expect(audit).toMatchObject({actorUserId:"fictional-actor",tenantId:club,metadataJson:{outcome:"SUCCESS"}});
  expect(JSON.stringify(audit)).not.toContain("Fiktive private Notiz");
  expect((await POST(request(),context)).status).toBe(409);

  // Stale edit and attempted duplicate reclassification both fail atomically.
  const change=(id, body)=>PATCH(new NextRequest("https://example.invalid/api/test",{
    method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),
  }),{params:Promise.resolve({id:person,assignmentId:id})});
  expect((await change(assignment.id,{functionKey:"PHYSIO",expectedVersion:"2000-01-01T00:00:00.000Z"})).status).toBe(409);
  expect((await change(assignment.id,{functionKey:"SPIELER",expectedVersion:assignment.updatedAt})).status).toBe(409);
  expect((await change(assignment.id,{notes:"Fiktive neue Notiz",expectedVersion:assignment.updatedAt})).status).toBe(200);
  const staleDelete=await DELETE(new NextRequest("https://example.invalid/api/test?version=2000-01-01T00:00:00.000Z",{method:"DELETE"}),{params:Promise.resolve({id:person,assignmentId:assignment.id})});
  expect(staleDelete.status).toBe(409);

  // Exercise real transactional rollback if any part of the mutation fails.
  await expect(runPersonAssignmentMutation(db,{
    tenantId:club,actorUserId:"fictional-actor",effectiveUserId:"fictional-actor",
  },async tx=>{
    await tx.personAssignment.create({data:{id:"rolled-back",tenantId:club,personId:person,orgUnitId:"unit-local",functionKey:"PHYSIO"}});
    throw new Error("synthetic audit failure");
  })).rejects.toThrow("synthetic audit failure");
  expect(await db.personAssignment.findUnique({where:{id:"rolled-back"}})).toBeNull();

  await db.tenantMembership.update({where:{tenantId_userId:{tenantId:club,userId:"fictional-actor"}},data:{isActive:false}});
  expect((await POST(request(),context)).status).toBe(403);
  expect(await db.personAssignment.count({where:{personId:person,functionKey:"TRAINER"}})).toBe(1);
});
