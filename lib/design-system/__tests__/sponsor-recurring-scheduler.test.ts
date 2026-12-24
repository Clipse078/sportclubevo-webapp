import {afterEach,beforeEach,expect,it,vi} from "vitest";
const db=vi.hoisted(()=>({
 $queryRaw:vi.fn(),
 sponsorEngagement:{findMany:vi.fn(),findFirst:vi.fn()},
 clubInvoiceRequest:{createManyAndReturn:vi.fn()},
}));
vi.mock("@/lib/db/prisma",()=>({prisma:{...db,$transaction:async(work:(tx:typeof db)=>Promise<unknown>)=>work(db)}}));
vi.mock("@/lib/sponsoring/engagements/read",()=>({available:vi.fn(async()=>true)}));
vi.mock("@/lib/sponsoring/engagements/notifications",()=>({notifyInvoiceWorkflow:vi.fn()}));
vi.mock("@/lib/audit/audit-record",()=>({writeAuditRecord:vi.fn()}));
import {prepareAnnualRequests} from "@/lib/sponsoring/engagements/recurring";
const contract={status:"ACTIVE",startDate:new Date("2025-01-01"),endDate:new Date("2027-12-31")};
const deal={id:"deal",tenantId:"t",contractId:"c",annual:true,firstOn:"2025-07-01",endOn:"2027-12-31",createdBy:"u",sponsor:{tenantId:"t"},requests:[{period:"2025-07-01"}]};
beforeEach(()=>{
 vi.clearAllMocks();
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
 db.sponsorEngagement.findMany.mockReset().mockResolvedValueOnce([deal]).mockResolvedValue([]);
 db.clubInvoiceRequest.createManyAndReturn.mockResolvedValue([{id:"req",workflowVersion:1}]);
});
afterEach(()=>vi.useRealTimers());
it("rechecks the locked contract before preparing automatic requests",async()=>{
 db.sponsorEngagement.findFirst.mockResolvedValue({...deal,contract:{...contract,status:"TERMINATED"}});
 expect(await prepareAnnualRequests()).toBe(0);
 expect(db.clubInvoiceRequest.createManyAndReturn).not.toHaveBeenCalled();
});
it("prepares a covered due period only, without issuing or sending an invoice",async()=>{
 db.sponsorEngagement.findFirst.mockResolvedValue({...deal,contract});
 expect(await prepareAnnualRequests()).toBe(1);
 expect(db.clubInvoiceRequest.createManyAndReturn).toHaveBeenCalledWith(expect.objectContaining({
  skipDuplicates:true,data:[expect.objectContaining({tenantId:"t",engagementId:"deal",period:"2026-07-01"})]
 }));
});
