// Real Prisma projections over a disposable memory schema. Application readers
// get a read-only facade. All payment matching below is pure, no reconciliation
// writes, actual invoices/PDFs, bank connectors, delivery, auth or publication.
import { afterAll,beforeAll,expect,test,vi } from "vitest";
import { createOperationalFinanceFixture,readOnlyFixtureClient,localClub as a,foreignClub as b,fictionAccount } from "./finance-operational-fixture.mjs";
import { contacts,ledger } from "../../lib/finance/invoicing/service";
import { registerData } from "../../lib/finance/invoicing/register";
import { matchCredits } from "../../lib/finance/invoicing/receivables";
import { calculateFamily } from "../../lib/finance/invoicing/household";
import { accounts } from "../../app/(admin)/dashboard/finance/invoices/PartyRegister";
import { readBankOverview,readPilotStatus } from "../../app/(admin)/dashboard/finance/invoices/bank-read";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";
const mocked = vi.hoisted(()=>({ db:null }));
vi.mock("server-only",()=>({}));
vi.mock("@/auth",()=>({auth:()=>{throw Error("Unexpected request auth in offline fixture")}}));
vi.mock("@/lib/db/prisma",()=>({get prisma(){return mocked.db}}));
vi.mock("../../app/(admin)/dashboard/finance/invoices/register-actions",()=>({saveRegister:()=>{throw Error("Unexpected write action in offline fixture")}}));
vi.mock("@/lib/finance/invoicing/blink",()=>({
  providers:()=>[{id:"offline-fixture"}],
  providersForTenant:()=>[{id:"offline-fixture",name:"Fictional bank"}],
}));

let fixture,db;
const ctx = (tenantId=a, extras=[], denied=[]) => ({
  tenantId,userId:"fictional-reader",permissionKeys:new Set([P.FINANCE_VIEW,P.FINANCE_ADMIN,...extras]),deniedPermissionKeys:new Set(denied),
});
const full = tenant => ctx(tenant,[P.PEOPLE_VIEW,P.SPONSORING_VIEW,P.FINANCE_COMMITMENT_APPROVE]);
const key = (tenant,suffix) => "member:"+tenant+"-"+suffix;
const sorted = array => [...array].sort();
const total = records => records.reduce((sum,r)=>sum+r.amountMinor,0);
beforeAll(async()=>{fixture=await createOperationalFinanceFixture();db=mocked.db=readOnlyFixtureClient(fixture.db)});
afterAll(async()=>fixture?.close());

test.each([[a,1],[b,10]])("actual register rows, invoices and source identities remain distinct for %s",async(tenant,scale)=>{
  const [data,people,rows]=await Promise.all([registerData(db,full(tenant)),contacts(db,full(tenant),undefined,true),ledger(db,full(tenant))]);
  expect(data.parties).toHaveLength(5);
  expect(data.bills).toHaveLength(5);
  expect(rows).toHaveLength(7);
  expect(rows.every(row=>row.id.startsWith(tenant+"-"))).toBe(true);
  const items=accounts(data,people,rows);
  const byKey=new Map(items.map(item=>[item.key,item]));
  expect(byKey.size).toBe(items.length);
  expect(byKey.get(key(tenant,"adult"))).toMatchObject({master:{id:"linked-member"},contact:{key:key(tenant,"adult")},invoices:[{id:tenant+"-family",amountMinor:114000*scale}]});
  expect(byKey.get("sponsor:"+tenant+"-sponsor")).toMatchObject({master:{id:"linked-sponsor"},contact:{billingAddressSource:"sponsor"},invoices:[{id:tenant+"-sponsor",amountMinor:25000*scale}]});
  expect(byKey.get("party:same-party").invoices.map(r=>r.status).sort()).toEqual(["OPEN","PAID","VOID"]);
  expect(byKey.get("party:same-party").bills.map(r=>r.currency).sort()).toEqual(["CHF","EUR"]);
  expect([...byKey.keys()].filter(k=>k.startsWith("single:")).sort()).toEqual(["single:"+tenant+"-manual-1","single:"+tenant+"-manual-2"]);
  expect(total(rows.filter(r=>r.status==="OPEN"))).toBe(156000*scale);
  expect(total(rows.filter(r=>r.status==="OPEN" && r.issuedOn.startsWith("2026")))).toBe(151000*scale);
  const obligations=data.bills.filter(r=>r.status==="PENDING"||r.status==="APPROVED");
  expect(total(obligations.filter(r=>r.currency==="CHF"))).toBe(80000*scale);
  expect(total(obligations.filter(r=>r.currency==="EUR"))).toBe(10000*scale);
  expect(JSON.stringify({data,people,rows})).not.toContain(tenant===a?b:a);
  expect(rows.find(r=>r.id===tenant+"-settled").events.map(e=>e.kind)).toEqual(["PAID","ISSUED"]);
  expect(data.bills.find(r=>r.id==="pending-self").canApprove).toBe(false);
  expect(data.bills.find(r=>r.id==="pending-other").canApprove).toBe(true);
});

