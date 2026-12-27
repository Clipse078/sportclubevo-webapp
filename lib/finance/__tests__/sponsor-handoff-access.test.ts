import { describe, expect, it, vi } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { canReviewSponsorInvoiceHandoff, canIssueSponsorInvoiceHandoff } from "@/lib/finance/invoicing/sponsor-handoff-access";
import { financeEffectiveAccess } from "@/lib/finance/finance-effective-access";
import { readFinanceDeals, pendingSponsorInvoiceCount } from "@/lib/sponsoring/engagements/read";
const db = vi.hoisted(()=>({
  $queryRaw: vi.fn(async()=>[{ok:true}]),
  sponsorEngagement:{findMany:vi.fn(async()=>[])},
  clubInvoiceRequest:{count:vi.fn(async()=>2)},
}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:db}));
const ctx=(extra:string[]=[],denied:string[]=[])=>({tenantId:"synthetic",userId:"fictional",permissionKeys:new Set([P.FINANCE_VIEW,P.FINANCE_ADMIN,...extra]),deniedPermissionKeys:new Set(denied)});
describe("Sponsor invoice handoff source authority",()=>{
  it("retains the existing handoff triage workflow without expanding sponsor debtor rights",()=>{
    expect(canReviewSponsorInvoiceHandoff(ctx())).toBe(true);
    expect(canIssueSponsorInvoiceHandoff(ctx())).toBe(false);
    expect(canIssueSponsorInvoiceHandoff(ctx([P.SPONSORING_VIEW]))).toBe(true);
  });
  it.each([P.SPONSORING_VIEW,P.FINANCE_VIEW,P.FINANCE_ADMIN])("does not query source or expose counts after explicit %s denial",async(key)=>{
    vi.clearAllMocks();
    const denied=ctx([P.SPONSORING_VIEW],[key]);
    expect(canReviewSponsorInvoiceHandoff(denied)).toBe(false);
    expect(canIssueSponsorInvoiceHandoff(denied)).toBe(false);
    expect(await readFinanceDeals(denied)).toEqual([]);
    expect(await pendingSponsorInvoiceCount(denied)).toBe(0);
    expect(db.$queryRaw).not.toHaveBeenCalled();
    expect(db.sponsorEngagement.findMany).not.toHaveBeenCalled();
    expect(db.clubInvoiceRequest.count).not.toHaveBeenCalled();
  });
  it("matches exact tenant-owned sponsor requests and counts only requested items",async()=>{
    await readFinanceDeals(ctx());
    expect(db.sponsorEngagement.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({tenantId:"synthetic",sponsor:{tenantId:"synthetic"},requests:{some:{tenantId:"synthetic"}}})}));
    expect(await pendingSponsorInvoiceCount(ctx())).toBe(2);
    expect(db.clubInvoiceRequest.count).toHaveBeenCalledWith({where:{tenantId:"synthetic",state:"REQUESTED",invoiceId:null,engagement:{tenantId:"synthetic",sponsor:{tenantId:"synthetic"}}}});
  });
  it("effective access retains ordinary finance invoice history independent of sponsor source",()=>{
    expect(financeEffectiveAccess({tenant:[P.FINANCE_VIEW,P.FINANCE_ADMIN,P.SPONSORING_VIEW],denied:new Set([P.SPONSORING_VIEW])})).toMatchObject({invoices:true,sponsorInvoiceReview:false,sponsorInvoiceIssue:false});
  });
});
