import {beforeEach,describe,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({
  session:vi.fn(),membership:vi.fn(),access:vi.fn(),policyContext:vi.fn(),review:vi.fn(),
}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:mocks.session}));
vi.mock("@/lib/db/prisma",()=>({prisma:{tenantMembership:{findFirst:mocks.membership}}}));
vi.mock("@/lib/finance/invoicing/access",()=>({invoiceContext:mocks.access}));
vi.mock("@/lib/finance/invoicing/household-offer-review-service",()=>({reviewFamilyOffer:mocks.review}));
vi.mock("@/lib/finance/invoicing/family-offer-context",()=>({readFamilyOfferContext:mocks.policyContext}));
import {familyOfferReviewContext,previewCombinedFamilyOffers} from "../family-offer-actions";
import {initialFamilyOfferControls} from "@/lib/finance/invoicing/family-offer-policy-draft";
import {PERMISSIONS} from "@/lib/permissions/permissions";

const version="2027-01-01T00:00:00.000Z";
const ctx={userId:"fixture",tenantId:"club-a",permissionKeys:new Set([PERMISSIONS.FINANCE_ADMIN,PERMISSIONS.FINANCE_VIEW,PERMISSIONS.PEOPLE_VIEW])};
const input={season:"2026-27",expectedTariffUpdatedAt:version,members:[{key:"member:a",tariff:"Junior",role:"discount"}],controls:initialFamilyOfferControls};
beforeEach(()=>{
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({user:{id:ctx.userId,activeTenantId:ctx.tenantId,activeMembershipId:"current"}});
  mocks.membership.mockResolvedValue({id:"current"});
  mocks.access.mockResolvedValue({ctx,tenant:{id:"club-a",key:"fixture-club"}});
  mocks.policyContext.mockResolvedValue({season:"2026-27",tariffUpdatedAt:version});
  mocks.review.mockResolvedValue({kind:"STAFF_REHEARSAL_ONLY",canIssue:false});
});
describe("combined family offer action boundary",()=>{
  it("requires the exact staff membership before reading prices or family details",async()=>{
    for (const user of [
      {id:ctx.userId,activeTenantId:ctx.tenantId},
      {id:ctx.userId,activeTenantId:ctx.tenantId,activeMembershipId:"previous"},
      {id:"different",activeTenantId:ctx.tenantId,activeMembershipId:"current"},
      {id:ctx.userId,activeTenantId:ctx.tenantId,activeMembershipId:"current",isImpersonating:true},
    ]) {
      mocks.session.mockResolvedValue({user});
      expect((await familyOfferReviewContext("club-a","2026-27")).ok).toBe(false);
      expect((await previewCombinedFamilyOffers("club-a",input)).ok).toBe(false);
    }
    expect(mocks.policyContext).not.toHaveBeenCalled();
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("withholds both results on membership replacement during the read",async()=>{
    mocks.membership.mockResolvedValueOnce({id:"current"}).mockResolvedValueOnce(null);
    const meta=await familyOfferReviewContext("club-a","2026-27");
    expect(mocks.policyContext).toHaveBeenCalledOnce();
    expect(meta).toEqual({ok:false,error:expect.any(String)});
    mocks.membership.mockResolvedValueOnce({id:"current"}).mockResolvedValueOnce({id:"new"});
    const result=await previewCombinedFamilyOffers("club-a",input);
    expect(mocks.review).toHaveBeenCalledOnce();
    expect(result).toEqual(meta);
    expect(mocks.membership).toHaveBeenLastCalledWith(expect.objectContaining({
      where:expect.objectContaining({id:"current",userId:ctx.userId,tenantId:ctx.tenantId,isActive:true}),
    }));
  });
  it.each([PERMISSIONS.FINANCE_VIEW, PERMISSIONS.FINANCE_ADMIN, PERMISSIONS.PEOPLE_VIEW])(
    "withholds metadata and the quote if %s is revoked without replacing membership", async permission => {
      const grant = {ctx,tenant:{id:"club-a",key:"fixture-club"}};
      const denied = {...grant,ctx:{...ctx,deniedPermissionKeys:new Set([permission])}};
      mocks.access.mockResolvedValueOnce(grant).mockResolvedValueOnce(denied)
        .mockResolvedValueOnce(grant).mockResolvedValueOnce(denied);
      const meta = await familyOfferReviewContext("club-a","2026-27");
      expect(meta).toEqual({ok:false,error:expect.any(String)});
      expect(await previewCombinedFamilyOffers("club-a",input)).toEqual(meta);
      expect(mocks.policyContext).toHaveBeenCalledOnce();
      expect(mocks.review).toHaveBeenCalledOnce();
    },
  );
  it("withholds a quote on loss of squad visibility or a different valid session", async () => {
    mocks.access.mockResolvedValueOnce({
      ctx:{...ctx,permissionKeys:new Set([...ctx.permissionKeys,PERMISSIONS.TEAMS_VIEW])},
      tenant:{id:"club-a",key:"fixture-club"},
    });
    expect((await previewCombinedFamilyOffers("club-a",input)).ok).toBe(false);
    const user = {id:ctx.userId,activeTenantId:ctx.tenantId,activeMembershipId:"current"};
    mocks.session.mockResolvedValueOnce({user}).mockResolvedValueOnce({user:{...user,activeMembershipId:"new"}});
    mocks.membership.mockResolvedValueOnce({id:"current"}).mockResolvedValueOnce({id:"new"});
    expect((await previewCombinedFamilyOffers("club-a",input)).ok).toBe(false);
    expect(mocks.review).toHaveBeenCalledTimes(2);
  });
  it("rejects wrong tenant, no people grant, denied grant and failed session before metadata or review",async()=>{
    expect((await familyOfferReviewContext("club-b","2026-27")).ok).toBe(false);
    expect((await previewCombinedFamilyOffers("club-b",input)).ok).toBe(false);
    mocks.access.mockResolvedValueOnce({ctx:{...ctx,permissionKeys:new Set([PERMISSIONS.FINANCE_VIEW,PERMISSIONS.FINANCE_ADMIN])},tenant:{key:"fixture-club"}});
    expect((await familyOfferReviewContext("club-a","2026-27")).ok).toBe(false);
    mocks.access.mockResolvedValueOnce({ctx:{...ctx,deniedPermissionKeys:new Set([PERMISSIONS.PEOPLE_VIEW])},tenant:{key:"fixture-club"}});
    expect((await previewCombinedFamilyOffers("club-a",input)).ok).toBe(false);
    mocks.access.mockResolvedValueOnce({ctx:{...ctx,deniedPermissionKeys:new Set([PERMISSIONS.FINANCE_VIEW])},tenant:{key:"fixture-club"}});
    expect((await familyOfferReviewContext("club-a","2026-27")).ok).toBe(false);
    mocks.access.mockRejectedValueOnce(Error("session expired"));
    expect((await previewCombinedFamilyOffers("club-a",input)).ok).toBe(false);
    expect(mocks.policyContext).not.toHaveBeenCalled();expect(mocks.review).not.toHaveBeenCalled();
  });
  it("loads only scoped tariff revision and exact unique active season, ambiguity fails closed",async()=>{
    expect(await familyOfferReviewContext("club-a","2026/27")).toEqual({ok:true,season:"2026-27",tariffUpdatedAt:version});
    expect(mocks.policyContext).toHaveBeenCalledWith(expect.anything(),ctx,"fixture-club","2026/27");
    mocks.policyContext.mockRejectedValueOnce(Error("ambiguous"));
    expect((await familyOfferReviewContext("club-a","2026/27")).ok).toBe(false);
  });
  it("rejects injected tenant, payer and totals, passes trusted scope and canonical proposal to fresh service",async()=>{
    expect((await previewCombinedFamilyOffers("club-a",{...input,userId:"other"})).ok).toBe(false);
    expect((await previewCombinedFamilyOffers("club-a",{...input,totalMinor:1})).ok).toBe(false);
    expect(mocks.review).not.toHaveBeenCalled();
    expect((await previewCombinedFamilyOffers("club-a",input)).ok).toBe(true);
    expect(mocks.review).toHaveBeenCalledWith(expect.anything(),ctx,"fixture-club",expect.objectContaining({
      expectedTariffUpdatedAt:version,selection:{season:"2026-27",members:input.members},
      proposedPolicy:{season:"2026-27",revision:"draft-v1:"+version,steps:[]},
      groups:[{key:"combined",memberKeys:["member:a"]}],
    }));
  });
});
