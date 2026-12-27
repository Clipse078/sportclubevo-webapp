// Real Prisma on disposable synthetic PostgreSQL. Auth mocked to synthetic
// session identities, no real dashboard invalidation, publication or delivery.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";
import { addClubEventAudienceEntry, listClubEventAudienceEntries, removeClubEventAudienceEntry, replaceClubEventAudiencePerson, resolveClubEventInviteePersonIds } from "../../lib/events/club-event-participation-audience-service";
import { readLiveClubEventAudienceAccess } from "../../lib/events/club-event-participation-audience-access";
import { domainCapabilityReview } from "../../lib/permissions/domain-access-policy";
import { readFreshRecordSources } from "../../lib/permissions/services/effective-permission-resolver";
import { listParticipationSubjectPersonIds } from "../../lib/participation/participation-audience-resolution";
import { buildResolvedEventParticipationAnchorFromKnown, countNotRespondedParticipantsByContextEventId } from "../../lib/participation/batch-not-responded-participation-counts";
import { clubEventTeilnahmeDomainAudienceSource } from "../../lib/events/domain-audience/club-event-domain-audience-source";
import { materializeClubEventParticipationAudienceComponent } from "../../lib/events/domain-audience/club-event-recipient-materialization";
import { evaluateClubEventParticipationOperationalAttention } from "../../lib/events/operational-attention/club-event-participation-attention-source";
import { buildClubEventAudienceCandidateId } from "../../lib/events/domain-audience/club-event-audience-candidates";
import { GET, POST } from "../../app/api/events/[eventId]/participation-audience/route";
import { DELETE } from "../../app/api/events/[eventId]/participation-audience/[entryId]/route";
const m = vi.hoisted(() => ({ db: null, user: {id:"manager",activeTenantId:"club"}, invalidate:vi.fn(async()=>{}), reconcile:vi.fn(), collaboration:vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: async () => ({ user:m.user }) }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return m.db; } }));
vi.mock("@/lib/dashboard/read-model/invalidate-audience", () => ({ notifyPersonalDashboardForClubEventAudience:m.invalidate }));
vi.mock("@/lib/planning/load-club-event-planning-participants", () => ({ ensureClubEventParticipationResponses:m.reconcile }));
vi.mock("@/lib/collaboration/resolve-tenant-key", () => ({ resolveTenantKeyForCollaboration: async () => "club" }));
vi.mock("@/lib/collaboration/club-event/club-event-participation-audience-collaboration", () => ({ appendClubEventParticipationAudienceCollaboration: async (...args) => { await m.collaboration(...args); return {}; } }));
vi.mock("../../lib/events/club-events-service", () => ({ ClubEventNotFoundError: class extends Error {} }));
let fixture, db;
const ctx = eventId => ({params:Promise.resolve({eventId})});
const req = (method="GET",body) => new Request("https://example.invalid", {method,...(body?{body:JSON.stringify(body)}:{})});
const direct = (eventId,personId,actor="manager") => addClubEventAudienceEntry("club",eventId,{kind:"PERSON",personId},actor);
const ts = new Date("2030-02-01T10:00:00Z");
const clubAnchor = eventId => buildResolvedEventParticipationAnchorFromKnown({tenantId:"club",teamId:"",teamSeasonId:"",title:"Synthetic",startAt:ts,participationEvent:{eventKind:"CLUB_EVENT",eventId}});
const matchAnchor = eventId => buildResolvedEventParticipationAnchorFromKnown({tenantId:"club",teamId:"home",teamSeasonId:"season-home",title:"Synthetic",startAt:ts,participationEvent:{eventKind:"MATCH",eventId}});

