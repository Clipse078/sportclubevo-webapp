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
