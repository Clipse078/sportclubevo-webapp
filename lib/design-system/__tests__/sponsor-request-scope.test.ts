import { beforeEach, describe, expect, it, vi } from "vitest";
const db=vi.hoisted(()=>({
  $queryRaw:vi.fn(),clubInvoiceRequest:{findUnique:vi.fn(),create:vi.fn(),update:vi.fn()},sponsorContract:{findFirst:vi.fn(),update:vi.fn()},sponsorOrganisation:{findFirst:vi.fn()},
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
import { changeDeal } from "@/lib/sponsoring/engagements/actions";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { notifyInvoiceWorkflow } from "@/lib/sponsoring/engagements/notifications";
import { issue } from "@/lib/finance/invoicing/service";

const item={id:"deal",period:"2020-02-01",sponsorId:"one",amountMinor:75035,contractId:null,eventId:"cup",questionId:null,questionVersion:null};
const payload={action:"request",sponsorId:"one",items:[item],note:""};
const deal={...item,firstOn:item.period,endOn:item.period,annual:false,contract:null};
const other={...deal,id:"second",sponsorId:"two"};
beforeEach(()=>{
  vi.resetAllMocks();
  session.auth.mockResolvedValue({user:{id:"actor",activeTenantId:"club"}});
  session.manage.mockResolvedValue({ok:true,ctx:{tenantId:"club"}});
  db.sponsorEngagement.findMany.mockResolvedValue([deal,other]);
  db.clubInvoiceRequest.findUnique.mockResolvedValue(null);
  db.clubInvoiceRequest.create.mockResolvedValue({id:"new",workflowVersion:1});
  db.clubInvoiceRequest.update.mockResolvedValue({id:"question",workflowVersion:3});
});
function expectUntouched(){
  expect(db.clubInvoiceRequest.create).not.toHaveBeenCalled();
  expect(db.clubInvoiceRequest.update).not.toHaveBeenCalled();
  expect(writeAuditRecord).not.toHaveBeenCalled();
  expect(notifyInvoiceWorkflow).not.toHaveBeenCalled();
  expect(issue).not.toHaveBeenCalled();
}

describe("Sponsoring request selection",()=>{
  it("rejects a stale profile after an account, tenant or sponsor switch before locking anything",async()=>{
    const profile={actorUserId:"actor",tenantId:"club",sponsorId:"one"};
    const user={id:"actor",activeTenantId:"club"};
    session.manage.mockResolvedValue({ok:true,ctx:{tenantId:"club",session:{user}}});
    for(const patch of [{actorUserId:"other"},{tenantId:"elsewhere"},{sponsorId:"two"}]){
      expect((await changeDeal({...payload,profile:{...profile,...patch}})).error).not.toBe("");
    }
    for(const patch of [{id:"other"},{activeTenantId:"other"},{effectiveUserId:"other"},{isImpersonating:true}]){
      session.manage.mockResolvedValueOnce({ok:true,ctx:{tenantId:"club",session:{user:{...user,...patch}}}});
      expect((await changeDeal({...payload,profile})).error).not.toBe("");
    }
    expect(db.$queryRaw).not.toHaveBeenCalled();
    expect(db.sponsorEngagement.findMany).not.toHaveBeenCalled();
    expectUntouched();
    expect(await changeDeal({...payload,profile})).toEqual({error:""});
  });
  it("checks the profile, active organisation and tenant before queueing for Finance",async()=>{
    expect(await changeDeal(payload)).toEqual({error:""});
    expect(db.sponsorEngagement.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where:{tenantId:"club",sponsorId:"one",id:{in:["deal"]},sponsor:{tenantId:"club",status:"ACTIVE"}}
    }));
    expect(db.clubInvoiceRequest.create).toHaveBeenCalledWith({data:{
      id:expect.any(String),tenantId:"club",engagementId:item.id,period:item.period,requestedBy:"actor",note:""
    }});
    expect(writeAuditRecord).toHaveBeenCalledTimes(1);
    expect(notifyInvoiceWorkflow).toHaveBeenCalledTimes(1);
    expect(issue).not.toHaveBeenCalled();
  });
  it("preserves authorised aggregate selection across sponsors without a profile scope",async()=>{
    expect(await changeDeal({...payload,sponsorId:undefined,items:[item,{...item,id:other.id,sponsorId:other.sponsorId}]})).toEqual({error:""});
    expect(db.clubInvoiceRequest.create).toHaveBeenCalledTimes(2);
    expect(issue).not.toHaveBeenCalled();
  });
  it.each([
    {amountMinor:1},{contractId:"old"},{eventId:"different"},{sponsorId:"two"},
    {questionId:"gone"},{id:"unknown"},{period:"2999-02-01"},{period:"2019-02-01"},
    {amountMinor:undefined},{eventId:undefined}
  ])("rejects stale, missing or mismatched evidence %j",async patch=>{
    expect((await changeDeal({...payload,items:[{...item,...patch}]})).error).not.toBe("");
    expectUntouched();
  });
  it("rejects a mixed profile batch and duplicate periods before any mutation",async()=>{
    for(const extra of [item,{...item,id:"second",sponsorId:"two"}]){
      expect((await changeDeal({...payload,items:[item,extra]})).error).not.toBe("");
      expectUntouched();
    }
  });
  it("never turns a stale request into a reply or replaces a different question",async()=>{
    db.clubInvoiceRequest.findUnique.mockResolvedValue({id:"question",state:"QUESTION",workflowVersion:2,invoiceId:null});
    for(const evidence of [{questionId:null,questionVersion:null},{questionId:"other",questionVersion:2},{questionId:"question",questionVersion:1}]){
      expect((await changeDeal({...payload,items:[{...item,...evidence}]})).error).not.toBe("");
      expectUntouched();
    }
    expect(await changeDeal({...payload,note:"Antwort",items:[{...item,questionId:"question",questionVersion:2}]})).toEqual({error:""});
    expect(db.clubInvoiceRequest.update).toHaveBeenCalledWith(expect.objectContaining({where:{id:"question",tenantId:"club",state:"QUESTION",workflowVersion:2,invoiceId:null}}));
    expect(db.clubInvoiceRequest.create).not.toHaveBeenCalled();
    expect(issue).not.toHaveBeenCalled();
  });
  it("rejects suspended annual contracts",async()=>{
    db.sponsorEngagement.findMany.mockResolvedValue([{...deal,annual:true,contractId:"paused",
      contract:{status:"PAUSED",startDate:new Date(item.period),endDate:new Date("2027-12-31")}}]);
    expect((await changeDeal({...payload,items:[{...item,contractId:"paused"}]})).error).not.toBe("");
    expectUntouched();
  });
  it("requires actual management rights for the active tenant and rejects impersonation",async()=>{
    session.manage.mockResolvedValueOnce({ok:false}).mockResolvedValueOnce({ok:true,ctx:{tenantId:"other"}});
    expect((await changeDeal(payload)).error).not.toBe("");
    expect((await changeDeal(payload)).error).not.toBe("");
    session.auth.mockResolvedValueOnce({user:{id:"actor",activeTenantId:"club",isImpersonating:true}});
    expect((await changeDeal(payload)).error).not.toBe("");
    expect(db.$queryRaw).not.toHaveBeenCalled();
    expectUntouched();
  });
});

describe("Reviewed sponsor schedules",()=>{
  const add={action:"add",sponsorId:"one",title:"Trikotsponsor",amount:"811,25",firstOn:"2028-02-29",
    eventId:null,contractId:"current",annual:true,automatic:true,benefit:"",costCenter:"ABC",
    reviewedPeriods:["2028-02-29","2029-02-28","2030-02-28"],reviewedDueCount:1};
  const active={status:"ACTIVE",startDate:new Date("2026-01-01"),endDate:new Date("2030-12-31")};
  beforeEach(()=>{
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2029-02-27T20:00:00Z"));
    db.sponsorOrganisation.findFirst.mockResolvedValue({id:"one"});
    db.sponsorContract.findFirst.mockResolvedValue(active);
    db.sponsorEngagement.create.mockResolvedValue({id:"engagement"});
    return ()=>{vi.useRealTimers()};
  });
  it("stops stale annual drafts before any lock, audit, request or invoice",async()=>{
    const profile={actorUserId:"actor",tenantId:"club",sponsorId:"one"};
    const user={id:"actor",activeTenantId:"club"};
    session.manage.mockResolvedValue({ok:true,ctx:{tenantId:"club",session:{user}}});
    for(const patch of [{actorUserId:"other"},{tenantId:"elsewhere"},{sponsorId:"two"}]){
      expect((await changeDeal({...add,profile:{...profile,...patch}})).error).not.toBe("");
    }
    expect(db.$queryRaw).not.toHaveBeenCalled();
    expect(db.sponsorEngagement.create).not.toHaveBeenCalled();
    expectUntouched();
    expect(await changeDeal({...add,profile})).toEqual({error:""});
    expect(db.sponsorEngagement.create.mock.calls[0]![0].data).not.toHaveProperty("profile");
    expect(issue).not.toHaveBeenCalled();
  });
  it("derives annual periods from the locked contract and accepts an edited price without issuing",async()=>{
    expect(await changeDeal(add)).toEqual({error:""});
    expect(db.sponsorContract.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where:{tenantId:"club",id:"current",sponsorOrganisationId:"one"},
    }));
    const stored=db.sponsorEngagement.create.mock.calls[0]![0].data;
    expect(stored).toMatchObject({tenantId:"club",sponsorId:"one",annual:true,automatic:true,amountMinor:81125,endOn:"2030-12-31"});
    expect(stored).not.toHaveProperty("reviewedPeriods");
    expect(db.clubInvoiceRequest.create).not.toHaveBeenCalled();
    expect(issue).not.toHaveBeenCalled();
  });
  it.each([
    {reviewedPeriods:["2028-02-29","2029-02-28"]},
    {reviewedPeriods:["2028-02-29","2029-03-01","2030-02-28"]},
    {reviewedDueCount:0},{reviewedDueCount:undefined},{reviewedPeriods:undefined},
  ])("rejects a stale or partial preview %j",async patch=>{
    expect((await changeDeal({...add,...patch})).error).toContain("Fälligkeiten");
    expect(db.sponsorEngagement.create).not.toHaveBeenCalled();
    expectUntouched();
  });
  it("detects a newly due period at Zurich midnight and a new contract anniversary",async()=>{
    vi.setSystemTime(new Date("2029-02-27T23:00:01Z"));
    expect((await changeDeal(add)).error).toContain("Fälligkeiten");
    db.sponsorContract.findFirst.mockResolvedValue({...active,endDate:new Date("2031-12-31")});
    expect((await changeDeal({...add,reviewedDueCount:2})).error).toContain("Fälligkeiten");
    db.sponsorContract.findFirst.mockResolvedValue({...active,status:"PAUSED"});
    expect((await changeDeal({...add,reviewedDueCount:2})).error).not.toBe("");
    expect(db.sponsorEngagement.create).not.toHaveBeenCalled();
    expectUntouched();
  });
});
