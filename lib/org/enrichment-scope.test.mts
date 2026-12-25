import {vi,beforeEach,test,expect} from "vitest";
const mocks=vi.hoisted(()=>({members:vi.fn(),totals:vi.fn(),teams:vi.fn(),staff:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  orgUnitMembership:{findMany:mocks.members,groupBy:mocks.totals},
  team:{groupBy:mocks.teams},personAssignment:{findMany:mocks.staff}
}}));
import {loadOrgUnitBuilderEnrichment} from "./org-unit-builder-enrichment";
beforeEach(()=>{
  vi.resetAllMocks();
  for(const fn of Object.values(mocks))fn.mockResolvedValue([]);
});
test("tenant, date and identity scope apply to both membership preview and counts",async()=>{
  mocks.members.mockResolvedValue([{id:"m",orgUnitId:"u",isPrimary:true,roleKey:null,user:{id:"p",firstName:"Test",lastName:"A"},person:null}]);
  const result=await loadOrgUnitBuilderEnrichment("t",["u"]);
  const q=mocks.members.mock.calls[0][0];
  expect(q.where).toMatchObject({tenantId:"t",orgUnitId:{in:["u"]},orgUnit:{tenantId:"t"},status:"ACTIVE",isPrimary:true});
  expect(q.where.AND).toEqual(mocks.totals.mock.calls[0][0].where.AND);
  expect(q.where.AND).toEqual([
    {OR:[{startsAt:null},{startsAt:{lte:expect.any(Date)}}]},
    {OR:[{endsAt:null},{endsAt:{gt:expect.any(Date)}}]},
    {OR:[{personId:null},{person:{tenantId:"t",isActive:true}}]},
    {OR:[{userId:null},{user:{isActive:true,tenantMemberships:{some:{tenantId:"t",isActive:true}}}}]}
  ]);
  expect(JSON.stringify(q.select)).not.toContain("email");
  expect(result.u.primaryMemberships[0].user?.email).toBeNull();
  expect(mocks.staff.mock.calls[0][0].where).toEqual({
    tenantId:"t",orgUnitId:{in:["u"]},orgUnit:{tenantId:"t"},person:{tenantId:"t",isActive:true},
    status:"ACTIVE",OR:[{teamId:null},{team:{tenantId:"t",isActive:true}}]
  });
});

import {seasonFor,seasonSummary} from "./season-summary";

test("a seasonal team counts once, secondary links never inflate the main total",async()=>{
  const primary=(orgUnitId:string)=>({orgUnitId,isPrimary:true});
  const additional=(orgUnitId:string)=>({orgUnitId,isPrimary:false});
  const rows=[
    [primary("a"),additional("b"),additional("b")],
    [primary("a"),primary("b")],
    [primary("foreign"),additional("b")],
    [additional("a")],
    [],
    [primary("b"),additional("a"),additional("b")]
  ].map(orgUnits=>({orgUnits}));
  const stats=seasonSummary(["a","b"],rows);
  expect(stats.conflicts).toBe(4);
  expect(stats.assigned).toBe(2);
  expect(stats.byUnit.size).toBe(2);
  const result=await loadOrgUnitBuilderEnrichment("t",["a","b","disabled"],Promise.resolve(stats));
  expect(result.a).toMatchObject({teamCount:1,secondaryTeamCount:1});
  expect(result.b).toMatchObject({teamCount:1,secondaryTeamCount:1});
  expect(result.disabled).toMatchObject({teamCount:0,secondaryTeamCount:0});
  expect(mocks.teams).not.toHaveBeenCalled();
});
test("legacy counts only apply when no team season exists",async()=>{
  mocks.teams.mockResolvedValue([{orgUnitId:"a",_count:{_all:2}}]);
  const result=await loadOrgUnitBuilderEnrichment("t",["a"]);
  expect(result.a.teamCount).toBe(2);
  const empty=await loadOrgUnitBuilderEnrichment("t",["a"],Promise.resolve(seasonSummary(["a"],[])));
  expect(empty.a.teamCount).toBe(0);
  expect(mocks.teams).toHaveBeenCalledTimes(1);
  const seasons=[{id:"new"},{id:"old"}];
  expect(seasonFor(seasons,"old")).toEqual({id:"old"});
  expect(seasonFor(seasons,"foreign")).toEqual({id:"new"});
  expect(seasonFor([],null)).toBeUndefined();
});
