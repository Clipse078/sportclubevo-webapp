import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "../route";
import { readTeamRegistrationEligibility, teamRegistrationScopeKey } from "@/lib/teams/team-registration-eligibility";
import type { Session } from "next-auth";
const m=vi.hoisted(()=>({
  auth:vi.fn(),rights:vi.fn(),tenant:vi.fn(),org:vi.fn(),season:vi.fn(),team:vi.fn(),external:vi.fn(),competition:vi.fn(),
  loaded:new Set<string>(),
}));
vi.mock("@/lib/permissions/require-api-permission",()=>({requireApiPermission:m.auth}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  tenant:{findUnique:m.tenant},orgUnit:{findMany:m.org},season:{findMany:m.season},
  team:{findMany:m.team},teamExternalMapping:{findMany:m.external},
}}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readFreshRecordSources:m.rights}));
vi.mock("@/lib/competitions/queries",()=>({getEligibleCompetitions:m.competition}));
vi.mock("@/lib/teams/team-registration-service",()=>{m.loaded.add("registration-write");return {};});
vi.mock("@/lib/teams/team-season-service",()=>{m.loaded.add("season-write");return {};});
vi.mock("@/lib/teams/team-season-write",()=>{m.loaded.add("season-mutation");return {};});
const actor={id:"actor",activeTenantId:"tenant-a",activeMembershipId:"membership-a"};
const request=(expected?:string)=>new Request("http://localhost/api/teams/register-eligible-data",{headers:expected===undefined?{}:{"x-sce-team-registration-context":expected}});
const unit={id:"unit-a",name:"Unit",key:"unit-a",type:"TEAM",status:"ACTIVE"};
beforeEach(()=>{
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ok:true,session:{user:actor}});
  m.rights.mockResolvedValue({tenant:["teams.manage","people.view"],denied:new Set()});
  m.tenant.mockResolvedValue({id:actor.activeTenantId,key:"club-a",status:"ACTIVE",sportCategory:"Football",websiteEnabled:true,tenantMemberships:[{id:actor.activeMembershipId}]});
  m.org.mockResolvedValue([
    {...unit,defaultMembershipCategory:{name:"Junior",tenantId:actor.activeTenantId,archivedAt:null}},
    {...unit,id:"unit-b",defaultMembershipCategory:{name:"Foreign private",tenantId:"tenant-b",archivedAt:null}},
    {...unit,id:"unit-c",defaultMembershipCategory:{name:"Archived private",tenantId:actor.activeTenantId,archivedAt:new Date()}},
  ]);
  for(const query of [m.season,m.team,m.external,m.competition])query.mockResolvedValue([]);
});
it("uses one tenant query and one active org-unit query without initialising write services or disclosing foreign/archived category names",async()=>{
  const response=await GET(request());
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({seasons:[],orgUnits:[
    {...unit,defaultMembershipName:"Junior"},
    {...unit,id:"unit-b",defaultMembershipName:null},
    {...unit,id:"unit-c",defaultMembershipName:null},
  ],organisationDefaults:{"unit-a":"Junior","unit-b":null,"unit-c":null},sportLabel:"Football",tenantConfig:{websiteEnabled:true,sportCategory:"Football"},existingTeams:[],unmappedFederationTeams:[],eligibleCompetitions:[]});
  expect(m.auth).toHaveBeenCalledWith("teams.manage");
  expect(m.tenant).toHaveBeenCalledExactlyOnceWith({where:{id:"tenant-a"},select:{id:true,key:true,status:true,sportCategory:true,websiteEnabled:true,tenantMemberships:{where:{userId:"actor",tenantId:"tenant-a",id:"membership-a",isActive:true,user:{isActive:true},tenant:{status:"ACTIVE"}},select:{id:true},take:1}}});
  expect(m.org).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({where:expect.objectContaining({tenantId:"tenant-a",status:"ACTIVE",archivedAt:null,OR:expect.any(Array)}),select:expect.objectContaining({defaultMembershipCategory:{select:{name:true,tenantId:true,archivedAt:true}}})}));
  expect(m.team).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"tenant-a",isActive:true}}));
  expect(m.external).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"tenant-a",teamSeasonId:null}}));
  expect(m.competition).toHaveBeenCalledWith("tenant-a");
  expect(m.loaded.size).toBe(0);
});
it("blocks denied or impersonated access before any tenant data query",async()=>{
  m.auth.mockResolvedValueOnce({ok:false,status:403,error:"Forbidden"});
  expect((await GET(request())).status).toBe(403);
  m.auth.mockResolvedValueOnce({ok:true,session:{user:{...actor,isImpersonating:true}}});
  expect((await GET(request())).status).toBe(403);
  m.auth.mockResolvedValueOnce({ok:true,session:{user:{...actor,activeMembershipId:null}}});
  expect((await GET(request())).status).toBe(403);
  expect(m.tenant).not.toHaveBeenCalled();
  expect(m.org).not.toHaveBeenCalled();
});
it("does not query eligibility for a missing, changed or inactive tenant",async()=>{
  m.tenant.mockResolvedValueOnce(null);
  expect((await GET(request())).status).toBe(400);
  m.tenant.mockResolvedValueOnce({id:"tenant-b",status:"ACTIVE"});
  expect((await GET(request())).status).toBe(403);
  m.tenant.mockResolvedValueOnce({id:"tenant-a",status:"ARCHIVED"});
  expect((await GET(request())).status).toBe(403);
  m.tenant.mockResolvedValueOnce({id:"tenant-a",status:"ACTIVE",tenantMemberships:[]});
  expect((await GET(request())).status).toBe(403);
  m.tenant.mockResolvedValueOnce({id:"tenant-a",status:"ACTIVE",tenantMemberships:[{id:"new-membership"}]});
  expect((await GET(request())).status).toBe(403);
  expect(m.org).not.toHaveBeenCalled();
  expect(m.season).not.toHaveBeenCalled();
});