beforeAll(async () => {
  fixture = await accessDatabase();
  db = m.db = fixture.db;
  await db.tenant.createMany({data:["club","other"].map(id=>({id,key:id,name:id}))});
  await db.user.createMany({data:["manager","reader","unrelated","other-user"].map(id=>({id,email:id+"@example.invalid",passwordHash:"!",firstName:"Synthetic",lastName:id}))});
  await db.tenantMembership.createMany({data:[
    ...["manager","reader","unrelated"].map(userId=>({userId,tenantId:"club"})),
    {userId:"other-user",tenantId:"other"},
  ]});
  await db.permission.createMany({data:[P.EVENTS_VIEW,P.EVENTS_MANAGE].map(key=>({id:key,key,name:key,module:"EVENTS",grantableByAdmin:true}))});
  await db.role.createMany({data:[
    {id:"editor",key:"club_admin__club",name:"Editor",scope:"TENANT",tenantId:"club",isSystem:true},
    {id:"reader-role",key:"reader-role",name:"Reader",scope:"TENANT",tenantId:"club"},
    {id:"foreign-role",key:"foreign-role",name:"Private foreign",scope:"TENANT",tenantId:"other"},
    {id:"template-role",key:"template-role",name:"Template",scope:"TENANT",tenantId:"club",isTemplate:true},
  ]});
  await db.rolePermission.createMany({data:[
    {permissionId:P.EVENTS_VIEW,roleId:"reader-role"},
    {permissionId:P.EVENTS_VIEW,roleId:"editor"},
    {permissionId:P.EVENTS_MANAGE,roleId:"editor"},
  ]});
  await db.userRole.createMany({data:[
    {userId:"manager",roleId:"editor",tenantId:"club"},
    {userId:"reader",roleId:"reader-role",tenantId:"club"},
  ]});
  await db.person.createMany({data:[
    {id:"p1",tenantId:"club"},{id:"p2",tenantId:"club"},{id:"p3",tenantId:"club"},
    {id:"inactive",tenantId:"club",isActive:false},
    {id:"foreign",tenantId:"other"},
  ].map(row=>({...row,firstName:"Synthetic",lastName:row.id}))});
  await db.team.createMany({data:[
    {id:"home",tenantId:"club"},{id:"away",tenantId:"other"},{id:"inactive-team",tenantId:"club",isActive:false},
  ].map(row=>({...row,name:row.id,slug:row.id,category:"JUNIOREN"}))});
  await db.season.create({data:{id:"season",key:"synthetic-2030",name:"2030",startDate:new Date("2030-01-01"),endDate:new Date("2030-12-31"),isActive:true}});
  await db.teamSeason.create({data:{id:"season-home",teamId:"home",seasonId:"season",displayName:"Synthetic Home"}});
  await db.playerSquadMember.createMany({data:[
    {personId:"p1",status:"INJURED"},{personId:"p2",status:"ABSENT"},
    {personId:"p3",status:"INACTIVE"},{personId:"inactive",status:"ACTIVE"},{personId:"foreign",status:"ACTIVE"},
  ].map(row=>({...row,teamSeasonId:"season-home"}))});
  await db.orgUnit.createMany({data:[
    {id:"root",tenantId:"club",key:"root",name:"Root"},
    {id:"foreign-root",tenantId:"other",key:"foreign-root",name:"Private foreign unit"},
    {id:"foreign-branch",tenantId:"club",key:"foreign-branch",name:"Orphan",parentId:"foreign-root"},
  ]});
  await db.event.createMany({data:[
    {id:"a",type:"OTHER",tenantId:"club",participationResponseDueAt:ts},{id:"b",type:"OTHER",tenantId:"club",participationResponseDueAt:ts},
    {id:"stale",type:"OTHER",tenantId:"club",status:"ARCHIVED"},
    {id:"foreign-event",type:"OTHER",tenantId:"other"},
    {id:"match",type:"MATCH",tenantId:"club",teamId:"home",teamSeasonId:"season-home"},
  ].map(row=>({source:"MANUAL",startAt:ts,title:row.id,...row}))});
  // Deliberately malformed historical references to exercise query-level
  // isolation. The new service must never construct these.
  await db.eventParticipationAudienceEntry.createMany({data:[
    {id:"a-valid",eventId:"a",kind:"PERSON",personId:"p1"},
    {id:"a-team",eventId:"a",kind:"TEAM",teamId:"home"},
    {id:"a-bad-person",eventId:"a",kind:"PERSON",personId:"foreign"},
    {id:"a-inactive",eventId:"a",kind:"PERSON",personId:"inactive"},
    {id:"a-bad-team",eventId:"a",kind:"TEAM",teamId:"away"},
    {id:"a-bad-unit",eventId:"a",kind:"ORG_UNIT",orgUnitId:"foreign-branch"},
    {id:"a-bad-role",eventId:"a",kind:"ROLE",roleId:"foreign-role"},
    {id:"a-template",eventId:"a",kind:"ROLE",roleId:"template-role"},
    {id:"b-valid",eventId:"b",kind:"PERSON",personId:"p3"},
    {id:"wrong-parent",eventId:"foreign-event",kind:"PERSON",personId:"p1"},
    {id:"archived-entry",eventId:"stale",kind:"PERSON",personId:"p1"},
  ].map(row=>({...row,tenantId:"club"}))});
});
afterAll(async () => fixture?.close());

