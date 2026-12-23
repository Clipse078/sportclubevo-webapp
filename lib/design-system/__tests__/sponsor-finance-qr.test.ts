import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { expect, it, vi } from "vitest";
import { contacts, issue, operate } from "@/lib/finance/invoicing/service";
import { renderClubInvoice } from "@/lib/finance/invoicing/pdf";
import { today, type Snapshot } from "@/lib/finance/invoicing/model";

// Disposable Postgres + real QR PDF renderer + fake mail transport. Never uses app DB or a mail provider.
it("reviews, issues, delivers through a fake transport and reconciles a synthetic sponsorship",async()=>{
 const pg=await PGlite.create();
 const port=40000+Math.floor(Math.random()*10000);
 const server=new PGLiteSocketServer({db:pg,port,host:"127.0.0.1"});
 let db:PrismaClient|undefined;
 try{
  await pg.exec(`
   CREATE TYPE "SponsorOrganisationStatus" AS ENUM ('ACTIVE','INACTIVE');
   CREATE TABLE "SponsorOrganisation" (id text PRIMARY KEY,"tenantId" text,name text,status "SponsorOrganisationStatus","invoiceAddress" text,"invoiceEmail" text,"invoiceStreet" text,"invoiceHouseNumber" text,"invoicePostalCode" text,"invoiceCity" text,"invoiceCountryCode" text);
   CREATE TABLE "SponsorContact" (id text PRIMARY KEY,"tenantId" text,"sponsorOrganisationId" text,"isActive" boolean,"isPrimary" boolean,email text);
   CREATE TABLE "ClubFinanceParty" (id text PRIMARY KEY,"tenantId" text,name text,email text,source text,customer boolean,archived boolean,address jsonb);
   CREATE TABLE "ClubInvoiceProfile" ("tenantId" text PRIMARY KEY,issuer jsonb,products jsonb,tariffs jsonb,"updatedBy" text,"updatedAt" timestamp);
   CREATE TABLE "SponsorEngagement" (id text PRIMARY KEY,"tenantId" text,"sponsorId" text,"amountMinor" integer,UNIQUE("tenantId",id));
   CREATE TABLE "ClubInvoice" (id text PRIMARY KEY,"tenantId" text,number text,batch text,target text,snapshot jsonb,reference text,"amountMinor" int,"issuedOn" text,"dueOn" text,status text DEFAULT 'OPEN',"sentAt" timestamp,"remindedOn" text,dispatch text,pdf bytea,"createdAt" timestamp DEFAULT now(),UNIQUE("tenantId",id),UNIQUE("tenantId",number),UNIQUE("tenantId",reference),UNIQUE("tenantId",batch,target));
   CREATE TABLE "ClubInvoiceEvent" (id text PRIMARY KEY,"tenantId" text,"invoiceId" text,"actorId" text,kind text,detail text,"createdAt" timestamp DEFAULT now());
   CREATE TABLE "ClubInvoiceRequest" (id text PRIMARY KEY,"tenantId" text,"engagementId" text,period text,state text,note text,"invoiceId" text,"requestedBy" text,"workflowVersion" int,"createdAt" timestamp DEFAULT now(),UNIQUE("tenantId","engagementId",period),UNIQUE("tenantId","invoiceId"));
   INSERT INTO "SponsorOrganisation" VALUES ('s','a','Fixture Sponsor','ACTIVE','Old unstructured address','billing@example.invalid','Teststrasse','12','4000','Basel','CH'),('other','b','Foreign Sponsor','ACTIVE',null,null,null,null,null,null,null);
   INSERT INTO "SponsorContact" VALUES ('c','a','s',true,true,'contact@example.invalid');
   INSERT INTO "ClubFinanceParty" VALUES ('p','a','Outdated','old@example.invalid','sponsor:s',true,false,'{"street":"Old","houseNumber":"4","postalCode":"4000","city":"Basel","countryCode":"CH"}');
   INSERT INTO "SponsorEngagement" VALUES ('d','a','s',30000);
   INSERT INTO "ClubInvoiceRequest" (id,"tenantId","engagementId",period,state,note,"requestedBy","workflowVersion") VALUES ('r','a','d','2026-01-01','REQUESTED','','sponsor-manager',2);
  `);
  await server.start();
  db=new PrismaClient({adapter:new PrismaPg({host:"127.0.0.1",port,user:"postgres",database:"postgres",max:1})});
  const ctx={tenantId:"a",userId:"finance-fixture",permissionKeys:new Set(["finance.view","finance.admin","sponsoring.view"])};
  const debtor=(await contacts(db,ctx,["sponsor:s","sponsor:other"]))[0];
  expect(debtor).toMatchObject({key:"sponsor:s",email:"billing@example.invalid",street:"Teststrasse",billingAddressSource:"sponsor"});
  expect(await contacts(db,ctx,["sponsor:other"])).toEqual([]);
  expect(await contacts(db,{...ctx,permissionKeys:new Set(["finance.view","finance.admin"])},["sponsor:s"])).toEqual([]);
  const issuer={name:"Fixture Club",street:"Testweg",houseNumber:"1",postalCode:"4000",city:"Basel",countryCode:"CH",iban:"CH9300762011623852957",vatId:""};
  const terms={batch:"SP-r",title:"Synthetic Cup",service:"2026-01-01",amountMinor:30000,rate:"none" as const,dueOn:"2099-01-01"};
  await db.clubInvoiceProfile.create({data:{tenantId:"a",issuer,updatedBy:"fixture"}});
  const snapshot:Snapshot={issuer,debtor,terms};
  const preview=await renderClubInvoice(snapshot,"a","preview-fixture",today().slice(0,4)+"-000000",today(),undefined,{preview:true});
  expect(Buffer.from(preview.pdf).subarray(0,4).toString()).toBe("%PDF");
  expect(await db.clubInvoice.count()).toBe(0);
  const input={issuer,terms,debtors:[debtor]};
  await expect(issue(db,ctx,input,undefined,undefined,"r",1)).rejects.toThrow();
  expect(await db.clubInvoice.count()).toBe(0);
  const [number]=await issue(db,ctx,input,undefined,undefined,"r",2);
  expect(number).toBe(today().slice(0,4)+"-000001");
  const request=await db.clubInvoiceRequest.findUniqueOrThrow({where:{id:"r"}});
  expect(request).toMatchObject({state:"ISSUED",workflowVersion:3});
  expect(request.invoiceId).toBeTruthy();
  const row=await db.clubInvoice.findUniqueOrThrow({where:{id:request.invoiceId!}});
  expect(row).toMatchObject({amountMinor:30000,status:"OPEN",sentAt:null});
  expect((row.snapshot as unknown as Snapshot).debtor.email).toBe("billing@example.invalid");
  expect(Buffer.from(row.pdf).subarray(0,4).toString()).toBe("%PDF");
  await expect(issue(db,ctx,input,undefined,undefined,"r",2)).rejects.toThrow();
  expect(await db.clubInvoice.count()).toBe(1);
  const send=vi.fn<Parameters<typeof operate>[4]>(async()=>({messageId:"fixture-only"} as Awaited<ReturnType<Parameters<typeof operate>[4]>>));
  await expect(operate(db,{...ctx,tenantId:"b"},row.id,"send",send)).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  await operate(db,ctx,row.id,"send",send);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0]).toMatchObject({to:"billing@example.invalid",attachments:[{contentType:"application/pdf"}]});
  expect((await db.clubInvoice.findUniqueOrThrow({where:{id:row.id}})).sentAt).toBeTruthy();
  await expect(operate(db,ctx,row.id,"send",send)).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
  await operate(db,ctx,row.id,"paid",send);
  expect((await db.clubInvoice.findUniqueOrThrow({where:{id:row.id}})).status).toBe("PAID");
 }finally{
  await db?.$disconnect();
  await server.stop();
  await pg.close();
 }
},90000);