test("active membership, multiple classifications and household candidates feed one real pricing preview",async()=>{
  const people=await contacts(db,full(a),undefined,true);
  const family=people.filter(p=>p.key.startsWith("member:"));
  expect(sorted(family.map(p=>p.key))).toEqual(sorted(["adult","child1","child2"].map(id=>key(a,id))));
  const adult=family.find(p=>p.key===key(a,"adult"));
  expect(sorted(adult.categories)).toEqual(["ACTIVE_MEMBER","PASSIVE_MEMBER"]);
  expect(adult.email).toBe("linked-member@example.invalid");
  for(const member of family)expect(sorted(member.relatedKeys)).toEqual(sorted(family.map(p=>p.key)));
  const rules=[["Aktive",50000],["Junioren",40000],["Kinder",30000]].map(([name,amountMinor])=>({name,amountMinor,category:"",min:null,max:null,team:"",discount:0}));
  const plan={season:"2026/27",guardian:a+"-adult",mode:"Gemeinsam",due:"2027-01-01",from:2,percent:20,later:20,fixed:0,cap:0,members:[
    {key:key(a,"adult"),tariff:"Aktive",role:"normal"},{key:key(a,"child1"),tariff:"Junioren",role:"discount"},{key:key(a,"child2"),tariff:"Kinder",role:"discount"},
  ]};
  const preview=calculateFamily(plan,people,rules);
  expect(preview).toMatchObject({gross:120000,net:114000,invoices:[{amount:114000}]});
  const invoice=(await ledger(db,full(a))).find(r=>r.id===a+"-family");
  expect(invoice.amountMinor).toBe(preview.net); // independently seeded fictional case, no issue action.
  expect(sorted(invoice.memberKeys)).toEqual(sorted(family.map(p=>p.key)));
  expect(()=>calculateFamily({...plan,members:[...plan.members,{key:key(b,"adult"),tariff:"Aktive",role:"normal"}]},people,rules)).toThrow();
});

test("source discovery is capability-bound; existing historical invoice data stays in Finance scope",async()=>{
  const [people,rows,register]=await Promise.all([contacts(db,ctx()),ledger(db,ctx()),registerData(db,ctx())]);
  expect(people.map(p=>p.key)).toEqual(["party:same-party"]);
  expect(rows.find(r=>r.id===a+"-family").memberKeys).toBeUndefined();
  expect(register.bills.every(bill=>!bill.canApprove)).toBe(true);
  expect(await contacts(db,ctx(a,[P.PEOPLE_VIEW]),[key(b,"adult"),"sponsor:"+b+"-sponsor"])).toEqual([]);
  expect(await contacts(db,ctx(),[key(a,"adult"),"sponsor:"+a+"-sponsor"])).toEqual([]);
  // Finance still carries existing billing snapshots and links, not authorization
  // to discover new People or Sponsors. This is a documented current boundary.
  expect(rows).toHaveLength(7);
  expect(register.parties.some(p=>p.source===key(a,"adult"))).toBe(true);
});

test("read-only Finance and explicit denials cannot obtain operational details",async()=>{
  const restricted={tenantId:a,userId:"fictional-reader",permissionKeys:new Set([P.FINANCE_VIEW])};
  const denyAdmin=ctx(a,[],[P.FINANCE_ADMIN]),denyView=ctx(a,[],[P.FINANCE_VIEW]);
  for(const identity of [restricted,denyAdmin,denyView]){
    // The proxy verifies authorization is checked before any database delegate.
    const unreadable=new Proxy({}, {get:()=>{throw Error("Read attempted before permission gate")}});
    await expect(ledger(unreadable,identity)).rejects.toMatchObject({status:403});
    await expect(contacts(unreadable,identity)).rejects.toMatchObject({status:403});
    await expect(registerData(unreadable,identity)).rejects.toMatchObject({status:403});
    await expect(readBankOverview(identity)).rejects.toMatchObject({status:403});
  }
  const register=await registerData(db,ctx(a,[P.FINANCE_COMMITMENT_APPROVE],[P.FINANCE_COMMITMENT_VIEW]));
  expect(register.bills.every(bill=>!bill.canApprove)).toBe(true);
});

