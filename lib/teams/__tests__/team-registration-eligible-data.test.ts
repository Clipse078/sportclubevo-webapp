import { beforeEach, expect, it, vi } from "vitest";
const m=vi.hoisted(()=>({access:vi.fn(),tenant:vi.fn(),seasons:vi.fn(),units:vi.fn(),teams:vi.fn(),mappings:vi.fn(),competitions:vi.fn(),config:vi.fn(),membership:vi.fn(),rights:vi.fn(),defaults:vi.fn()}));
vi.mock("@/lib/permissions/require-api-permission",()=>({requireApiPermission:m.access}));
vi.mock("@/lib/tenants/queries",()=>({getTenantFromSession:m.tenant}));
vi.mock("@/lib/teams/team-season-service",()=>({getEligibleOrgUnitsForTeamSeason:m.units}));
vi.mock("@/lib/teams/team-registration-service",()=>({getRegistrationEligibleSeasons:m.seasons,getExistingTeamsForTenant:m.teams,getUnmappedFederationTeams:m.mappings}));
vi.mock("@/lib/competitions/queries",()=>({getEligibleCompetitions:m.competitions}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readFreshRecordSources:m.rights}));
vi.mock("@/lib/auth/active-tenant-membership",async original=>({...await original<typeof import("@/lib/auth/active-tenant-membership")>(),isOwnAccountMembershipActive:m.membership}));
vi.mock("@/lib/org/active-unit-tree",()=>({activeRootedOrgUnitWhere:(tenantId:string)=>({tenantId,status:"ACTIVE"})}));
vi.mock("@/lib/db/prisma",()=>({prisma:{tenant:{findFirst:m.config},orgUnit:{findMany:m.defaults}}}));
import { readTeamRegistrationEligibleData } from "../team-registration-eligible-data";
import { GET } from "@/app/api/teams/register-eligible-data/route";
const user={id:"u",activeTenantId:"club",activeMembershipId:"membership",isImpersonating:false};
beforeEach(()=>{
  vi.resetAllMocks();m.access.mockResolvedValue({ok:true,session:{user}});
  m.tenant.mockResolvedValue({id:"club",key:"club-key"});
  m.seasons.mockResolvedValue([{id:"season"}]);m.units.mockResolvedValue([{id:"unit"}]);
  m.teams.mockResolvedValue([{id:"team"}]);m.mappings.mockResolvedValue([]);m.competitions.mockResolvedValue([]);
  m.config.mockResolvedValue({websiteEnabled:true,sportCategory:null});
  m.membership.mockResolvedValue(true);m.rights.mockResolvedValue({tenant:["people.view"],denied:new Set()});
  m.defaults.mockResolvedValue([{id:"unit",defaultMembershipCategory:{name:"Scoped",archivedAt:null}}]);
});
it("denies before any tenant or eligible data read",async()=>{
  m.access.mockResolvedValue({ok:false,status:403,error:"Forbidden"});
  expect(await readTeamRegistrationEligibleData()).toEqual({ok:false,status:403,error:"Forbidden"});
  expect(m.access).toHaveBeenCalledWith("teams.manage");expect(m.tenant).not.toHaveBeenCalled();expect(m.seasons).not.toHaveBeenCalled();
});
it("does not infer a tenant from an absent active context",async()=>{
  m.tenant.mockResolvedValue(null);
  expect(await readTeamRegistrationEligibleData()).toEqual({ok:false,status:400,error:"Mandant nicht gefunden."});
  expect(m.units).not.toHaveBeenCalled();expect(m.config).not.toHaveBeenCalled();
});
it("returns one exact authorised tenant projection for both server page and private no-store API",async()=>{
  const r=await readTeamRegistrationEligibleData();expect(r.ok).toBe(true);
  if(!r.ok)throw new Error("expected authorised result");
  expect(r.data.organisationDefaults).toEqual({unit:"Scoped"});
  for(const query of [m.units,m.teams,m.mappings,m.competitions])expect(query).toHaveBeenCalledWith("club");
  expect(m.defaults.mock.calls[0]?.[0].where).toEqual({tenantId:"club",status:"ACTIVE",id:{in:["unit"]}});
  const response=await GET();expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual(r.data);
});
it("withholds membership defaults on an explicit people denial",async()=>{
  m.rights.mockResolvedValue({tenant:["people.view"],denied:new Set(["people.view"])});
  const r=await readTeamRegistrationEligibleData();expect(r.ok&&r.data.organisationDefaults).toBeNull();
  expect(m.defaults).not.toHaveBeenCalled();
});
it("withholds membership defaults under impersonation even when the registration permission exists",async()=>{
  m.access.mockResolvedValue({ok:true,session:{user:{...user,isImpersonating:true}}});
  const r=await readTeamRegistrationEligibleData();expect(r.ok&&r.data.organisationDefaults).toBeNull();
  expect(m.membership).not.toHaveBeenCalled();expect(m.rights).not.toHaveBeenCalled();expect(m.defaults).not.toHaveBeenCalled();
});
