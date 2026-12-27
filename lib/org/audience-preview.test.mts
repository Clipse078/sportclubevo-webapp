import {beforeEach,expect,test,vi} from "vitest";
import {PERMISSIONS} from "@/lib/permissions/permissions";
const m=vi.hoisted(()=>({
  session:vi.fn(),tenant:vi.fn(),permissions:vi.fn(),account:vi.fn(),count:vi.fn(),
  recipients:vi.fn(),memberships:vi.fn(),teams:vi.fn(),season:vi.fn()
}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/tenants/active-tenant",()=>({requireActiveTenantId:m.tenant}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:m.session}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:m.permissions}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  season:{findFirst:m.season},teamSeason:{findMany:m.teams},user:{findFirst:m.account},orgUnit:{count:m.count},tenantMembership:{findMany:m.memberships}
}}));
vi.mock("@/lib/communication/platform/recipient-resolution/resolve-recipients",()=>({
  resolveCommunicationRecipients:m.recipients
}));
import {previewAudience,previewForSeason} from "./audience-preview";
import { seasonPlacementSelect } from "./season-placement-privacy";
import { activeAudienceUnitWhere } from "@/lib/requirements/requirement-audience-resolvers";
const all=[PERMISSIONS.ORG_VIEW,PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_VIEW,
  PERMISSIONS.COMMUNICATION_CLUB_VIEW,PERMISSIONS.COMMUNICATION_CLUB_SEND];
const preview=(units=["u"],actor="admin")=>{
  const data=new FormData();
  for(const id of units)data.append("units",id);
  return previewAudience("tenant",actor,null,data);
};
beforeEach(()=>{
  vi.resetAllMocks();
  m.tenant.mockResolvedValue("tenant");
  m.session.mockResolvedValue({user:{id:"admin"}});
  m.permissions.mockResolvedValue({tenant:all});
  m.account.mockResolvedValue({id:"admin"});
  m.season.mockResolvedValue({id:"current"});
  m.count.mockResolvedValue(1);
  m.memberships.mockResolvedValue([]);
});
test("denies context changes, inactive accounts, missing grants and impersonation before audience queries",async()=>{
  m.tenant.mockResolvedValueOnce("other");
  expect(await preview()).toBeNull();
  expect(m.session).not.toHaveBeenCalled();
  for(const user of [{id:"admin",isImpersonating:true},{id:"admin",effectiveUserId:"another"}]){
    m.session.mockResolvedValueOnce({user});
    expect(await preview()).toBeNull();
  }
  for(const permission of all){
    m.permissions.mockResolvedValueOnce({tenant:all.filter(x=>x!==permission),platform:all});
    expect(await preview()).toBeNull();
  }
  m.account.mockResolvedValueOnce(null);
  expect(await preview()).toBeNull();
  expect(await preview(["u"],"someone")).toBeNull();
  const where=m.account.mock.calls[0][0].where;
  expect(where.tenantMemberships.some).toEqual({tenantId:"tenant",isActive:true,tenant:{status:"ACTIVE"}});
  expect(where.AND).toHaveLength(4);
  expect(m.count).not.toHaveBeenCalled();
  expect(m.recipients).not.toHaveBeenCalled();
});
test("rejects invalid, inactive or foreign units before resolution, including stale canonical selector failures",async()=>{
  for(const ids of [[],[" "],["a\0b"],Array.from({length:101},(_,i)=>String(i))]){
    expect(await preview(ids)).toBeNull();
  }
  expect(m.count).not.toHaveBeenCalled();
  m.count.mockResolvedValueOnce(0);
  expect(await preview()).toBeNull();
  m.count.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
  expect(await preview()).toBeNull();
  expect(m.recipients).not.toHaveBeenCalled();
});
test("uses canonical app preview with deduplicated selectors and exposes only active totals",async()=>{
  m.recipients.mockImplementation(async(_input,port)=>{
    port.previewRoutes("guardian",true);
    port.previewRoutes("guardian",true);
    port.previewRoutes("guardian",false);
    port.previewRoutes("member",false);
    port.previewRoutes("expired",true);
  });
  m.memberships.mockResolvedValue([{userId:"guardian"},{userId:"member"}]);
  expect(await preview(["u","u"])).toEqual({total:2,viaGuardian:1,units:1});
  expect(m.count.mock.calls[0][0].where).toEqual({id:{in:["u"]},...activeAudienceUnitWhere("tenant")});
  expect(m.recipients).toHaveBeenCalledTimes(1);
  expect(m.recipients.mock.calls[0][0]).toEqual({
    tenantId:"tenant",senderActor:{userId:"admin"},context:{kind:"ORGANISATION",tenantId:"tenant"},
    audience:{composition:"UNION",components:[{structural:{orgUnitIds:["u"]}}]},
    mode:"PREVIEW",category:"CLUB_INFORMATION",channel:"IN_APP"
  });
  expect(m.memberships.mock.calls[0][0]).toEqual({
    where:{tenantId:"tenant",isActive:true,user:{isActive:true},userId:{in:["guardian","member","expired"]}},
    select:{userId:true}
  });
  m.recipients.mockRejectedValueOnce(new Error("unavailable"));
  expect(await preview()).toBeNull();
});

