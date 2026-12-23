import { beforeEach, describe, expect, it, vi } from "vitest";
const db=vi.hoisted(()=>({
  $queryRaw:vi.fn(),sponsorContract:{findFirst:vi.fn(),update:vi.fn()},sponsorOrganisation:{findFirst:vi.fn()},
  sponsorEngagement:{create:vi.fn(),findMany:vi.fn(),updateMany:vi.fn()}, event:{findFirst:vi.fn()},
}));
const session=vi.hoisted(()=>({auth:vi.fn(),manage:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{...db,$transaction:async (work:(tx:typeof db)=>Promise<unknown>)=>work(db)}}));
vi.mock("@/auth",()=>({auth:session.auth}));
vi.mock("@/lib/sponsoring/sponsor-api-access",()=>({requireSponsorApiManage:session.manage}));
vi.mock("@/lib/audit/audit-record",()=>({writeAuditRecord:vi.fn()}));
vi.mock("@/lib/finance/invoicing/access",()=>({invoiceContext:vi.fn()}));
vi.mock("@/lib/finance/invoicing/appearance",()=>({invoiceAppearance:vi.fn()}));
vi.mock("@/lib/finance/invoicing/service",()=>({contacts:vi.fn(),issue:vi.fn()}));
vi.mock("@/lib/finance/invoicing/pdf",()=>({renderClubInvoice:vi.fn()}));
vi.mock("@/lib/sponsoring/engagements/read",()=>({publicEvents:{}}));
vi.mock("@/lib/sponsoring/engagements/notifications",()=>({notifyInvoiceWorkflow:vi.fn()}));
vi.mock("@/lib/sponsoring/sponsor-reminder-recipients",()=>({findSponsorReminderRecipients:vi.fn()}));
import { changeDeal } from "@/lib/sponsoring/engagements/actions";
import { updateSponsorContract } from "@/lib/sponsoring/sponsor-contract-service";
const contract={id:"contract",sponsorOrganisationId:"sponsor",status:"ACTIVE",startDate:new Date("2027-01-01"),endDate:new Date("2028-12-31"),reminderMonthsBefore:[],reminderPersonIds:[]};
const payload={action:"add",sponsorId:"sponsor",contractId:"contract",title:"Fixture",amount:"750.00",firstOn:"2027-01-01",endOn:"2099-12-31",annual:true,automatic:false,eventId:null,costCenter:"Club",benefit:"",display:false};
beforeEach(()=>{
 vi.resetAllMocks();
 session.auth.mockResolvedValue({user:{id:"staff",activeTenantId:"tenant"}});
 session.manage.mockResolvedValue({ok:true,ctx:{tenantId:"tenant"}});
 db.sponsorOrganisation.findFirst.mockResolvedValue({id:"sponsor"});
 db.sponsorContract.findFirst.mockResolvedValue(contract);
 db.sponsorEngagement.create.mockResolvedValue({id:"deal"});
 db.sponsorEngagement.findMany.mockResolvedValue([{firstOn:"2027-01-01"}]);
 db.sponsorContract.update.mockResolvedValue({id:"contract"});
});
describe("Contract-sourced engagement dates",()=>{
 it("ignores a forged end date, requires sponsor/tenant contract scope and stores the actual date",async()=>{
  expect(await changeDeal(payload)).toEqual({error:""});
  expect(db.sponsorContract.findFirst).toHaveBeenCalledWith({where:{id:"contract",tenantId:"tenant",sponsorOrganisationId:"sponsor"},select:{endDate:true}});
  expect(db.sponsorEngagement.create).toHaveBeenCalledWith({data:expect.objectContaining({contractId:"contract",endOn:"2028-12-31",tenantId:"tenant",sponsorId:"sponsor"})});
  db.sponsorContract.findFirst.mockResolvedValueOnce(null);
  expect((await changeDeal(payload)).error).not.toBe("");
  expect(db.sponsorEngagement.create).toHaveBeenCalledTimes(1);
 });
 it("refuses unbounded contracts and incompatible first billing dates",async()=>{
  db.sponsorContract.findFirst.mockResolvedValueOnce({...contract,endDate:null});
  expect((await changeDeal(payload)).error).not.toBe("");
  expect((await changeDeal({...payload,firstOn:"2029-01-01"})).error).not.toBe("");
  expect(db.sponsorEngagement.create).not.toHaveBeenCalled();
 });
 it("updates only linked agreements within this sponsor and tenant, rejects removing required end",async()=>{
  const input={tenantId:"tenant",sponsorOrganisationId:"sponsor",contractId:"contract"};
  await expect(updateSponsorContract({...input,endDate:"2029-12-31"})).resolves.toEqual({id:"contract"});
  expect(db.sponsorEngagement.updateMany).toHaveBeenCalledWith({where:{tenantId:"tenant",sponsorId:"sponsor",contractId:"contract"},data:{endOn:"2029-12-31"}});
  await expect(updateSponsorContract({...input,endDate:null})).rejects.toThrow(/Vertragsende/);
  expect(db.sponsorEngagement.updateMany).toHaveBeenCalledTimes(1);
 });
});