it("initial SSR reads the complete core form but never requests optional competition or federation records",async()=>{
  const result=await readTeamRegistrationEligibility(actor as Session["user"],false);
  expect(result).toMatchObject({ok:true,data:{optionalDataLoaded:false,sportLabel:"Football",existingTeams:[],eligibleCompetitions:[],unmappedFederationTeams:[]}});
  expect(m.org).toHaveBeenCalledOnce();expect(m.team).toHaveBeenCalledOnce();expect(m.season).toHaveBeenCalledOnce();
  expect(m.competition).not.toHaveBeenCalled();expect(m.external).not.toHaveBeenCalled();
  expect(m.loaded.size).toBe(0);
});
it("binds deferred reads to the original exact actor, tenant and membership before reading any data",async()=>{
  const scope=(user:typeof actor)=>teamRegistrationScopeKey(user as Session["user"]);
  for(const changed of [{...actor,id:"other-actor"},{...actor,activeTenantId:"tenant-b"},{...actor,activeMembershipId:"other-membership"}]){
    const response=await GET(request(scope(changed)));
    expect(response.status).toBe(409);expect(response.headers.get("cache-control")).toBe("private, no-store");
  }
  expect(m.tenant).not.toHaveBeenCalled();expect(m.org).not.toHaveBeenCalled();
  const accepted=await GET(request(scope(actor)));
  expect(accepted.status).toBe(200);expect(m.competition).toHaveBeenCalledWith("tenant-a");expect(m.external).toHaveBeenCalledOnce();
});

it.each([{tenant:["teams.manage"],denied:new Set<string>()},{tenant:["teams.manage","people.view"],denied:new Set(["people.view"])}])("does not query or expose People labels without fresh People view authority",async rights=>{
  m.rights.mockResolvedValue(rights);
  m.org.mockResolvedValue([unit]);
  const response=await GET(request());expect(response.status).toBe(200);
  const json=await response.json();expect(json.organisationDefaults).toBeNull();expect(json.orgUnits).toEqual([{...unit,defaultMembershipName:null}]);
  expect(m.org.mock.calls[0][0].select).not.toHaveProperty("defaultMembershipCategory");
  const ssr=await readTeamRegistrationEligibility(actor as Session["user"],false);
  expect(ssr).toMatchObject({ok:true,data:{organisationDefaults:null,orgUnits:[{...unit,defaultMembershipName:null}]}});
});
