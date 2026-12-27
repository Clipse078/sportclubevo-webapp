import { beforeEach, expect, test, vi } from "vitest";
const mocks=vi.hoisted(()=>({club:vi.fn(),templates:vi.fn(),communications:vi.fn(),templateRows:vi.fn(),scope:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:{platformCommunication:{findMany:mocks.communications},platformCommunicationTemplate:{findMany:mocks.templateRows}}}));
vi.mock("@/lib/communication/club/club-communication-authorization",()=>({resolveClubCommunicationAuthorization:mocks.club}));
vi.mock("@/lib/communication/templates/platform-template-authorization",()=>({resolvePlatformTemplateAuthorization:mocks.templates}));
vi.mock("@/lib/communication/campaign/campaign-sponsor-scope",()=>({visibleSponsorScopedRows:mocks.scope}));
import {countZielgruppeUsageByIds,getZielgruppeUsageSummary} from "../usage-references";
const viewer={tenantId:"fiction",tenantKey:"fiction",userId:"reader"};
const groups=(...ids:string[])=>({composition:"UNION",components:ids.map(id=>({savedTargetGroupIds:[id]}))});
const normal={id:"visible",kind:"CAMPAIGN",status:"DRAFT",internalName:"Synthetic",subject:null,audienceSpecJson:groups("a","b"),orchestrationMetaJson:null};
const partner={...normal,id:"hidden",internalName:"Restricted synthetic"};
const template={id:"t",kind:"CAMPAIGN",status:"ACTIVE",name:"Synthetic template",audienceSpecJson:groups("a"),orchestrationMetaJson:null};
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.club.mockResolvedValue({canView:true,canSend:true});
  mocks.templates.mockResolvedValue({canView:true});
  mocks.communications.mockResolvedValue([normal,partner]);
  mocks.templateRows.mockResolvedValue([template]);
  mocks.scope.mockImplementation(async (_tenant,_actor,rows)=>rows.filter((r:{id:string})=>r.id!=="hidden"));
});
test("count all groups with one bounded pair of scoped queries and no hidden usage metadata",async()=>{
  const counts=await countZielgruppeUsageByIds(viewer,["a","b","c"]);
  expect([...counts]).toEqual([["a",2],["b",1]]);
  expect(mocks.communications).toHaveBeenCalledTimes(1);
  expect(mocks.templateRows).toHaveBeenCalledTimes(1);
  expect(mocks.communications.mock.calls[0][0].where).toMatchObject({
    tenantId:"fiction",conversation:{tenantId:"fiction",contextKind:"ORGANISATION",conversationKind:"ORG_GENERAL",teamId:null},
  });
  expect(mocks.templateRows.mock.calls[0][0].where).toMatchObject({tenantId:"fiction",archivedAt:null});
  expect((await getZielgruppeUsageSummary(viewer,"a")).references.map(r=>r.id)).toEqual(["visible","t"]);
});
test("no domain right means no fetch; lost send or read rights cannot expose draft/template titles",async()=>{
  mocks.club.mockResolvedValue({canView:false,canSend:false});
  mocks.templates.mockResolvedValue({canView:false});
  expect(await getZielgruppeUsageSummary(viewer,"a")).toEqual({references:[],truncated:false});
  expect(mocks.communications).not.toHaveBeenCalled();
  expect(mocks.templateRows).not.toHaveBeenCalled();
  mocks.club.mockResolvedValueOnce({canView:true,canSend:true}).mockResolvedValueOnce({canView:true,canSend:false});
  mocks.templates.mockResolvedValueOnce({canView:true}).mockResolvedValueOnce({canView:false});
  expect(await getZielgruppeUsageSummary(viewer,"a")).toEqual({references:[],truncated:false});
});
