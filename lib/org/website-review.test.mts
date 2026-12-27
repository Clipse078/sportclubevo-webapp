import {beforeEach,expect,test,vi} from "vitest";
import {PERMISSIONS} from "@/lib/permissions/permissions";

const m=vi.hoisted(()=>({
  club:vi.fn(),session:vi.fn(),tenant:vi.fn(),permissions:vi.fn(),account:vi.fn(),
  active:vi.fn(),entries:vi.fn(),seasons:vi.fn(),units:vi.fn(),teams:vi.fn(),review:vi.fn()
}));
vi.mock("server-only",()=>({}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("denied")}}));
vi.mock("@/lib/tenants/active-tenant",()=>({requireActiveTenantId:m.tenant}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:m.session}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:m.permissions}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  tenant:{findUnique:m.club},season:{findMany:m.seasons},user:{findFirst:m.account},orgUnit:{findMany:m.units},teamSeason:{findMany:m.teams,findFirst:m.active},auditLog:{findMany:m.entries},$queryRaw:m.review
}}));
import {activeRootedOrgUnitWhere} from "./active-unit-tree";
import {seasonPlacementSelect} from "./season-placement-privacy";
import {assignmentHistory} from "./assignment-history";
import {reviewAccess,reviewContext,source,suggestSeason,reviewTimeline} from "./website-review";

const grants=[PERMISSIONS.ORG_MANAGE,PERMISSIONS.TEAMS_VIEW,PERMISSIONS.WEBSITE_MANAGE];
beforeEach(()=>{
  vi.resetAllMocks();
  m.tenant.mockResolvedValue("club");
  m.session.mockResolvedValue({user:{id:"editor"}});
  m.permissions.mockResolvedValue({tenant:grants});
  m.account.mockResolvedValue({id:"editor"});
  m.units.mockResolvedValue([]);
  m.teams.mockResolvedValue([]);
  m.review.mockResolvedValue([]);
});

test("website reviewers require an active tenant account and all explicit tenant grants",async()=>{
  for(const user of [{id:"editor",isImpersonating:true},{id:"editor",effectiveUserId:"other"}]){
    m.session.mockResolvedValueOnce({user});
    await expect(reviewContext()).rejects.toThrow("denied");
  }
  for(const key of grants){
    m.permissions.mockResolvedValueOnce({tenant:grants.filter(k=>k!==key),platform:grants});
    await expect(reviewContext()).rejects.toThrow("denied");
  }
  expect(m.account).not.toHaveBeenCalled();
  m.account.mockResolvedValueOnce(null);
  await expect(reviewContext()).rejects.toThrow("denied");
  expect(m.units).not.toHaveBeenCalled();
  expect(m.teams).not.toHaveBeenCalled();
  expect(m.review).not.toHaveBeenCalled();
  expect(await reviewContext()).toEqual({tenant:"club",actor:"editor"});
  const {where}=m.account.mock.calls[0][0];
  expect(where).toMatchObject({id:"editor",isActive:true,
    tenantMemberships:{some:{tenantId:"club",isActive:true,tenant:{status:"ACTIVE"}}}});
  expect(where.userPermissionOverrides.none).toMatchObject({tenantId:"club",effect:"DENY",
    permission:{scope:"TENANT",key:{in:grants}}});
  expect(where.AND).toHaveLength(grants.length);
  for(const key of grants){
    expect(where.AND).toContainEqual({userRoles:{some:{
      tenantId:"club",orgUnitId:null,scopeMode:null,role:{tenantId:"club",scope:"TENANT",isArchived:false,isTemplate:false,
        rolePermissions:{some:{permission:{scope:"TENANT",key}}}}
    }}});
  }
});

test("website review does not grant seasonal team mutations",async()=>{
  expect(await reviewAccess("club",true)).toBe(false);
  expect(m.account).not.toHaveBeenCalled();
  m.permissions.mockResolvedValue({tenant:[...grants,PERMISSIONS.TEAMS_MANAGE]});
  expect(await reviewAccess("club",true)).toBe("editor");
  expect(m.account.mock.calls[0][0].where.AND).toHaveLength(grants.length+1);
});

