import { beforeAll, afterAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../scripts/stage/access-memory.mjs";
import { readFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { readInventoryReport } from "./inventory-report-reader";
import { downloadInventoryReport } from "./inventory-report-actions";
import { parseReportFilter } from "./inventory-report";

const mocks=vi.hoisted(()=>({tx:vi.fn(),authority:vi.fn(),context:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("denied")}}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:mocks.tx}}));
vi.mock("./access",()=>({inventoryContext:mocks.context}));
vi.mock("./mutation-authority",()=>({currentOperationAuthority:mocks.authority}));

const ctx={t:"report-alpha",user:"synthetic-admin",teams:false,people:false,today:"2026-12-30",zone:"UTC"};
const filter=parseReportFilter("active","");
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
beforeAll(async()=>{
  fixture=await accessDatabase();
  const {db}=fixture;
  await db.tenant.createMany({data:[{id:ctx.t,key:"report-alpha",name:"Alpha"},{id:"report-beta",key:"report-beta",name:"Beta"}]});
  await db.user.create({data:{id:ctx.user,email:"synthetic@example.invalid",passwordHash:"fixture-only",firstName:"Synthetic",lastName:"Admin",isActive:true}});
  await db.$executeRawUnsafe(readFileSync("prisma/migrations/20261225204500_club_operations/migration.sql","utf8"));
  const insert=async(tenant:string,id:string,revision:number,title:string,total:number,kind="stock")=>{
    const body={title,location:"Lager",category:"Test",minimum:3,archived:false,note:"PRIVATE",responsible:"person:SECRET",
      stock:{total,repair:0,loans:{"person:SECRET":2}},lots:[{holder:"person:SECRET",quantity:2,due:"2026-12-29"}]};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
      VALUES(${tenant},${id},${kind},${revision},${JSON.stringify(body)}::jsonb,'synthetic','Test')`;
  };
  await insert(ctx.t,"stock",1,"Old revision",20);
  await insert(ctx.t,"stock",2,"Latest revision",10);
  await insert("report-beta","stock",1,"Foreign record",90);
  await insert(ctx.t,"request",1,"Other operation",50,"request");
},45000);
afterAll(async()=>fixture?.close());
beforeEach(async()=>{
  await fixture.db.auditLog.deleteMany({where:{tenantId:ctx.t}});
  mocks.tx.mockReset().mockImplementation((fn:(tx:Prisma.TransactionClient)=>Promise<unknown>,options)=>fixture.db.$transaction(fn,options));
  mocks.authority.mockReset().mockResolvedValue(true);
  mocks.context.mockReset().mockResolvedValue(ctx);
});
it("uses latest same-tenant stock only, no people/team rights required, no read-side writes",async()=>{
  const report=await readInventoryReport(ctx,filter);
  expect(report).toMatchObject({ok:true,totals:{articles:1,total:10,free:8,issued:2,late:2}});
  expect(JSON.stringify(report)).not.toMatch(/Old revision|Foreign record|Other operation|PRIVATE|SECRET/);
  expect(mocks.authority).toHaveBeenCalledTimes(2);
  expect(await fixture.db.auditLog.count()).toBe(0);
});
it("freshly authorizes an export, binds the tenant and actor and records only safe export metadata",async()=>{
  const exportResult=await downloadInventoryReport(ctx.t,ctx.user,"active","Latest");
  expect(exportResult).toMatchObject({ok:true,filename:"material-inventar-2026-12-30.csv",csv:expect.stringContaining("Latest revision")});
  expect(JSON.stringify(exportResult)).not.toMatch(/Foreign record|PRIVATE|SECRET/);
  const audits=await fixture.db.auditLog.findMany();
  expect(audits).toHaveLength(1);
  expect(audits[0]).toMatchObject({tenantId:ctx.t,actorUserId:ctx.user,moduleKey:"material",entityType:"StockReport",
    action:"EXPORT_PREPARED",metadataJson:{status:"active",filtered:true,rowCount:1,day:ctx.today,outcome:"SUCCESS"}});
  expect(JSON.stringify(audits)).not.toContain("Latest");
  await expect(downloadInventoryReport("report-beta",ctx.user,"active","")).rejects.toThrow("denied");
  await expect(downloadInventoryReport(ctx.t,"different","active","")).rejects.toThrow("denied");
});
it("denies revoked authority before reading and after the snapshot; no CSV returned",async()=>{
  mocks.authority.mockResolvedValueOnce(false);
  await expect(downloadInventoryReport(ctx.t,ctx.user,"active","")).rejects.toThrow("denied");
  expect(await fixture.db.auditLog.count()).toBe(0);
  mocks.authority.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(downloadInventoryReport(ctx.t,ctx.user,"active","")).rejects.toThrow("denied");
});
it.each([{t:"report-beta"},{user:"other"},{today:"2026-12-31"}])("denies a context switch after reading: %j", async patch=>{
  mocks.context.mockResolvedValueOnce({...ctx,...patch});
  await expect(readInventoryReport(ctx,filter)).rejects.toThrow("denied");
});