test("listed labels, effective invitees, batch count and single count exclude foreign and inactive links", async () => {
  const listed = await listClubEventAudienceEntries("club","a");
  expect(listed.filter(x=>x.referenceId).map(x=>x.id).sort()).toEqual(["a-team","a-valid"]);
  expect(listed.filter(x=>!x.referenceId)).toHaveLength(6);
  expect(listed.filter(x=>!x.referenceId).every(x=>x.label==="—")).toBe(true);
  expect(await listClubEventAudienceEntries("club","foreign-event")).toEqual([]);
  expect((await resolveClubEventInviteePersonIds("club","a")).sort()).toEqual(["p1","p2"]);
  expect(await resolveClubEventInviteePersonIds("club","stale")).toEqual([]);
  expect(await resolveClubEventInviteePersonIds("club","foreign-event")).toEqual([]);
  const anchors = [clubAnchor("a"),clubAnchor("b"),clubAnchor("foreign-event"),matchAnchor("match")];
  const counts = await countNotRespondedParticipantsByContextEventId(anchors);
  expect([...counts.entries()].sort()).toEqual([["a",2],["b",1],["foreign-event",0],["match",2]]);
  for (const anchor of anchors) {
    const ids = await listParticipationSubjectPersonIds({anchor,preset:"NOT_RESPONDED"});
    expect(ids.length).toBe(counts.get(anchor.contextEventId));
  }
  await expect(countNotRespondedParticipantsByContextEventId([clubAnchor("a"),{...clubAnchor("b"),tenantId:"other"}])).rejects.toThrow("MIXED_TENANT");
});

test("current actor, targets and the requested parent must all be valid, and repeated add cannot duplicate", async () => {
  await expect(direct("a","foreign")).rejects.toThrow("INVALID_PERSON");
  await expect(direct("a","inactive")).rejects.toThrow("INVALID_PERSON");
  await expect(addClubEventAudienceEntry("club","a",{kind:"TEAM",teamId:"away"},"manager")).rejects.toThrow("INVALID_TEAM");
  await expect(addClubEventAudienceEntry("club","a",{kind:"ORG_UNIT",orgUnitId:"foreign-branch"},"manager")).rejects.toThrow("INVALID_ORG_UNIT");
  await expect(addClubEventAudienceEntry("club","a",{kind:"ROLE",roleId:"template-role"},"manager")).rejects.toThrow("INVALID_ROLE");
  await expect(direct("a","p3","reader")).rejects.toThrow("AUDIENCE_FORBIDDEN");
  await expect(direct("a","p3","other-user")).rejects.toThrow("AUDIENCE_FORBIDDEN");
  await expect(direct("stale","p2")).rejects.toThrow("EVENT_ARCHIVED");
  await expect(removeClubEventAudienceEntry("club","a","b-valid","manager")).rejects.toThrow("ENTRY_NOT_FOUND");
  expect(await db.eventParticipationAudienceEntry.findUnique({where:{id:"b-valid"}})).not.toBeNull();
  await expect(replaceClubEventAudiencePerson("club","b","foreign","manager")).rejects.toThrow("INVALID_PERSON");
  expect(await db.eventParticipationAudienceEntry.findUnique({where:{id:"b-valid"}})).not.toBeNull();
  await direct("b","p2"); await direct("b","p2");
  const added = await db.eventParticipationAudienceEntry.findMany({where:{eventId:"b",personId:"p2"}});
  expect(added).toHaveLength(1);
  const addAudit = await db.auditLog.findMany({where:{tenantId:"club",entityId:"b",action:"club-event.audience.add"}});
  expect(addAudit).toHaveLength(1);
  expect(addAudit[0]).toMatchObject({actorUserId:"manager",afterJson:{entryId:added[0].id,kind:"PERSON"}});
  expect(JSON.stringify(addAudit[0].afterJson)).not.toContain("p2");
  await removeClubEventAudienceEntry("club","b",added[0].id,"manager");
  expect(await db.eventParticipationAudienceEntry.findUnique({where:{id:added[0].id}})).toBeNull();
  expect(m.invalidate).toHaveBeenLastCalledWith("club","b",[{kind:"PERSON",personId:"p2",teamId:null,orgUnitId:null,roleId:null}]);
  expect(await db.auditLog.findFirst({where:{tenantId:"club",entityId:"b",action:"club-event.audience.remove"}})).toMatchObject({actorUserId:"manager",beforeJson:{entryId:added[0].id},afterJson:{removed:true}});
});