test("structure uses only active scoped sources, allowlisted fields and latest tenant-season review",async()=>{
  const review={revision:3,approved:false};
  m.review.mockResolvedValueOnce([review]);
  expect(await source("club","season")).toMatchObject({units:[],teams:[],last:review,fresh:false});
  const [units]=m.units.mock.calls[0];
  expect(units.where).toEqual(activeRootedOrgUnitWhere("club"));
  expect(units.select).toEqual({id:true,name:true,parentId:true,updatedAt:true});
  const [teams]=m.teams.mock.calls[0];
  expect(teams.where).toEqual({seasonId:"season",status:"ACTIVE",team:{tenantId:"club",isActive:true,tenant:{status:"ACTIVE"}}});
  expect(teams.select).toEqual({id:true,teamId:true,displayName:true,updatedAt:true,websiteVisible:true,team:{select:{websiteVisible:true,updatedAt:true}},orgUnits:{
    select:{...seasonPlacementSelect,updatedAt:true}
  }});
  const [sql,...bindings]=m.review.mock.calls[0];
  expect(bindings).toEqual(["club","season"]);
  expect(sql.join("?")).toMatch(/WHERE tenant=\? AND season=\? ORDER BY revision DESC LIMIT 1/);
});

test("both seasonal and team visibility are required and the parent stays server-side",async()=>{
  for(const parent of [true,false]){
    for(const seasonal of [true,false]){
      m.teams.mockResolvedValueOnce([{id:"x",displayName:"Fixture",websiteVisible:seasonal,team:{websiteVisible:parent},orgUnits:[]}]);
      expect((await source("club","season")).teams).toEqual([
        {id:"x",displayName:"Fixture",websiteVisible:parent&&seasonal,orgUnits:[]}
      ]);
    }
  }
});

test("a restored opt-in or moved-and-restored primary cannot revive approval",async()=>{
  const stamp=new Date(1000),later=new Date(2000);
  const unit={id:"unit",name:"Club",parentId:null,updatedAt:stamp};
  const other={...unit,id:"other"};
  const team={id:"team",teamId:"original",displayName:"Test",updatedAt:stamp,websiteVisible:true,
    team:{updatedAt:stamp,websiteVisible:true},
    orgUnits:[{orgUnitId:"unit",isPrimary:true,displayOrder:0,updatedAt:stamp,tenantId:"club",orgUnit:{tenantId:"club"}}]};
  m.units.mockResolvedValue([unit,other]);
  m.teams.mockResolvedValue([team]);
  const load=()=>source("club","season");
  const first=await load();
  const selected={units:["unit"],teams:["team"]};
  m.review.mockResolvedValue([{selection:{...selected,sourceVersion:first.version(selected)},approved:true}]);
  expect((await load()).fresh).toBe(true);
  expect(JSON.stringify([first.units,first.teams])).not.toContain("updatedAt");
  team.teamId="different";
  expect((await load()).fresh).toBe(false);
  team.teamId="original";
  expect(JSON.stringify(first.teams)).not.toContain("original");
  other.updatedAt=later;
  expect((await load()).fresh).toBe(true);
  for(const record of [unit,team,team.team,team.orgUnits[0]]){
    record.updatedAt=later;
    expect((await load()).fresh).toBe(false);
    record.updatedAt=stamp;
  }
  m.teams.mockResolvedValue([]);
  expect((await load()).fresh).toBe(false);
  m.review.mockResolvedValue([{selection:selected,approved:true}]);
  expect((await load()).fresh).toBe(false);
});

test("next season suggestion needs prior approval, matching primary and active opt-ins, and a blank target",async()=>{
  const when=new Date(1000);
  const unit={id:"u",parentId:null,name:"Gruppe",updatedAt:when};
  const team={id:"old",teamId:"underlying",displayName:"Junioren",updatedAt:when,websiteVisible:true,
    team:{updatedAt:when,websiteVisible:true},
    orgUnits:[{orgUnitId:"u",isPrimary:true,displayOrder:1,updatedAt:when,tenantId:"club",orgUnit:{tenantId:"club"}}]};
  const copy={...team,id:"new"};
  m.units.mockResolvedValue([unit]);
  m.teams.mockResolvedValue([team]);
  const choice={units:["u"],teams:["old"]};
  const stamp=(await source("club","previous")).version(choice);
  const review={selection:{...choice,sourceVersion:stamp},approved:true,
    snapshot:[{label:"Gruppe",children:[],teams:["Junioren"]}]};
  m.seasons.mockResolvedValue([{id:"previous",startDate:when},{id:"current",startDate:new Date(2000)}]);
  m.review.mockImplementation((_:unknown,t:string,s:string)=>s==="previous"?[review]:[]);
  const propose=()=>suggestSeason("club","editor","previous","current");
  await expect(suggestSeason("other","editor","previous","current")).resolves.toBeNull();
  await expect(suggestSeason("club","other","previous","current")).resolves.toBeNull();
  await expect(suggestSeason("club","editor","current","previous")).resolves.toBeNull();
  const setTeams=(rows:unknown[])=>m.teams.mockImplementation(({where})=>where.seasonId==="previous"?[team]:rows);
  setTeams([copy]);
  const result=await propose();
  expect(result).toEqual({units:["u"],teams:["new"],skipped:0});
  for(const patch of [{teamId:"another"},{displayName:"Neu"},{websiteVisible:false},
    {orgUnits:[]},{orgUnits:[{isPrimary:true,orgUnitId:"other",tenantId:"club",orgUnit:{tenantId:"club"},displayOrder:1}]}]){
    setTeams([{...copy,...patch}]);
    expect(await propose()).toEqual({units:["u"],teams:[],skipped:1});
  }
  setTeams([copy,{...copy,id:"extra"}]);
  expect(await propose()).toBeNull();
  setTeams([copy]);
  review.approved=false;
  expect(await propose()).toBeNull();
  review.approved=true;
  m.review.mockResolvedValue([review]);
  expect(await propose()).toBeNull();
  expect(m.seasons.mock.calls[0][0].where.teamSeasons.some.team).toEqual({tenantId:"club",isActive:true});
});