test.each([[a,1,true],[b,10,false]])("bank-overview stored evidence is tenant-bound, latest known and masked (%s)",async(tenant,scale,own)=>{
  const result=await readBankOverview(full(tenant));
  expect(result.banks).toEqual([{id:"offline-fixture",name:"Fictional bank"}]);
  expect(result.links).toHaveLength(1);
  const [link]=result.links;
  expect(link).toMatchObject({id:tenant+"-fictional-link",own,accounts:[{suffix:"0000",date:"2026-02-01",balance:15000*scale}],
    issues:[{reason:tenant+" fictional unmatched",amount:5000*scale,suffix:"0000"}]});
  expect(link.accounts).toHaveLength(1); // unknown balance remains absent, not zero
  expect(JSON.stringify(result)).not.toMatch(/invalid-offline-account|invalid-other-account|invalid-no-token|fixture-only|actorId|fictional-other/);
  expect(JSON.stringify(result)).not.toContain(tenant===a?b:a);
  await expect(readPilotStatus({ctx:full(tenant),tenant:{id:tenant===a?b:a}})).rejects.toThrow("Verein prüfen");
});

test("exact credit suggestions isolate same reference and refuse partial, replay, duplicate and dispatched",async()=>{
  const rows=await fixture.db.clubInvoice.findMany({select:{tenantId:true,status:true,dispatch:true,amountMinor:true,issuedOn:true,reference:true}});
  const invoices=rows.map(({tenantId,...row})=>({...row,issuerId:tenantId,account:fictionAccount}));
  const credit=(fields={})=>({key:"fictional-credit",reference:"fictional-reference-family",account:fictionAccount,date:"2026-02-01",amountMinor:114000,reason:"",...fields});
  const match=(request,seen=new Set())=>matchCredits(a,request,invoices,seen);
  expect(match([credit()])[0]).toMatchObject({reason:"",row:{issuerId:a,amountMinor:114000}});
  expect(match([credit({amountMinor:1140000})])[0].reason).toBe("Betrag abweichend");
  expect(match([credit({amountMinor:10000})])[0].reason).toBe("Betrag abweichend");
  expect(match([credit({account:"different-fictional-account"})])[0].reason).toBe("Konto abweichend");
  expect(match([credit({date:"2026-01-01"})])[0].reason).toBe("Vor Rechnungsdatum");
  expect(match([credit()],new Set(["fictional-credit"]))[0].reason).toBe("Bereits verbucht");
  expect(match([credit(),credit({key:"fictional-second"})]).map(r=>r.reason)).toEqual(["Mehrfach im Auszug","Mehrfach im Auszug"]);
  expect(match([credit({reference:"fictional-reference-dispatch",amountMinor:2000})])[0].reason).toBe("Rechnung nicht verfügbar");
  expect(match([credit({reference:"fictional-reference-settled",amountMinor:30000})])[0].reason).toBe("Rechnung nicht verfügbar");
});

test("all repeated operating reads and pure matching leave seed rows and events unchanged",async()=>{
  const snapshot=async()=>({
    invoices:await fixture.db.clubInvoice.findMany({orderBy:{id:"asc"},select:{id:true,amountMinor:true,status:true,dispatch:true}}),
    events:await fixture.db.clubInvoiceEvent.count(),bills:await fixture.db.clubSupplierBill.findMany({orderBy:[{tenantId:"asc"},{id:"asc"}],select:{id:true,tenantId:true,status:true,amountMinor:true}}),
    parties:await fixture.db.clubFinanceParty.count(),statements:await fixture.db.clubBankStatement.count(),
    actuals:await fixture.db.financeActualEntry.count(),requests:await fixture.db.clubInvoiceRequest.count(),
  });
  const before=await snapshot();
  expect(before).toMatchObject({events:4,parties:10,statements:6,actuals:0,requests:0});
  expect(before.invoices).toHaveLength(14);
  expect(before.bills).toHaveLength(10);
  for(const tenant of [a,b]) {
    const run=async()=>Promise.all([ledger(db,full(tenant)),registerData(db,full(tenant)),readBankOverview(full(tenant)),contacts(db,full(tenant),undefined,true)]);
    const initial=await run();
    expect(await run()).toEqual(initial);
  }
  expect(await snapshot()).toEqual(before);
});

test("fixture readers have no access to mutation or raw SQL delegates",()=>{
  expect(()=>db.clubInvoice.create).toThrow("Non-read model operation");
  expect(()=>db.clubBankStatement.updateMany).toThrow("Non-read model operation");
  expect(()=>db.$transaction).toThrow("Non-read database operation");
  expect(()=>db.$executeRaw).toThrow("Non-read database operation");
});