const rosterPreview=()=>{
  const data=new FormData();
  data.set("units","u");data.set("roster","yes");
  data.set("seasonId","forged");data.set("personId","forged");
  return previewForSeason("tenant","admin","current",null,data);
};
const rosterKeys=[...all,PERMISSIONS.TEAMS_VIEW,PERMISSIONS.PEOPLE_VIEW];
const row={orgUnits:[{tenantId:"tenant",orgUnitId:"u",isPrimary:true,displayOrder:0,orgUnit:{tenantId:"tenant"}}],playerSquadMembers:[{personId:"p1"}],
  trainerTeamMembers:[{personId:"p1"},{personId:"p2"}]};
test("seasonal audience uses only scoped primary links and never expands by global team id",async()=>{
  expect(await rosterPreview()).toBeNull();
  expect(m.teams).not.toHaveBeenCalled();
  m.permissions.mockResolvedValue({tenant:rosterKeys});
  m.teams.mockResolvedValue([row,row]);
  m.recipients.mockImplementation(async(_input,port)=>{port.previewRoutes("g",true);port.previewRoutes("g",false)});
  m.memberships.mockResolvedValue([{userId:"g"}]);
  expect(await rosterPreview()).toEqual({units:1,teams:2,total:1,viaGuardian:1});
  expect(m.account.mock.calls[0][0].where.AND).toHaveLength(6);
  const q=m.teams.mock.calls[0][0];
  expect(q.where).toEqual({seasonId:"current",status:"ACTIVE",team:{tenantId:"tenant",isActive:true,tenant:{status:"ACTIVE"}},orgUnits:{some:{
    tenantId:"tenant",isPrimary:true,orgUnitId:{in:["u"]},orgUnit:activeAudienceUnitWhere("tenant")
  }}});
  expect(q.select.playerSquadMembers).toEqual({where:{status:{in:["ACTIVE","INJURED","ABSENT"]},person:{tenantId:"tenant",isActive:true}},select:{personId:true}});
  expect(q.select.trainerTeamMembers).toEqual({where:{status:"ACTIVE",person:{tenantId:"tenant",isActive:true}},select:{personId:true}});
  expect(q.select.orgUnits).toEqual({select:seasonPlacementSelect});
  expect(m.recipients.mock.calls[0][0].audience.components).toEqual([
    {structural:{orgUnitIds:["u"]}},{explicit:{includePersonIds:["p1","p2"]}}
  ]);
});
test("ambiguous assignments, oversize rosters and revoked grants withhold totals",async()=>{
  m.permissions.mockResolvedValue({tenant:rosterKeys});
  m.teams.mockResolvedValueOnce([{...row,orgUnits:[...row.orgUnits,{tenantId:"other",orgUnitId:"v",isPrimary:true,displayOrder:0,orgUnit:{tenantId:"other"}}]}]);
  expect(await rosterPreview()).toBeNull();
  m.teams.mockResolvedValueOnce([{...row,orgUnits:[...row.orgUnits,{tenantId:"tenant",orgUnitId:"v",isPrimary:false,displayOrder:0,orgUnit:{tenantId:"other"}}]}]);
  expect(await rosterPreview()).toBeNull();
  const many=Array.from({length:9501},(_,i)=>({personId:"p"+i}));
  m.teams.mockResolvedValueOnce([{...row,playerSquadMembers:many}]);
  expect(await rosterPreview()).toBeNull();
  expect(m.recipients).not.toHaveBeenCalled();
  m.teams.mockResolvedValue([{...row,playerSquadMembers:many.slice(0,501)}]);
  m.account.mockResolvedValueOnce({id:"admin"}).mockResolvedValueOnce(null);
  expect(await rosterPreview()).toBeNull();
  const parts=m.recipients.mock.calls[0][0].audience.components;
  expect(parts[1].explicit.includePersonIds).toHaveLength(500);
  expect(parts[2].explicit.includePersonIds).toHaveLength(1);
});

test("expired or foreign seasons with no active club team cannot imply a valid empty roster",async()=>{
  m.permissions.mockResolvedValue({tenant:rosterKeys});
  m.season.mockResolvedValue(null);
  expect(await rosterPreview()).toBeNull();
  expect(m.season).toHaveBeenCalledWith({where:{id:"current",teamSeasons:{some:{
    status:"ACTIVE",team:{tenantId:"tenant",isActive:true,tenant:{status:"ACTIVE"}}
  }}},select:{id:true}});
  expect(m.teams).not.toHaveBeenCalled();
  expect(m.recipients).not.toHaveBeenCalled();
});
