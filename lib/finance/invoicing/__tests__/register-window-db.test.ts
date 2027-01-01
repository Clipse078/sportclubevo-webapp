import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { Prisma, type PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { assertSafeTestDatabase } from "@/lib/test/safe-test-database";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import { assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { registerPage, registerBounds, type RegisterRequest } from "../register-page";
import { registerData } from "../register";
import { registerInvoices } from "../service";

const realPostgres=process.env.SCE_REGISTER_REAL_POSTGRES === "1";
let fixture: Pick<Awaited<ReturnType<typeof accessMigratedDatabase>>,"db"|"close">;
const tenantId = "window-a";
const other = "window-b";
const actor = { tenantId, userId:"reviewer", permissionKeys:new Set<string>([
  PERMISSIONS.FINANCE_VIEW,PERMISSIONS.FINANCE_ADMIN,
]) };
const all: RegisterRequest = { role:"suppliers", search:"", filter:"all", period:null, page:1 };
const key=(i:number)=>"fixture-"+String(i).padStart(3,"0");

beforeAll(async()=>{
  if(realPostgres){
    if(process.env.CI!=="true"||process.env.APP_ENV!=="local")throw Error("CI disposable PostgreSQL only");
    assertVerificationMutationAuthorized();
    const target=assertSafeTestDatabase();
    const parsed=new URL(target);
    if(target!==process.env.DATABASE_URL_VERIFICATION||parsed.hostname!=="127.0.0.1"||parsed.port!=="5432"||parsed.pathname!=="/sce_ds2_07g_verification")throw Error("Exact disposable loopback verification database required");
    const {prisma,pool}=createSafeTestPrismaClient();
    fixture={db:prisma,async close(){try{await prisma.$disconnect();}finally{await pool.end();}}};
  }else fixture=await accessMigratedDatabase();
  const db=fixture.db;
  await db.tenant.createMany({data:[tenantId,other].map(id=>({id,key:id,name:id}))});
  await db.clubFinanceParty.createMany({data:Array.from({length:68},(_,i)=>({
    tenantId:i===67?other:tenantId,id:key(i),name:i===67?"Foreign":"Synthetic",email:"",
    address:{},identity:key(i),customer:true,supplier:true,archived:i===66,updatedBy:"fixture",
  }))});
  await db.clubSupplierBill.createMany({data:Array.from({length:66},(_,i)=>({
    tenantId,id:key(i),partyId:key(i),supplierName:"Synthetic",number:key(i),normalized:key(i),
    title:i===65?"Literal 100%_":"Season",issuedOn:i<32?"2025-03-01":"2025-04-01",dueOn:"2025-06-10",
    amountMinor:100,currency:i%2?"EUR":"CHF",evidence:"private",createdBy:"author",
    ...(i===64 ? {
      status:"PAID", approvedBy:"independent-reviewer", approvedAt:new Date("2025-04-02T12:00:00Z"),
      closedBy:"bookkeeper", closedAt:new Date("2025-04-03T12:00:00Z"),
      paidOn:"2025-04-03", note:"Synthetic payment record",
    } : {status:"PENDING"}),
  }))});
  await db.clubInvoice.createMany({data:[0,1,2,3].map(i=>({
    tenantId:i===3?other:tenantId,id:key(i),number:key(i),batch:key(i),
    target:i===2?"party:"+key(0):"manual:same",reference:key(i),amountMinor:1250,
    issuedOn:"2025-03-26",dueOn:"2025-03-31",pdf:new Uint8Array([0]),
    snapshot:{debtor:{name:i===3?"Foreign":"One-off",email:""},terms:{title:"Spring"},secret:"private"},
  }))});
},90000);
afterAll(async()=>{if(fixture)await fixture.close()});

describe("bounded tenant finance register",()=>{
  it("orders duplicate names and deadlines deterministically and scopes totals before pagination",async()=>{
    const pages=await Promise.all([1,2,3].map(page=>registerPage(fixture.db,actor,{...all,page})));
    expect(pages.map(p=>p.rows.length)).toEqual([30,30,6]);
    expect(new Set(pages.flatMap(p=>p.rows.map(r=>r.key))).size).toBe(66);
    expect(pages[0].rows[0].key).toBe("party:"+key(0));
    expect(pages[2].rows.at(-1)).toMatchObject({key:"party:"+key(64),documents:1,deadline:null,allLate:false,balances:[]});
    expect(pages[0].open).toEqual([{currency:"CHF",amountMinor:3200},{currency:"EUR",amountMinor:3300}]);
    expect(pages[1].approvals).toBe(65);
    expect(JSON.stringify(pages)).not.toMatch(/Foreign|private|evidence|createdBy/);
  });
  it("applies literal search, period, approval and archive filters before clamping the page",async()=>{
    const period={start:"2025-04",end:"2025-04",cutoff:"2025-04-30"};
    const filtered=await registerPage(fixture.db,actor,{...all,page:9,filter:"approve",period,search:"Season"});
    expect([filtered.total,filtered.page,filtered.rows.length,filtered.active,filtered.outside]).toEqual([32,2,2,34,true]);
    const match=await registerPage(fixture.db,actor,{...all,search:"%_",page:2});
    expect([match.page,match.total,match.rows[0].key]).toEqual([1,1,"party:"+key(65)]);
    const none=await registerPage(fixture.db,actor,{...all,search:"Foreign",page:2});
    expect([none.page,none.total,none.active,none.rows]).toEqual([1,0,66,[]]);
    expect((await registerPage(fixture.db,actor,{...all,filter:"archive"})).total).toBe(1);
    expect(await registerBounds(fixture.db,actor,"suppliers")).toEqual(["2025-03-01","2025-04-01"]);
  });
  it("keeps manual invoices distinct and limits detail reads to the requested account",async()=>{
    const result=await registerPage(fixture.db,actor,{...all,role:"customers",search:"One-off"});
    expect(result.rows.map(row=>row.key)).toEqual(["single:"+key(0),"single:"+key(1)]);
    expect(result.open).toEqual([{currency:"CHF",amountMinor:3750}]);
    expect(JSON.stringify(result)).not.toContain("private");
    const detail=await registerData(fixture.db,actor,true,"party:"+key(0));
    expect(detail.parties.map(p=>p.id)).toEqual([key(0)]);
    expect(detail.bills.map(b=>b.id)).toEqual([key(0)]);
    expect((await registerInvoices(fixture.db,actor,"single:"+key(1))).map(r=>r.id)).toEqual([key(1)]);
    expect(await registerInvoices(fixture.db,actor,"single:"+key(3))).toEqual([]);
  });
  it("includes only current permitted member and sponsor sources in the tenant",async()=>{
    const db=fixture.db;
    for(const id of ["active","expired","foreign"]){
      const owner=id==="foreign"?other:tenantId;
      await db.person.create({data:{id,tenantId:owner,firstName:"Directory",lastName:id}});
      await db.personMembership.create({data:{tenantId:owner,personId:id,startsAt:new Date("2020-01-01"),
        endsAt:id==="expired"?new Date("2021-01-01"):null}});
    }
    await db.sponsorOrganisation.create({data:{tenantId,id:"donor",name:"Directory sponsor"}});
    await db.sponsorContact.create({data:{tenantId,sponsorOrganisationId:"donor",firstName:"A",lastName:"B",
      isPrimary:true,email:"primary@fixture.invalid"}});
    const request: RegisterRequest={...all,role:"customers",search:"Directory"};
    expect((await registerPage(db,actor,request)).total).toBe(0);
    const both={...actor,permissionKeys:new Set([...actor.permissionKeys,PERMISSIONS.PEOPLE_VIEW,PERMISSIONS.SPONSORING_VIEW])};
    const visible=await registerPage(db,both,request);
    expect(visible.rows.map(r=>r.key)).toEqual(["member:active","sponsor:donor"]);
    expect(visible.rows[1].email).toBe("primary@fixture.invalid");
    const denied={...both,deniedPermissionKeys:new Set([PERMISSIONS.PEOPLE_VIEW])};
    expect((await registerPage(db,denied,request)).rows.map(r=>r.key)).toEqual(["sponsor:donor"]);
  });
  it("uses only stored supplier identities even for linked contacts, with exact legacy key parity",async()=>{
    const db=fixture.db;
    await db.clubFinanceParty.createMany({data:[
      {tenantId,id:"linked-supplier",source:"member:active",identity:"member:active",name:"Stored supplier",email:"supplier@fixture.invalid",address:{},customer:true,supplier:true,updatedBy:"fixture"},
      {tenantId:other,id:"linked-supplier",source:"member:active",identity:"member:active",name:"Foreign supplier",email:"foreign@fixture.invalid",address:{},customer:true,supplier:true,updatedBy:"fixture"},
      {tenantId,id:"legacy-supplier",source:"single:legacy-bill",identity:"legacy-supplier",name:"Stored legacy",email:"",address:{},customer:false,supplier:true,updatedBy:"fixture"},
    ]});
    await db.clubSupplierBill.createMany({data:[1,2].map(i=>({
      tenantId,id:"legacy-doc-"+i,partyId:"legacy-supplier",supplierName:"Stored legacy",number:"legacy-"+i,normalized:"legacy-"+i,
      title:"Legacy projection",issuedOn:"2025-03-01",dueOn:"2025-06-10",amountMinor:100,currency:"CHF",evidence:"private",createdBy:"fixture",status:"PENDING",
    }))});
    const permitted={...actor,permissionKeys:new Set([...actor.permissionKeys,PERMISSIONS.PEOPLE_VIEW,PERMISSIONS.SPONSORING_VIEW])};
    const current=await registerPage(db,permitted,{...all,search:"Stored supplier"});
    expect(current.rows).toEqual([expect.objectContaining({key:"member:active",name:"Stored supplier",email:"supplier@fixture.invalid",documents:0,singleNumber:null})]);
    expect((await registerPage(db,actor,{...all,search:"Stored supplier"})).rows).toEqual(current.rows);
    expect((await registerPage(db,permitted,{...all,search:"Directory active"})).total).toBe(0);
    expect((await registerPage(db,permitted,{...all,search:"Foreign supplier"})).total).toBe(0);
    const legacy=await registerPage(db,actor,{...all,search:"Stored legacy"});
    expect(legacy.rows).toEqual([expect.objectContaining({key:"single:legacy-bill",singleNumber:"legacy-2",documents:2,balances:[{currency:"CHF",amountMinor:200}]})]);
  });
  it("reuses complete per-account currency balances without changing overdue, archive or filtered totals",async()=>{
    const db=fixture.db;
    const tenantId="window-balanced-currencies";
    const current={...actor,tenantId};
    await db.tenant.create({data:{id:tenantId,key:tenantId,name:"Synthetic currency club"}});
    await db.clubFinanceParty.createMany({data:[
      {tenantId,id:"mixed",name:"Mixed supplier",email:"",address:{},identity:"mixed",customer:false,supplier:true,updatedBy:"fixture"},
      {tenantId,id:"archived",name:"Archived supplier",email:"",address:{},identity:"archived",customer:false,supplier:true,archived:true,updatedBy:"fixture"},
    ]});
    await db.clubSupplierBill.createMany({data:[
      {id:"late-chf",partyId:"mixed",currency:"CHF",amountMinor:100,dueOn:"2020-01-01"},
      {id:"future-chf",partyId:"mixed",currency:"CHF",amountMinor:200,dueOn:"2099-01-01"},
      {id:"late-eur",partyId:"mixed",currency:"EUR",amountMinor:300,dueOn:"2020-02-01"},
      {id:"archived-chf",partyId:"archived",currency:"CHF",amountMinor:1000,dueOn:"2020-03-01"},
    ].map(row=>({...row,tenantId,number:row.id,normalized:row.id,supplierName:"Synthetic supplier",
      title:"Mixed currencies",issuedOn:"2019-12-01",evidence:"private",createdBy:"fixture",status:"PENDING" as const}))});
    await db.clubSupplierBill.create({data:{
      tenantId,id:"paid-chf",partyId:"mixed",number:"paid-chf",normalized:"paid-chf",supplierName:"Synthetic supplier",
      title:"Paid balance excluded",issuedOn:"2019-12-01",dueOn:"2020-01-01",currency:"CHF",amountMinor:800,
      evidence:"private",createdBy:"fixture",status:"PAID",approvedBy:"reviewer",approvedAt:new Date("2019-12-02T12:00:00Z"),
      closedBy:"bookkeeper",closedAt:new Date("2019-12-03T12:00:00Z"),paidOn:"2019-12-03",note:"Synthetic payment",
    }});
    const open=[{currency:"CHF",amountMinor:300},{currency:"EUR",amountMinor:300}];
    const late=[{currency:"CHF",amountMinor:100},{currency:"EUR",amountMinor:300}];
    const result=await registerPage(db,current,all);
    expect(result.rows).toEqual([expect.objectContaining({key:"party:mixed",documents:4,deadline:"2020-01-01",allLate:false,balances:open})]);
    expect(result.open).toEqual(open);
    expect(result.late).toEqual(late);
    expect(result.approvals).toBe(3);
    const searched=await registerPage(db,current,{...all,search:"Mixed supplier"});
    expect(searched.rows).toEqual(result.rows);
    expect(searched.approvals).toBe(result.approvals);
    expect(searched.open).toEqual(result.open);
    expect(searched.late).toEqual(result.late);
    const archived=await registerPage(db,current,{...all,filter:"archive"});
    expect(archived.rows).toEqual([expect.objectContaining({key:"party:archived",documents:1,allLate:true,balances:[{currency:"CHF",amountMinor:1000}]})]);
    expect(archived.open).toEqual(open); expect(archived.late).toEqual(late);
    const absent=await registerPage(db,current,{...all,filter:"late",search:"no-such-account"});
    expect(absent.rows).toEqual([]);expect(absent.open).toEqual(open);expect(absent.late).toEqual(late);
    const outside=await registerPage(db,current,{...all,period:{start:"2020-01",end:"2020-01",cutoff:null}});
    expect(outside.rows).toEqual([]);expect(outside.open).toEqual([]);expect(outside.late).toEqual([]);expect(outside.outside).toBe(true);
  });
  it("preserves grouped and text-search parity for mixed currencies, settled and document-free accounts",async()=>{
    const db=fixture.db,tenantId="window-grouped-parity",current={...actor,tenantId};
    await db.tenant.create({data:{id:tenantId,key:tenantId,name:"Synthetic grouped parity"}});
    await db.clubFinanceParty.createMany({data:["Mixed","Settled","Empty"].map(name=>({
      tenantId,id:name,name:"Parity "+name,email:"",address:{},identity:name,customer:false,supplier:true,updatedBy:"fixture",
    }))});
    await db.clubSupplierBill.createMany({data:[
      {id:"mixed-new",partyId:"Mixed",currency:"CHF",amountMinor:200,dueOn:"2099-01-01",title:"Beta"},
      {id:"mixed-late",partyId:"Mixed",currency:"EUR",amountMinor:300,dueOn:"2020-01-01",title:"Alpha"},
      {id:"mixed-chf",partyId:"Mixed",currency:"CHF",amountMinor:100,dueOn:"2020-02-01",title:"Gamma"},
    ].map(row=>({...row,tenantId,number:row.id,normalized:row.id,supplierName:row.partyId,
      issuedOn:"2019-12-01",evidence:"private",createdBy:"fixture",status:"PENDING" as const}))});
    await db.clubSupplierBill.create({data:{
      tenantId,id:"settled",partyId:"Settled",number:"settled",normalized:"settled",supplierName:"Settled",
      title:"Historical",issuedOn:"2019-12-01",dueOn:"2020-01-01",currency:"EUR",amountMinor:800,
      evidence:"private",createdBy:"fixture",status:"PAID",approvedBy:"reviewer",approvedAt:new Date("2019-12-02T12:00:00Z"),
      closedBy:"bookkeeper",closedAt:new Date("2019-12-03T12:00:00Z"),paidOn:"2019-12-03",note:"Synthetic payment",
    }});
    // Historical supplier bills can remain when a party is no longer marked as
    // a supplier. They must not contribute to the register or its totals.
    await db.clubFinanceParty.create({data:{
      tenantId,id:"Former",name:"Parity Former supplier",email:"",address:{},identity:"Former",
      customer:true,supplier:false,updatedBy:"fixture",
    }});
    await db.clubSupplierBill.create({data:{
      tenantId,id:"former",partyId:"Former",supplierName:"Former supplier",number:"former",normalized:"former",
      title:"Former charge",issuedOn:"2019-12-01",dueOn:"2020-01-01",amountMinor:900,currency:"CHF",
      evidence:"private",createdBy:"fixture",status:"PENDING",
    }});
    const grouped=await registerPage(db,current,all),searched=await registerPage(db,current,{...all,search:"Parity"});
    expect(grouped).toEqual(searched);
    expect(grouped.approvals).toBe(3);
    expect(grouped.rows).toEqual([
      expect.objectContaining({key:"party:Mixed",documents:3,deadline:"2020-01-01",allLate:false,balances:[{currency:"CHF",amountMinor:300},{currency:"EUR",amountMinor:300}]}),
      expect.objectContaining({key:"party:Empty",documents:0,deadline:null,balances:[]}),
      expect.objectContaining({key:"party:Settled",documents:1,deadline:null,balances:[]}),
    ]);
    const title=await registerPage(db,current,{...all,search:"Alpha"});
    expect(title.rows).toEqual([grouped.rows[0]]);
    expect(title.open).toEqual(grouped.open);expect(title.late).toEqual(grouped.late);
    // Metadata must survive a zero-row window, even with only archived suppliers.
    await db.clubFinanceParty.updateMany({where:{tenantId,supplier:true},data:{archived:true}});
    const archivedOnly=await registerPage(db,current,{...all,page:9});
    expect(archivedOnly).toEqual({total:0,page:1,size:30,available:true,active:0,approvals:0,
      outside:false,open:[],late:[],rows:[]});
  });
  it("measures bounded register reads against the former whole-register projection at 900-document scale", async()=>{
    const db=fixture.db;
    const tenantId="window-scale";
    const account={...actor,tenantId};
    await db.tenant.create({data:{id:tenantId,key:tenantId,name:"Synthetic scale club"}});
    const partyKey=(n:number)=>"scale-party-"+String(n).padStart(4,"0");
    const docKey=(n:number)=>"scale-doc-"+String(n).padStart(4,"0");
    for(let offset=0;offset<300;offset+=100){
      await db.clubFinanceParty.createMany({data:Array.from({length:100},(_,i)=>{
        const id=partyKey(offset+i);
        return {tenantId,id,name:"Synthetic scale "+id,email:"",address:{},identity:id,
          customer:false,supplier:true,archived:false,updatedBy:"fixture"};
      })});
    }
    for(let offset=0;offset<900;offset+=100){
      await db.clubSupplierBill.createMany({data:Array.from({length:100},(_,i)=>{
        const n=offset+i,id=docKey(n);
        return {tenantId,id,partyId:partyKey(n%300),supplierName:"Synthetic scale "+partyKey(n%300),number:id,normalized:id,
          title:n===899?"Literal scale %_ target":"Synthetic quarterly charge",
          issuedOn:n<300?"2025-03-01":"2025-04-01",dueOn:"2025-06-10",
          amountMinor:100,currency:n%2?"EUR":"CHF",evidence:"private",createdBy:"fixture",status:"PENDING" as const};
      })});
    }

    // Both modes use the same migrated, network-free fixture. This is a database
    // projection comparison, not a browser, concurrent PostgreSQL or hosted timing.
    const baseline={ms:[] as number[],bytes:[] as number[]};
    const bounded={ms:[] as number[],bytes:[] as number[]};
    const baselineRead=async()=>{
      const start=performance.now();
      const result=await registerData(db,account);
      baseline.ms.push(performance.now()-start);
      baseline.bytes.push(Buffer.byteLength(JSON.stringify(result)));
      expect(result.parties).toHaveLength(300);
      expect(result.bills).toHaveLength(900);
    };
    let lastRawArgs:Parameters<PrismaClient["$queryRaw"]>|undefined;
    const boundedRead=async()=>{
      let rawCalls=0;
      const instrumented=new Proxy(db,{
        get(client,key){
          if(key!=="$queryRaw")return Reflect.get(client,key,client);
          return async(...args:Parameters<PrismaClient["$queryRaw"]>)=>{
            rawCalls++;
            lastRawArgs=args;
            return client.$queryRaw(...args);
          };
        },
      });
      const start=performance.now();
      const result=await registerPage(instrumented,account,all);
      expect(rawCalls).toBe(1);
      bounded.ms.push(performance.now()-start);
      bounded.bytes.push(Buffer.byteLength(JSON.stringify(result)));
      expect(result.rows).toHaveLength(30);
      expect(result.total).toBe(300);
      expect(result.approvals).toBe(900);
      expect(result.open).toEqual([{currency:"CHF",amountMinor:45000},{currency:"EUR",amountMinor:45000}]);
      expect(JSON.stringify(result)).not.toMatch(/private|evidence|createdBy|window-a|window-b/);
    };
    // Warm both query shapes repeatedly before the measured alternating samples so
    // planner and buffer-cache jitter cannot decide a 10% p75 comparison.
    for(let i=0;i<4;i++){
      await baselineRead();
      await boundedRead();
    }
    baseline.ms.length=baseline.bytes.length=bounded.ms.length=bounded.bytes.length=0;
    for(let i=0;i<20;i++){
      for(const read of i%2?[boundedRead,baselineRead]:[baselineRead,boundedRead])await read();
    }
    expect(bounded.bytes.every((bytes,i)=>bytes<baseline.bytes[i]/10)).toBe(true);
    for(const [mode,metrics] of [["whole-register",baseline],["bounded",bounded]] as const){
      const sorted=[...metrics.ms].sort((a,b)=>a-b);
      console.log("SCE_REGISTER_SCALE",JSON.stringify({database:realPostgres?"postgresql-16-loopback":"pglite-network-free",mode,accounts:300,documents:900,samples:sorted.length,
        ...(mode==="bounded"?{rawCallsPerRead:1}:{}),
        serializedBytes:metrics.bytes[0],p50:sorted[9],p75:sorted[14],p95:sorted[18],worst:sorted[19]}));
    }
    if(realPostgres){
      // Explain only after all paired samples. Retain the same ten observations,
      // one raw call per measured read and exact 10% threshold. Do not emit SQL
      // parameters or row content; the plan's operations and durations suffice.
      if(!lastRawArgs||!Array.isArray(lastRawArgs[0]))throw Error("Expected the measured tagged SQL query");
      const query=Prisma.sql(lastRawArgs[0] as unknown as TemplateStringsArray,...lastRawArgs.slice(1));
      type PlanNode={"Node Type":string;"Actual Total Time"?:number;"Actual Rows"?:number;"Actual Loops"?:number;Plans?:PlanNode[]};
      type PlanSummary={Plan:PlanNode;"Planning Time":number;"Execution Time":number};
      const [explained]=await db.$queryRaw<{"QUERY PLAN":PlanSummary[]}[]>`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${query}`;
      const plan=explained["QUERY PLAN"][0];
      const flatten=(node:PlanNode):object[]=>[{
        node:node["Node Type"],join:node["Join Type"],estimatedRows:node["Plan Rows"],ms:node["Actual Total Time"],rows:node["Actual Rows"],loops:node["Actual Loops"],
      },...(node.Plans??[]).flatMap(flatten)];
      console.log("SCE_REGISTER_QUERY_PLAN",JSON.stringify({planningMs:plan["Planning Time"],executionMs:plan["Execution Time"],nodes:flatten(plan.Plan)}));
      const p75=(values:number[])=>[...values].sort((a,b)=>a-b)[14];
      expect(p75(bounded.ms),"Exact local PostgreSQL paired p75 must not regress by more than 10%").toBeLessThanOrEqual(p75(baseline.ms)*1.1);
    }
    const first=await registerPage(db,account,all);
    const last=await registerPage(db,account,{...all,page:100});
    expect(last.page).toBe(10);
    expect(last.rows).toHaveLength(30);
    expect(first.rows.some(row=>last.rows.some(other=>other.key===row.key))).toBe(false);
    const match=await registerPage(db,account,{...all,page:10,search:"%_ target"});
    expect([match.page,match.total,match.rows[0]?.key]).toEqual([1,1,"party:"+partyKey(299)]);
    const period={start:"2025-04",end:"2025-04",cutoff:"2025-04-30"};
    const april=await registerPage(db,account,{...all,period});
    expect(april.approvals).toBe(600);
    expect(april.open).toEqual([{currency:"CHF",amountMinor:30000},{currency:"EUR",amountMinor:30000}]);
    expect(april.outside).toBe(true);
    const detail=await registerData(db,account,true,"party:"+partyKey(299));
    expect(detail.parties).toHaveLength(1);
    expect(detail.bills).toHaveLength(3);
    expect(await registerData(db,actor,true,"party:"+partyKey(299))).toEqual({parties:[],bills:[]});
  },60_000);
  it("fails closed on missing or explicitly denied rights and malformed bounds",async()=>{
    await expect(registerPage(fixture.db,{...actor,permissionKeys:new Set([PERMISSIONS.FINANCE_VIEW])},all)).rejects.toThrow();
    await expect(registerPage(fixture.db,{...actor,deniedPermissionKeys:new Set([PERMISSIONS.FINANCE_ADMIN])},all)).rejects.toThrow();
    await expect(registerPage(fixture.db,actor,{...all,page:0})).rejects.toThrow();
    await expect(registerPage(fixture.db,actor,{...all,period:{start:"2025-03",end:"2025-02",cutoff:null}})).rejects.toThrow();
  });
});