test("private website history distinguishes withdrawal from draft without returning identities or projections",async()=>{
  const changed=new Date("2026-12-26T00:00:00Z");
  const when=expect.stringContaining("01:00:00");
  const base={changed,zone:"Europe/Zurich",actor:"omit",selection:{sourceVersion:"omit"},snapshot:["omit"]};
  m.review.mockResolvedValueOnce([
    {...base,revision:3,mine:true,withdrawn:true,approved:false},
    {...base,revision:2,mine:false,withdrawn:false,approved:true},
    {...base,revision:1,mine:true,withdrawn:false,approved:false}
  ]);
  expect(await reviewTimeline("club","editor","season")).toEqual([
    {revision:3,changed,when,event:"Freigabe zurückgezogen",author:"Ich"},
    {revision:2,changed,when,event:"Freigabe",author:"Vereinsverwaltung"},
    {revision:1,changed,when,event:"Entwurf",author:"Ich"}
  ]);
  const [query,...values]=m.review.mock.calls[0];
  expect(values).toEqual(["editor","club","season"]);
  expect(query.join("?")).toContain('selection @> \'{"withdrawn":true}\'::jsonb AS withdrawn');
});

test("team history requires a live editor in the selected season, including after the read",async()=>{
  const load=()=>assignmentHistory("club","editor","current","team");
  expect(await load()).toBeNull();
  expect(m.active).not.toHaveBeenCalled();
  m.permissions.mockResolvedValue({tenant:[...grants,PERMISSIONS.TEAMS_MANAGE]});
  expect(await assignmentHistory("other","editor","current","team")).toBeNull();
  expect(await assignmentHistory("club","other","current","team")).toBeNull();
  expect(await assignmentHistory("club","editor","current","")).toBeNull();
  expect(m.active).not.toHaveBeenCalled();
  m.active.mockResolvedValue(null);
  expect(await load()).toBeNull();
  expect(m.active.mock.calls[0][0].where).toEqual({id:"team",seasonId:"current",status:"ACTIVE",team:{tenantId:"club",isActive:true,tenant:{status:"ACTIVE"}}});
  expect(m.entries).not.toHaveBeenCalled();
  m.active.mockResolvedValue({id:"team"});
  m.entries.mockResolvedValue([]);
  m.account.mockResolvedValueOnce({id:"editor"}).mockResolvedValueOnce(null);
  expect(await load()).toBeNull();
  m.active.mockResolvedValueOnce({id:"team"}).mockResolvedValueOnce(null);
  expect(await load()).toBeNull();
  expect(await load()).toEqual([]);
  expect(m.units).not.toHaveBeenCalled();
});

