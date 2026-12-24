import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
const contract={id:"contract",sponsorOrganisationId:"sponsor",status:"ACTIVE",startDate:new Date("2026-01-01"),endDate:new Date("2028-12-31"),reminderMonthsBefore:[],reminderPersonIds:[]};
const payload={action:"add",sponsorId:"sponsor",contractId:"contract",title:"Fixture",amount:"750.00",firstOn:"2027-01-01",endOn:"2099-12-31",annual:true,automatic:false,eventId:null,costCenter:"Club",benefit:"",display:false};
beforeEach(()=>{
 vi.resetAllMocks();
 vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
 session.auth.mockResolvedValue({user:{id:"staff",activeTenantId:"tenant"}});
 session.manage.mockResolvedValue({ok:true,ctx:{tenantId:"tenant"}});
 db.sponsorOrganisation.findFirst.mockResolvedValue({id:"sponsor"});
 db.sponsorContract.findFirst.mockResolvedValue(contract);
 db.sponsorEngagement.create.mockResolvedValue({id:"deal"});
 db.sponsorEngagement.findMany.mockResolvedValue([{id:"deal",annual:true,firstOn:"2027-01-01"}]);
 db.sponsorContract.update.mockResolvedValue({id:"contract"});
});
afterEach(()=>vi.useRealTimers());
describe("Contract-sourced engagement dates",()=>{
 it("ignores a forged end date, requires sponsor/tenant contract scope and stores the actual date",async()=>{
  expect(await changeDeal(payload)).toEqual({error:""});
  expect(db.sponsorContract.findFirst).toHaveBeenCalledWith({where:{id:"contract",tenantId:"tenant",sponsorOrganisationId:"sponsor"},select:{status:true,startDate:true,endDate:true}});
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
 it("rejects annual and automatic activation on non-ongoing or single-period contracts",async()=>{
  for(const c of [{...contract,status:"PAUSED"},{...contract,status:"TERMINATED"},{...contract,status:"DRAFT"},{...contract,startDate:new Date("2027-01-01")},{...contract,endDate:new Date("2027-01-31")}]){
   db.sponsorContract.findFirst.mockResolvedValueOnce(c);
   expect((await changeDeal({...payload,automatic:true})).error).not.toBe("");
  }
  expect((await changeDeal({...payload,annual:false,automatic:true})).error).not.toBe("");
  expect(db.sponsorEngagement.create).not.toHaveBeenCalled();
  db.sponsorContract.findFirst.mockResolvedValueOnce({...contract,endDate:new Date("2027-01-31")});
  expect(await changeDeal({...payload,annual:false})).toEqual({error:""});
  expect(db.sponsorEngagement.create).toHaveBeenCalledTimes(1);
 });
 it("accepts an event-only one-off while rejecting missing or cross-tenant bases and recurrence without a contract",async()=>{
  const one={...payload,contractId:null,eventId:"event",annual:false,automatic:false};
  db.event.findFirst.mockResolvedValueOnce({id:"event"});
  expect(await changeDeal(one)).toEqual({error:""});
  expect(db.event.findFirst).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({tenantId:"tenant",id:"event"})}));
  expect(db.sponsorEngagement.create).toHaveBeenCalledWith({data:expect.objectContaining({contractId:null,eventId:"event",firstOn:"2027-01-01",endOn:"2027-01-01",annual:false,automatic:false,display:false})});
  expect((await changeDeal({...one,eventId:null})).error).not.toBe("");
  expect((await changeDeal({...one,annual:true})).error).not.toBe("");
  expect((await changeDeal({...one,automatic:true})).error).not.toBe("");
  db.event.findFirst.mockResolvedValueOnce(null);
  expect((await changeDeal(one)).error).not.toBe("");
  expect(db.sponsorEngagement.create).toHaveBeenCalledTimes(1);
 });
 it("supports one-off billing for open-ended contracts without enabling recurrence",async()=>{
  db.sponsorContract.findFirst.mockResolvedValue({...contract,endDate:null});
  expect(await changeDeal({...payload,annual:false})).toEqual({error:""});
  expect(db.sponsorEngagement.create).toHaveBeenCalledWith({data:expect.objectContaining({contractId:"contract",endOn:"2027-01-01",annual:false})});
  expect((await changeDeal(payload)).error).not.toBe("");
 });
 it("updates only linked agreements within this sponsor and tenant, rejects removing required end",async()=>{
  const input={tenantId:"tenant",sponsorOrganisationId:"sponsor",contractId:"contract"};
  await expect(updateSponsorContract({...input,endDate:"2029-12-31"})).resolves.toEqual({id:"contract"});
  expect(db.sponsorEngagement.updateMany).toHaveBeenCalledWith({where:{tenantId:"tenant",sponsorId:"sponsor",contractId:"contract"},data:{endOn:"2029-12-31"}});
  await expect(updateSponsorContract({...input,endDate:null})).rejects.toThrow(/Vertragsende/);
  expect(db.sponsorEngagement.updateMany).toHaveBeenCalledTimes(1);
 });
});