test("route and effective review obey exact membership, explicit denial, and private response policy", async () => {
  const check = async userId => {
    const snapshot = await readFreshRecordSources(db,{tenantId:"club",tenantKey:"club",userId});
    const current = await readLiveClubEventAudienceAccess("club",userId);
    if (snapshot) expect(current).toEqual(domainCapabilityReview(snapshot,snapshot.legacyDomainAdmin).clubEventAudience);
    return current;
  };
  expect(await check("manager")).toEqual({canView:true,canManage:true});
  expect(await check("reader")).toEqual({canView:true,canManage:false});
  expect(await check("unrelated")).toEqual({canView:false,canManage:false});
  m.user={id:"reader",activeTenantId:"club"};
  const view = await GET(req(),ctx("a"));
  expect(view.status).toBe(200); expect(view.headers.get("cache-control")).toBe("private, no-store");
  const projection = await view.json();
  expect(projection.canManage).toBe(false);
  expect(projection.entries.filter(x=>x.referenceId).map(x=>x.id).sort()).toEqual(["a-team","a-valid"]);
  expect((await POST(req("POST",{kind:"PERSON",personId:"p3"}),ctx("a"))).status).toBe(403);
  m.user={id:"manager",activeTenantId:"club"};
  const denial=await db.userPermissionOverride.create({data:{userId:"manager",tenantId:"club",permissionId:P.EVENTS_MANAGE,effect:"DENY"}});
  try {
    expect(await check("manager")).toEqual({canView:true,canManage:false});
    expect((await POST(req("POST",{kind:"PERSON",personId:"p3"}),ctx("a"))).status).toBe(403);
    await expect(direct("a","p3")).rejects.toThrow("AUDIENCE_FORBIDDEN");
  } finally { await db.userPermissionOverride.delete({where:{id:denial.id}}); }
  const wrongParent=await DELETE(req("DELETE"),{params:Promise.resolve({eventId:"a",entryId:"b-valid"})});
  expect(wrongParent.status).toBe(404);
  const invalid=await POST(req("POST",{kind:"PERSON",personId:"foreign"}),ctx("a"));
  expect(invalid.status).toBe(422); expect((await invalid.json()).error).not.toContain("foreign");
  expect(m.reconcile).not.toHaveBeenCalled(); expect(m.collaboration).not.toHaveBeenCalled();
  m.user={id:"manager",activeTenantId:"other"};
  expect((await GET(req(),ctx("foreign-event"))).status).toBe(403);
  m.user={id:"manager",activeTenantId:"club",effectiveUserId:"unrelated"};
  expect((await GET(req(),ctx("a"))).status).toBe(403);
  m.user={id:"manager",activeTenantId:"club"};
  await db.tenantMembership.update({where:{tenantId_userId:{tenantId:"club",userId:"manager"}},data:{isActive:false}});
  try { expect((await GET(req(),ctx("a"))).status).toBe(403); }
  finally { await db.tenantMembership.update({where:{tenantId_userId:{tenantId:"club",userId:"manager"}},data:{isActive:true}}); }
  const created = await POST(req("POST",{kind:"PERSON",personId:"p2"}),ctx("b"));
  expect(created.status).toBe(201);
  expect(created.headers.get("cache-control")).toBe("private, no-store");
  const added = (await created.json()).entries.find(x=>x.referenceId==="p2");
  expect(added).toBeTruthy();
  const reread=await GET(req(),ctx("b"));
  expect((await reread.json()).entries.some(x=>x.id===added.id)).toBe(true);
  const deleted=await DELETE(req("DELETE"),{params:Promise.resolve({eventId:"b",entryId:added.id})});
  expect(deleted.status).toBe(200);
  expect((await deleted.json()).entries.some(x=>x.id===added.id)).toBe(false);
  expect(m.reconcile).toHaveBeenCalledTimes(1);
  expect(m.collaboration).toHaveBeenCalledTimes(2);
});

