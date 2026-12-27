import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {PGLiteSocketServer} from "@electric-sql/pglite-socket";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {expect,it,vi} from "vitest";
import {saveRegister} from "@/app/(admin)/dashboard/finance/invoices/register-actions";
import {invoiceContext} from "../access";
import {registerData} from "../register";
import {today} from "../model";

// Fake only session and permission providers. The action, context, validation,
// tenant restrictions, persistence and approval checks run in the application.
const session=vi.hoisted(()=>({
  id:"entry", tenant:"example", admin:true, approve:true, db:null as PrismaClient|null,
}));
vi.mock("@/lib/db/prisma",()=>({get prisma(){return session.db}}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({
  getRequestAuthSession:async()=>({user:{id:session.id,activeTenantId:session.tenant}}),
}));
vi.mock("@/lib/tenants/active-tenant",()=>({
  getActiveTenant:async()=>({id:session.tenant,key:session.tenant}),
}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({
  readFreshRecordSources:async(_db:unknown,input:{userId:string;tenantId:string;tenantKey:string})=>{
    expect([input.userId,input.tenantId,input.tenantKey]).toEqual([session.id,session.tenant,session.tenant]);
    return {platform:[],denied:new Set(),tenant:["finance.view",...(session.admin?["finance.admin"]:[]),
      ...(session.approve?["finance.commitment.approve"]:[])]};
  },
}));

it("rechecks tenant, role, independent approval and payment on each server action",async()=>{
  const pg=await PGlite.create();
  const port=50000+Math.floor(Math.random()*8000);
  const server=new PGLiteSocketServer({db:pg,port,host:"127.0.0.1"});
  await server.start();
  const db=new PrismaClient({adapter:new PrismaPg({host:"127.0.0.1",port,user:"postgres",database:"postgres",max:1})});
  session.db=db;
  try{
    await pg.exec(`CREATE TABLE "Tenant" (id text primary key); INSERT INTO "Tenant" VALUES ('example'),('other');`);
    await pg.exec(readFileSync("prisma/migrations/20261213201000_club_finance_parties/migration.sql","utf8"));
    const load=async()=>registerData(db,(await invoiceContext()).ctx);
    const save=(command:unknown)=>saveRegister("example",command);
    const contact=await save({op:"save",record:{name:"Supplier Demo",customer:true,supplier:true,
      email:"example@example.invalid",street:"",houseNumber:"",postalCode:"",city:"",countryCode:"CH"}});
    expect(contact.data?.parties[0]).toMatchObject({supplier:true,customer:true});
    const day=today();
    const entry={op:"bill",id:contact.id,version:1,number:"A-001",title:"Service",
      issuedOn:day,dueOn:day,amountMinor:12000,currency:"CHF",evidence:"Test reference"};
    const created=await save(entry);
    const bill=created.data!.bills[0];
    expect(bill.canApprove).toBe(false);
    const approve={op:"approve",id:bill.id};
    expect((await save(approve)).error).toBeTruthy();
    session.id="reviewer";
    expect((await load()).bills[0].canApprove).toBe(true);
    session.tenant="other";
    expect((await load()).bills).toHaveLength(0);
    expect((await save(approve)).error).toContain("Verein gewechselt");
    session.tenant="example";
    session.approve=false;
    expect((await save(approve)).error).toBeTruthy();
    session.admin=false;
    await expect(save(approve)).rejects.toThrow();
    session.approve=session.admin=true;
    expect((await save(approve)).data?.bills[0].status).toBe("APPROVED");
    expect((await save(approve)).error).toBeTruthy();
    session.id="entry";
    const paid={op:"paid",id:bill.id,paidOn:day,note:"Synthetic receipt"};
    expect((await save(paid)).data?.bills[0].status).toBe("PAID");
    expect((await save(paid)).error).toBeTruthy();
    session.id="reviewer";
    expect((await load()).bills[0]).toMatchObject({status:"PAID",note:paid.note});
    expect(await db.clubSupplierBill.findFirstOrThrow()).toMatchObject({
      createdBy:"entry",approvedBy:"reviewer",closedBy:"entry",amountMinor:12000,
    });
  }finally{
    await db.$disconnect();
    await server.stop();
    await pg.close();
    session.db=null;
  }
},45000);
