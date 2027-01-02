import {beforeEach,describe,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({
  access:vi.fn(),policyContext:vi.fn(),review:vi.fn(),
}));
vi.mock("@/lib/db/prisma",()=>({prisma:{}}));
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
  mocks.access.mockResolvedValue({ctx,tenant:{id:"club-a",key:"fixture-club"}});
  mocks.policyContext.mockResolvedValue({season:"2026-27",tariffUpdatedAt:version});
  mocks.review.mockResolvedValue({kind:"STAFF_REHEARSAL_ONLY",canIssue:false});
});
describe("combined family offer action boundary",()=>{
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
