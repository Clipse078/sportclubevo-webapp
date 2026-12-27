import { beforeEach, describe, expect, it, vi } from "vitest";
import { changeDeal, previewDealInvoice } from "@/lib/sponsoring/engagements/actions";
const mock=vi.hoisted(()=>({
  context: vi.fn(),
  fresh: vi.fn(),
  update: vi.fn(),
  query: vi.fn(),
  transaction: vi.fn(),
  audit: vi.fn(),
  notify: vi.fn(),
}));
vi.mock("server-only",()=>({}));
vi.mock("@/auth",()=>({auth:async()=>({user:{id:"fictional",activeTenantId:"synthetic"}})}));
vi.mock("@/lib/finance/invoicing/access",()=>({invoiceContext:mock.context}));
vi.mock("@/lib/finance/invoicing/sponsor-handoff-authority",()=>({requireFreshSponsorInvoiceAccess:mock.fresh}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:mock.transaction,clubInvoiceRequest:{findFirstOrThrow:mock.query}}}));
vi.mock("@/lib/audit/audit-record",()=>({writeAuditRecord:mock.audit}));
vi.mock("@/lib/sponsoring/engagements/notifications",()=>({notifyInvoiceWorkflow:mock.notify}));
vi.mock("@/lib/sponsoring/sponsor-api-access",()=>({requireSponsorApiManage:vi.fn()}));
const finance={ctx:{tenantId:"synthetic",userId:"fictional",permissionKeys:new Set(["finance.view","finance.admin","sponsoring.view"])},tenant:{id:"synthetic",key:"synthetic"}};
const review={action:"review",id:"request",workflowVersion:6,state:"QUESTION",note:"fictional note"};
const preview={id:"request",dueOn:"2099-01-01",rate:"none",street:"Test",houseNumber:"1",postalCode:"4000",city:"Basel",countryCode:"CH",email:""};
beforeEach(()=>{
 vi.resetAllMocks();
 mock.context.mockResolvedValue(finance);
 mock.fresh.mockResolvedValue(finance.ctx);
 mock.transaction.mockImplementation(async(fn)=>fn({clubInvoiceRequest:{update:mock.update}}));
 mock.update.mockResolvedValue({id:"request",requestedBy:"origin",workflowVersion:7,engagement:{sponsorId:"sponsor"}});
});
describe("Sponsor handoff server actions",()=>{
 it("explicit source denial rejects review, issue and preview before private reads",async()=>{
   mock.context.mockResolvedValue({...finance,ctx:{...finance.ctx,deniedPermissionKeys:new Set(["sponsoring.view"])}});
   expect((await changeDeal(review)).error).not.toBe("");
   expect((await changeDeal({...preview,action:"issue",previewToken:"token"})).error).not.toBe("");
   expect((await previewDealInvoice(preview)).error).not.toBe("");
   expect(mock.transaction).not.toHaveBeenCalled();
   expect(mock.query).not.toHaveBeenCalled();
 });
 it("transaction must recheck live authority before updating a request",async()=>{
   mock.fresh.mockRejectedValue(new Error("revoked"));
   expect((await changeDeal(review)).error).not.toBe("");
   expect(mock.fresh).toHaveBeenCalledWith(expect.any(Object),finance.ctx,"synthetic","review");
   expect(mock.update).not.toHaveBeenCalled();
   expect(mock.notify).not.toHaveBeenCalled();
 });
 it("checks state, version and tenant on review; audit does not copy note text",async()=>{
   expect((await changeDeal(review)).error).toBe("");
   expect(mock.update).toHaveBeenCalledWith(expect.objectContaining({where:{id:"request",tenantId:"synthetic",state:"REQUESTED",invoiceId:null,workflowVersion:6,engagement:{tenantId:"synthetic",sponsor:{tenantId:"synthetic"}}}}));
   expect(mock.audit).toHaveBeenCalledWith(expect.any(Object),expect.objectContaining({metadataJson:{workflowVersion:7}}));
   mock.update.mockRejectedValue(new Error("stale"));
   expect((await changeDeal(review)).error).not.toBe("");
   expect(mock.notify).toHaveBeenCalledTimes(1);
 });
});