test("team history returns only scoped event labels and dates, no raw audit or people",async()=>{
  m.permissions.mockResolvedValue({tenant:[...grants,PERMISSIONS.TEAMS_MANAGE]});
  m.active.mockResolvedValue({id:"team"});
  m.units.mockResolvedValue([{id:"a",name:"Sport"},{id:"b",name:"Jugend"}]);
  const at="2026-12-20T16:30:00.000Z";
  m.club.mockResolvedValue({timezone:"Europe/Zurich"});
  const when=expect.stringContaining("17:30:00");
  const row={createdAt:new Date(at),actorUserId:"other",metadataJson:{note:"private"}};
  const link={orgUnitId:"a",displayOrder:1,isPrimary:true};
  m.entries.mockResolvedValue([
    {...row,action:"org.primary.order",beforeJson:[link],afterJson:[{...link,displayOrder:5}]},
    {...row,action:"org.primary.set",actorUserId:"editor",beforeJson:[{...link,orgUnitId:"foreign"}],afterJson:[link]},
    {...row,action:"org.secondary.add",beforeJson:[link],afterJson:[link,{...link,orgUnitId:"b",isPrimary:false}]},
    {...row,action:"org.primary.set",beforeJson:null,afterJson:[{},null,"private"]}
  ]);
  expect(await assignmentHistory("club","editor","current","team")).toEqual([
    {at,when,author:"Vereinsverwaltung",event:"Sport · Position 1 → 5"},
    {at,when,author:"Ich",event:"Haupteinheit · Nicht aktive Einheit → Sport"},
    {at,when,author:"Vereinsverwaltung",event:"Zusätzlich zugeordnet · Jugend"},
    {at,when,author:"Vereinsverwaltung",event:"Haupteinheit geändert"}
  ]);
  expect(m.entries.mock.calls[0][0]).toMatchObject({take:20,where:{
    tenantId:"club",moduleKey:"org",entityType:"TeamSeason",entityId:"team",
    metadataJson:{path:["seasonId"],equals:"current"},
    action:{in:["org.primary.set","org.secondary.add","org.primary.order"]}
  }});
  expect(m.units.mock.calls[0][0].where).toEqual(activeRootedOrgUnitWhere("club"));
});

test("comparison is season-bound, uses earlier approvals only, and drops previous private identifiers",async()=>{
  m.review.mockResolvedValueOnce([{revision:6,approved:false,selection:{units:["current"],teams:[]},
    previous:{revision:4,structureChanged:true,units:["old-private"],teams:["removed-team"],snapshot:"not for the editor"}}]);
  const page=await source("club","season");
  expect(page.comparison).toEqual({revision:4,structureChanged:true,units:{added:1,removed:1},teams:{added:0,removed:1}});
  expect(JSON.stringify(page)).not.toMatch(/old-private|removed-team|not for the editor/);
  const sql=m.review.mock.calls[0][0].join("?");
  expect(sql).toContain("p.tenant=current_review.tenant AND p.season=current_review.season");
  expect(sql).toContain("p.approved AND p.revision<current_review.revision");
  expect(sql).toContain("p.snapshot IS DISTINCT FROM current_review.snapshot");
});

test("the same opted-in IDs can have a different approved tree",async()=>{
  const selection={units:["top"],teams:["team"]};
  for(const structureChanged of [true,false]){
    m.review.mockResolvedValueOnce([{revision:3,approved:false,selection,
      previous:{revision:2,structureChanged,...selection,snapshot:[{label:"hidden"}]}}]);
    const page=await source("club","season");
    expect(page.comparison).toEqual({revision:2,structureChanged,
      units:{added:0,removed:0},teams:{added:0,removed:0}});
    expect(JSON.stringify(page)).not.toContain("hidden");
  }
});

test("website approval refuses an otherwise valid primary with a foreign seasonal link without exposing that foreign identity",async()=>{
  const stamp=new Date(1000);
  const unit={id:"unit",name:"Club",parentId:null,updatedAt:stamp};
  const local={orgUnitId:"unit",isPrimary:true,displayOrder:0,updatedAt:stamp,tenantId:"club",orgUnit:{tenantId:"club"}};
  const team={id:"team",teamId:"underlying",displayName:"Test",updatedAt:stamp,websiteVisible:true,
    team:{updatedAt:stamp,websiteVisible:true},orgUnits:[local]};
  const selection={units:["unit"],teams:["team"]};
  m.units.mockResolvedValue([unit]);
  m.teams.mockResolvedValue([team]);
  const version=(await source("club","season")).version(selection);
  expect(version).toBeTruthy();
  m.review.mockResolvedValue([{selection:{...selection,sourceVersion:version},approved:true}]);
  m.teams.mockResolvedValue([{...team,orgUnits:[local,{...local,orgUnitId:"private-other-unit",tenantId:"other",orgUnit:{tenantId:"other"}}]}]);
  const result=await source("club","season");
  expect(result.fresh).toBe(false);
  expect(result.version(selection)).toBeNull();
  expect(result.teams[0].ownershipConflict).toBe(true);
  expect(JSON.stringify(result.teams)).not.toContain("private-other-unit");
});