test("discovery, direct search, materialization and attention counts use the actual active permission snapshot, not stale keys", async () => {
  const caller={tenantId:"club",userId:"reader",permissionKeys:new Set([P.EVENTS_VIEW]),now:new Date("2029-01-01")};
  const query={tenantId:"club",senderUserId:"reader",query:"",limit:20};
  const input={tenantId:"club",senderUserId:"reader",candidateId:buildClubEventAudienceCandidateId({eventId:"a",preset:"NOT_RESPONDED"}),now:caller.now};
  expect(await clubEventTeilnahmeDomainAudienceSource.canDiscover(caller)).toBe(true);
  expect((await clubEventTeilnahmeDomainAudienceSource.searchCandidates(query)).length).toBeGreaterThan(0);
  const component=await materializeClubEventParticipationAudienceComponent(input);
  expect(component.explicit.includePersonIds.sort()).toEqual(["p1","p2"]);
  const attention=await evaluateClubEventParticipationOperationalAttention(caller);
  expect(attention.find(x=>x.contextEntityId==="a")).toMatchObject({count:2,actions:[]});
  const denial=await db.userPermissionOverride.create({data:{userId:"reader",tenantId:"club",permissionId:P.EVENTS_VIEW,effect:"DENY"}});
  try {
    expect(await clubEventTeilnahmeDomainAudienceSource.canDiscover(caller)).toBe(false);
    expect(await clubEventTeilnahmeDomainAudienceSource.searchCandidates(query)).toEqual([]);
    expect(await evaluateClubEventParticipationOperationalAttention(caller)).toEqual([]);
    await expect(materializeClubEventParticipationAudienceComponent(input)).rejects.toThrow("EVENTS_AUDIENCE_VIEW_DENIED");
  } finally { await db.userPermissionOverride.delete({where:{id:denial.id}}); }
  expect(await clubEventTeilnahmeDomainAudienceSource.searchCandidates({...query,senderUserId:"other-user"})).toEqual([]);
});

test("disposable audit writer failure rolls back a new audience entry", async () => {
  // This is an isolated embedded database with synthetic records only.
  await db.$executeRawUnsafe(`ALTER TABLE "AuditLog" ADD CONSTRAINT "test_event_audience_audit_failure" CHECK ("action" <> 'club-event.audience.add' OR "entityId" <> 'a')`);
  try {
    await expect(direct("a","p3")).rejects.toThrow();
    expect(await db.eventParticipationAudienceEntry.findFirst({where:{eventId:"a",personId:"p3"}})).toBeNull();
  } finally {
    await db.$executeRawUnsafe('ALTER TABLE "AuditLog" DROP CONSTRAINT "test_event_audience_audit_failure"');
  }
});

test("a committed audience write cannot return private labels after live read revocation", async () => {
  m.user={id:"manager",activeTenantId:"club"};
  const membership = { tenantId_userId: { tenantId:"club", userId:"manager" } };
  m.collaboration.mockImplementationOnce(async () => {
    await db.tenantMembership.update({where:membership,data:{isActive:false}});
  });
  try {
    const result = await POST(req("POST",{kind:"PERSON",personId:"p2"}),ctx("b"));
    expect(result.status).toBe(403);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(await result.json()).toEqual({error:"Kein Zugriff."});
    expect(await db.eventParticipationAudienceEntry.findFirst({where:{eventId:"b",personId:"p2"}})).not.toBeNull();
  } finally { await db.tenantMembership.update({where:membership,data:{isActive:true}}); }
  const repeated = await POST(req("POST",{kind:"PERSON",personId:"p2"}),ctx("b"));
  expect(repeated.status).toBe(201);
  expect((await repeated.json()).canManage).toBe(true);
  expect(await db.eventParticipationAudienceEntry.count({where:{eventId:"b",personId:"p2"}})).toBe(1);
});
