import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { HomeMatchSummary } from "@/components/admin/matchday/HomeMatchReadiness";
import { planHomeMatchAttention } from "../attention-plan";
import { readHomeMatchReadiness } from "../home-readiness";

const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: session }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));

let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const club = "cw02-home", other = "cw02-other", season = "cw02-season";
const manager = "cw02-operations", coach = "cw02-coach", viewer = "cw02-viewer";
const scope = { teamId:"cw02-a", teamSeasonId:"cw02-ts-a", from:new Date("2027-01-08T00:00:00Z"), until:new Date("2027-01-11T00:00:00Z") };
const base = { tenantId:club, reviewStage:"APPROVED" as const, type:"MATCH" as const, source:"MANUAL" as const, status:"SCHEDULED" as const,
  homeAway:"HOME", title:"Private fixture", startAt:new Date("2027-01-09T12:00:00Z"),
  teamId:scope.teamId, teamSeasonId:scope.teamSeasonId, seasonId:season };
const auth = (id:string) => ({ id, activeTenantId:club, activeMembershipId:id+"-member" });
const read = (input=scope) => readHomeMatchReadiness(fixture.db,input);

beforeAll(async()=>{
  fixture = await accessMigratedDatabase();
  const db = fixture.db;
  await db.tenant.createMany({data:[club,other].map(id=>({id,key:id,name:id}))});
  await db.season.create({data:{id:season,key:season,name:season,isActive:true,startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  const grants = [P.EVENTS_VIEW,P.TEAMS_VIEW,P.EVENTS_MANAGE,P.PEOPLE_VIEW,P.FACILITIES_VIEW,P.USERS_MANAGE_MEMBERSHIPS,P.COMMUNICATION_TEAM_VIEW];
  const permissions = await Promise.all(grants.map(key=>db.permission.upsert({where:{key},update:{},
    create:{key,name:key,module:"TEAMS",scope:"TENANT",grantableByAdmin:true}})));
  for(const id of [manager,coach,viewer]){
    await db.user.create({data:{id,email:id+"@test.invalid",firstName:"Private",lastName:"Actor",passwordHash:"unused"}});
    await db.tenantMembership.create({data:{id:id+"-member",userId:id,tenantId:club}});
    const role=await db.role.create({data:{tenantId:club,scope:"TENANT",name:id,key:id}});
    await db.rolePermission.createMany({data:permissions.slice(0,id===manager?grants.length:2).map(p=>({roleId:role.id,permissionId:p.id}))});
    await db.userRole.create({data:{tenantId:club,userId:id,roleId:role.id}});
  }
  for (const suffix of ["a","b"]) {
    const id="cw02-"+suffix;
    await db.team.create({data:{id,name:id,slug:id,tenantId:club,category:"JUNIOREN"}});
    await db.teamSeason.create({data:{id:"cw02-ts-"+suffix,teamId:id,seasonId:season,displayName:id}});
  }
  for(const id of [coach,"player","other-player","retired"]){
    await db.person.create({data:{id,tenantId:club,firstName:"Private",lastName:id,userId:id===coach?id:null,isActive:id!=="retired",isPlayer:id!==coach}});
  }
  await db.trainerTeamMember.create({data:{personId:coach,teamSeasonId:scope.teamSeasonId}});
  await db.playerSquadMember.createMany({data:["player","other-player","retired"].map(personId=>({personId,teamSeasonId:scope.teamSeasonId}))});
  await db.event.createMany({data:[
    {...base,id:"home",pitchCode:"A"}, {...base,id:"missing",teamSeasonId:null},
    {...base,id:"text",pitchCode:"A"},
    {...base,id:"midnight",source:"CLUBCORNER_FVNWS",startAt:new Date("2027-01-09T23:00:00Z")},
    {...base,id:"wrong-team",teamSeasonId:"cw02-ts-b"}, {...base,id:"away",homeAway:"AWAY"},
    {...base,id:"cancelled",status:"CANCELLED"}, {...base,id:"foreign",tenantId:other},
    {...base,id:"ambiguous",seasonId:null,teamSeasonId:null}, {...base,id:"too-late",startAt:scope.until},
  ]});
  await db.facility.create({data:{id:"ground",tenantId:club,name:"Ground"}});
  await db.facilityResource.create({data:{id:"pitch",tenantId:club,facilityId:"ground",name:"Pitch",type:"FULL_PITCH",code:"A"}});
  await db.eventFacilityAllocation.create({data:{eventId:"home",tenantId:club,facilityResourceId:"pitch"}});
  await db.matchSquad.create({data:{id:"squad",eventId:"home",tenantId:club,teamSeasonId:scope.teamSeasonId}});
  await db.matchSquadMember.createMany({data:["player","retired"].map(personId=>({personId,matchSquadId:"squad"}))});
  await db.participationResponse.createMany({data:["player","retired","other-player"].map(personId=>({
    tenantId:club,personId,eventKind:"MATCH" as const,eventId:"home",teamSeasonId:scope.teamSeasonId,status:"YES" as const,
  }))});
},120000);
afterAll(async()=>{await fixture?.close();});
beforeEach(()=>{session.mockReset().mockResolvedValue({user:auth(manager)});});

function afterSnapshot(change: () => Promise<void>) {
  const { db } = fixture;
  return new Proxy(db, {
    get(target, key) {
      if (key !== "$transaction") return Reflect.get(target, key);
      return async (...args: Parameters<typeof db.$transaction>) => {
        const result = await db.$transaction(...args);
        await change();
        return result;
      };
    },
  });
}

it.each([P.EVENTS_VIEW, P.TEAMS_VIEW, P.EVENTS_MANAGE, P.PEOPLE_VIEW, P.FACILITIES_VIEW, P.USERS_MANAGE_MEMBERSHIPS, P.COMMUNICATION_TEAM_VIEW])("withholds the snapshot when %s is denied before disclosure", async key => {
  const { db } = fixture;
  const permission = await db.permission.findUniqueOrThrow({ where: { key } });
  let denialId: string | undefined;
  const client = afterSnapshot(async () => {
    const denial = await db.userPermissionOverride.create({
      data: { tenantId: club, userId: manager, permissionId: permission.id, effect: "DENY" },
    });
    denialId = denial.id;
  });
  try {
    await expect(readHomeMatchReadiness(client, scope)).rejects.toThrow("Spielübersicht");
    expect(denialId).toBeDefined();
  } finally {
    if (denialId) await db.userPermissionOverride.delete({ where: { id: denialId } });
  }
});

it("withholds the snapshot when a coach loses the team before disclosure", async () => {
  const { db } = fixture;
  session.mockResolvedValue({ user: auth(coach) });
  const where = { personId: coach, teamSeasonId: scope.teamSeasonId };
  let changed = 0;
  const client = afterSnapshot(async () => {
    changed = (await db.trainerTeamMember.updateMany({ where, data: { status: "INACTIVE" } })).count;
  });
  try {
    await expect(readHomeMatchReadiness(client, scope)).rejects.toThrow("Spielübersicht");
    expect(changed).toBe(1);
  } finally {
    if (changed) await db.trainerTeamMember.updateMany({ where, data: { status: "ACTIVE" } });
  }
});

it("withholds the home readiness if the session membership changes after the snapshot", async () => {
  const { db } = fixture;
  const original = manager + "-member";
  const replacement = original + "-replacement";
  let changed = false;
  // Change only the exact membership after the real transaction completes.
  // The account, tenant and role assignments remain valid.
  const client = afterSnapshot(async () => {
    await db.tenantMembership.update({ where: { id: original }, data: { id: replacement } });
    changed = true;
  });
  try {
    await expect(readHomeMatchReadiness(client, scope)).rejects.toThrow("Spielübersicht");
    expect(changed).toBe(true);
  } finally {
    if (changed) await db.tenantMembership.update({ where: { id: replacement }, data: { id: original } });
  }
  await expect(read()).resolves.toBeDefined();
});

it("reads current home matches only, confirms regular squad replies and omits private fields",async()=>{
  const result=await read();
  expect(result.matches.map(x=>x.eventId)).toEqual(["home","missing","text","midnight"]);
  expect(result.matches[0]).toMatchObject({pitch:"ALLOCATED",coaching:"ASSIGNED_UNCONFIRMED",
    regularSquad:{selected:1,confirmed:1},minimumSquad:"UNKNOWN",referee:"UNKNOWN",kit:"UNKNOWN",travel:"UNKNOWN"});
  expect(result.matches[1]).toMatchObject({pitch:"MISSING",regularSquad:null});
  expect(result.matches[2].pitch).toBe("REVIEW");
  expect(result.matches[3].kickoff).toBeNull();
  expect(JSON.stringify(result)).not.toMatch(/Private|player|test\.invalid|cw02-coach/);
});
it("restricts coaches to current assignments and redacts unavailable evidence",async()=>{
  session.mockResolvedValue({user:auth(coach)});
  const result=await read();
  expect(result.matches[0]).toMatchObject({pitch:"UNKNOWN",coaching:"UNKNOWN",regularSquad:null});
  await expect(read({...scope,teamId:"cw02-b",teamSeasonId:"cw02-ts-b"})).rejects.toThrow();
  session.mockResolvedValue({user:auth(viewer)});
  await expect(read()).rejects.toThrow();
});
it("rejects impersonation, stale membership, wrong tenant and oversized time windows",async()=>{
  for(const extra of [{isImpersonating:true},{effectiveUserId:coach},{activeTenantId:other},{activeMembershipId:"stale"}]){
    session.mockResolvedValueOnce({user:{...auth(manager),...extra}});
    await expect(read()).rejects.toThrow();
  }
  await expect(read({...scope,until:new Date("2027-03-01")})).rejects.toThrow();
});
it("refreshes assignment, pitch and participation when the underlying sources change",async()=>{
  const db=fixture.db;
  await db.facility.update({where:{id:"ground"},data:{status:"INACTIVE"}});
  await db.trainerTeamMember.updateMany({where:{personId:coach},data:{status:"INACTIVE"}});
  await db.participationResponse.updateMany({where:{eventId:"home"},data:{status:"NO"}});
  try {
    expect((await read()).matches[0]).toMatchObject({pitch:"REVIEW",coaching:"MISSING",regularSquad:{selected:1,confirmed:0}});
    session.mockResolvedValueOnce({user:auth(coach)});
    await expect(read()).rejects.toThrow();
  } finally {
    await db.trainerTeamMember.updateMany({where:{personId:coach},data:{status:"ACTIVE"}});
    await db.facility.update({where:{id:"ground"},data:{status:"ACTIVE"}});
    await db.participationResponse.updateMany({where:{eventId:"home"},data:{status:"YES"}});
  }
});
it("redacts participation without communication view, then restores it with fresh authority",async()=>{
  const db=fixture.db;
  const permission=await db.permission.findUniqueOrThrow({where:{key:P.COMMUNICATION_TEAM_VIEW}});
  const denial=await db.userPermissionOverride.create({data:{userId:manager,tenantId:club,permissionId:permission.id,effect:"DENY"}});
  try {
    expect((await read()).matches[0]).toMatchObject({pitch:"ALLOCATED",regularSquad:null});
  } finally {
    await db.userPermissionOverride.delete({where:{id:denial.id}});
  }
  expect((await read()).matches[0].regularSquad).toEqual({selected:1,confirmed:1});
});
it("renders only the authorised weekend, retains unknown times and flags T−24h inclusively", async () => {
  const weekendAt = new Date("2027-01-08T12:00:00Z");
  const input = { teamId: scope.teamId, teamSeasonId: scope.teamSeasonId, weekendAt };
  const board = await readHomeMatchReadiness(fixture.db, input);
  const html = (now: Date) => renderToStaticMarkup(createElement(HomeMatchSummary, { board, now }));
  expect(html(weekendAt)).toContain("13:00");
  expect(html(weekendAt)).toContain("Anspielzeit offen");
  expect(html(weekendAt)).toContain("1 von 1 zugesagt");
  expect(html(weekendAt).match(/höchstens 24 Stunden/g)).toHaveLength(2);
  expect(html(new Date(+weekendAt - 1))).not.toContain("höchstens");
  expect(html(base.startAt)).not.toMatch(/höchstens|Private|cw02-|00:00/);
  session.mockResolvedValueOnce({user:auth(coach)});
  const limited = await readHomeMatchReadiness(fixture.db, input);
  const coachHtml = renderToStaticMarkup(createElement(HomeMatchSummary, { board: limited, now: weekendAt }));
  expect(coachHtml).not.toMatch(/Zuteilung|Zusage|zugesagt|höchstens|cw02-|Vorschlag|Frist|<time/);
  expect(coachHtml).toContain("Keine Angabe");
});

it("matches the participation roster on injury, absence, archive and loss of player status",async()=>{
  const db=fixture.db;
  const where={teamSeasonId:scope.teamSeasonId,personId:"player"};
  try {
    for (const status of ["INJURED","ABSENT","ARCHIVED","INACTIVE"] as const) {
      await db.playerSquadMember.updateMany({where,data:{status}});
      const count=status==="INJURED" || status==="ABSENT" ? 1 : 0;
      expect((await read()).matches[0].regularSquad).toEqual({selected:count,confirmed:count});
    }
    await db.playerSquadMember.updateMany({where,data:{status:"ACTIVE"}});
    await db.person.update({where:{id:"player"},data:{isPlayer:false}});
    expect((await read()).matches[0].regularSquad).toEqual({selected:0,confirmed:0});
  } finally {
    await db.person.update({where:{id:"player"},data:{isPlayer:true}});
    await db.playerSquadMember.updateMany({where,data:{status:"ACTIVE"}});
  }
});

it("limits deadline suggestions to current visible exceptions and keeps unknown kickoff open",async()=>{
  const now = new Date("2027-01-08T12:00:00Z");
  const board = await read();
  const html = (row:typeof board.matches[number],at=now) => renderToStaticMarkup(
    createElement(HomeMatchSummary,{board:{...board,matches:[row]},now:at}));
  const row = board.matches.find(m=>m.eventId==="missing")!;
  const missing = {...row,coaching:"MISSING" as const};
  expect(html(missing)).toContain("Vorschlag: Spielbetrieb");
  expect(html(missing)).toContain("Vorschlag: Teamkoordination");
  expect(html(missing).match(/dateTime="2027-01-08T12:00:00.000Z"/gi)).toHaveLength(2);
  expect(html(missing)).toContain("Prüfen bis");
  expect(html(missing,new Date(+now+1))).toContain("Überfällig seit");
  expect(html(missing,base.startAt)).not.toContain("Vorschlag");
  expect(html({...missing,kickoff:null})).toContain("Frist offen");
  expect(html({...missing,kickoff:null})).not.toContain("<time");
  expect(html({...missing,pitch:"REVIEW",coaching:"UNKNOWN"})).toContain("Vorschlag: Spielbetrieb");
  expect(html({...missing,pitch:"UNKNOWN",coaching:"UNKNOWN"})).not.toMatch(/Vorschlag|Frist|<time/);
  expect(html({...row,pitch:"ALLOCATED",coaching:"ASSIGNED_UNCONFIRMED"})).not.toContain("Vorschlag");
});

it("keeps visible reminders and linked pitch deadlines aligned after a fixture move",async()=>{
  const eventId="missing",where={id:eventId};
  const first=await read();
  const original=planHomeMatchAttention(first,[],scope.from).find(row=>row.eventId===eventId)!;
  const dueAt=new Date(original.proposedDueAt);
  const links=[{tenantId:club,teamSeasonId:scope.teamSeasonId,eventId,issue:"pitch-allocation" as const,
    open:true,taskId:"pitch-task",dueAt,lastPlannedDueAt:dueAt}];
  const changes=(board:typeof first)=>planHomeMatchAttention(board,links,scope.from).filter(row=>row.eventId===eventId);
  try{
    await fixture.db.event.update({where,data:{startAt:new Date("2027-01-10T14:00:00Z")}});
    const next=await read();
    const html=renderToStaticMarkup(createElement(HomeMatchSummary,{board:next,now:scope.from}));
    expect(html).toContain("2027-01-09T14:00:00.000Z");
    expect(changes(next)).toMatchObject([{action:"RESCHEDULE",taskId:"pitch-task",
      attentionId:original.attentionId,proposedDueAt:"2027-01-09T14:00:00.000Z"}]);
    session.mockResolvedValueOnce({user:auth(coach)});
    expect(changes(await read())).toEqual([]);
    await fixture.db.event.update({where,data:{reviewStage:"DRAFT"}});
    expect(changes(await read())).toEqual([]);
  }finally{
    await fixture.db.event.update({where,data:{startAt:base.startAt,reviewStage:"APPROVED"}});
  }
});

it("filters before the 32-match limit for assigned coaches, operations and team managers", async () => {
  const { db } = fixture;
  const friday = { ...scope, from: new Date("2027-01-15T00:00:00Z"), until: new Date("2027-01-16T00:00:00Z") };
  const stages = ["DRAFT", "SUBMITTED", "REJECTED"] as const;
  await db.event.createMany({ data: Array.from({ length: 33 }, (_, i) => ({
    ...base, id: "hidden-" + i, reviewStage: stages[i % 3], startAt: new Date(Date.UTC(2027, 0, 15, 7, 10 * i)),
  })) });
  await db.event.createMany({ data: [
    { ...base, id: "fri-approved", startAt: new Date("2027-01-15T14:00:00Z") },
    { ...base, id: "fri-published", reviewStage: "PUBLISHED", startAt: new Date("2027-01-15T16:00:00Z") },
  ] });
  const teamManager = "cw02-teams-only";
  await db.user.create({ data: { id: teamManager, email: teamManager + "@test.invalid",
    firstName: "Synthetic", lastName: "Manager", passwordHash: "unused" } });
  await db.tenantMembership.create({ data: { id: teamManager + "-member", userId: teamManager, tenantId: club } });
  const role = await db.role.create({ data: { key: teamManager, name: teamManager, scope: "TENANT", tenantId: club } });
  const viewerRole = await db.role.findFirstOrThrow({ where: { tenantId: club, key: viewer } });
  await db.userRole.createMany({ data: [viewerRole.id, role.id].map(roleId => ({ roleId, userId: teamManager, tenantId: club })) });
  const grant = await db.permission.upsert({ where: { key: P.TEAMS_MANAGE }, update: {},
    create: { key: P.TEAMS_MANAGE, name: P.TEAMS_MANAGE, module: "TEAMS", scope: "TENANT", grantableByAdmin: true } });
  await db.rolePermission.create({ data: { roleId: role.id, permissionId: grant.id } });
  for (const id of [coach, manager, teamManager]) {
    session.mockResolvedValue({ user: auth(id) });
    const board = await read(friday);
    expect(board.matches.map(m => m.eventId)).toEqual(["fri-approved", "fri-published"]);
    expect(board.truncated).toBe(false);
    const html = renderToStaticMarkup(createElement(HomeMatchSummary, { board, now: scope.from }));
    expect(html.match(/<li /g)).toHaveLength(2);
    expect(html).not.toMatch(/Nur die ersten|hidden-|Private/);
  }
});

it("removes withdrawn dates, suggestions and counts on the next read", async () => {
  const { db } = fixture;
  const sunday = { ...scope, from: new Date("2027-01-17T03:00:00Z"), until: new Date("2027-01-18T00:00:00Z") };
  const render = async () => renderToStaticMarkup(createElement(HomeMatchSummary, {
    board: await read(sunday), now: sunday.from,
  }));
  const empty = await render();
  const id = "sunday-late";
  await db.event.create({ data: { ...base, id, reviewStage: "PUBLISHED", startAt: new Date("2027-01-17T12:00:00Z") } });
  expect(await render()).toContain("Vorschlag");
  await db.event.update({ where: { id }, data: { reviewStage: "REJECTED" } });
  for (const actor of [manager, coach]) {
    session.mockResolvedValue({ user: auth(actor) });
    const html = await render();
    expect(html).toBe(empty);
    expect(html).toContain("keine Heimspiele freigegeben");
    expect(html).not.toMatch(/Vorschlag|<time|<li |höchstens|Nur die ersten/);
  }
});

it("respects live explicit denials even for an otherwise eligible operations user",async()=>{
  const db=fixture.db;
  const permission=await db.permission.findUniqueOrThrow({where:{key:P.EVENTS_VIEW}});
  const denial=await db.userPermissionOverride.create({data:{userId:manager,tenantId:club,permissionId:permission.id,effect:"DENY"}});
  try {
    await expect(read()).rejects.toThrow();
  } finally {
    await db.userPermissionOverride.delete({where:{id:denial.id}});
  }
});

it.each(["withdrawn","moved","cancelled","reassigned"] as const)(
  "withholds a fixture %s while the readiness board is loading", async change => {
    const { db } = fixture;
    const where = {id:"missing"};
    expect((await read()).matches.some(row=>row.eventId==="missing")).toBe(true);
    const client = afterSnapshot(async () => {
      await db.event.update({where,data:
        change==="withdrawn" ? {reviewStage:"DRAFT"} :
        change==="moved" ? {startAt:new Date(+base.startAt+60000)} :
        change==="cancelled" ? {status:"CANCELLED"} : {teamSeasonId:"cw02-ts-b"}});
    });
    try {
      await expect(readHomeMatchReadiness(client,scope)).rejects.toThrow("Spielübersicht");
      const fresh=await read();
      const match=fresh.matches.find(row=>row.eventId==="missing");
      if(change==="moved")expect(match?.kickoff).toBe(new Date(+base.startAt+60000).toISOString());
      else expect(match).toBeUndefined();
    } finally {
      await db.event.update({where,data:{reviewStage:"APPROVED",startAt:base.startAt,status:"SCHEDULED",teamSeasonId:null}});
    }
  },
);

it.each(["pitch-allocation", "trainer-assignment"] as const)(
  "withholds task closure when %s disappears without a fixture edit", async issue => {
    const { db } = fixture;
    const change = async (active: boolean) => {
      if (issue === "pitch-allocation") {
        await db.facility.update({ where: { id: "ground" }, data: { status: active ? "ACTIVE" : "ARCHIVED" } });
      } else {
        await db.person.update({ where: { id: coach }, data: { isActive: active } });
      }
    };
    const action = async () => planHomeMatchAttention(await read(), [{
      issue, tenantId: club, teamSeasonId: scope.teamSeasonId, eventId: "home", taskId: "existing", open: true,
    }], new Date("2027-01-07")).find(item => item.eventId === "home" && item.issue === issue)?.action;
    expect(await action()).toBe("CLOSE");
    try {
      await expect(readHomeMatchReadiness(afterSnapshot(() => change(false)), scope)).rejects.toThrow("Spielübersicht");
      expect(await action()).not.toBe("CLOSE");
    } finally {
      await change(true);
    }
  },
);

it.each(["reply", "roster", "unselected reply"])(
  "publishes only current visible squad counts after a change to %s", async change => {
    const { db } = fixture;
    const update = async (restore: boolean) => {
      if (change === "roster") {
        await db.playerSquadMember.updateMany({ where: { teamSeasonId: scope.teamSeasonId, personId: "player" },
          data: { status: restore ? "ACTIVE" : "ARCHIVED" } });
      } else {
        await db.participationResponse.updateMany({
          where: { tenantId: club, teamSeasonId: scope.teamSeasonId, eventId: "home",
            personId: change === "reply" ? "player" : "other-player" },
          data: { status: restore ? "YES" : "NO" },
        });
      }
    };
    try {
      const result = readHomeMatchReadiness(afterSnapshot(() => update(false)), scope);
      if (change === "unselected reply") {
        expect((await result).matches[0].regularSquad).toEqual({ selected: 1, confirmed: 1 });
      } else {
        await expect(result).rejects.toThrow("Spielübersicht");
        expect((await read()).matches[0].regularSquad).toEqual({ selected: change === "reply" ? 1 : 0, confirmed: 0 });
      }
    } finally {
      await update(true);
    }
  },
);
