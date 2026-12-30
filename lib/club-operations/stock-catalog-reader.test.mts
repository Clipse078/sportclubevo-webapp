import { beforeAll, afterAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../scripts/stage/access-memory.mjs";
import { readFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { readStockCatalog } from "./stock-catalog-reader";
import { parseCatalogFilter } from "./stock-catalog";

const mocks=vi.hoisted(()=>({tx:vi.fn(), authority:vi.fn(), context:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("denied")}}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:mocks.tx}}));
vi.mock("./access",()=>({inventoryContext:mocks.context}));
vi.mock("./mutation-authority",()=>({currentOperationAuthority:mocks.authority}));
const ctx={t:"catalog-alpha",user:"synthetic-admin",teams:true,people:false,today:"2026-12-30",zone:"UTC"};
let fixture:Awaited<ReturnType<typeof accessDatabase>>;
beforeAll(async()=>{
  fixture=await accessDatabase();
  const {db}=fixture;
  await db.tenant.createMany({data:[{id:ctx.t,key:"catalog-alpha",name:"Alpha"},{id:"catalog-beta",key:"catalog-beta",name:"Beta"}]});
  await db.team.createMany({data:[
    {id:"alpha",slug:"alpha",category:"JUNIOREN",tenantId:ctx.t,name:"F2",isActive:true,websiteVisible:false,infoboardVisible:false},
    {id:"beta",slug:"beta",category:"JUNIOREN",tenantId:"catalog-beta",name:"Foreign team",isActive:true,websiteVisible:false,infoboardVisible:false},
  ]});
  await db.$executeRawUnsafe(readFileSync("prisma/migrations/20261225204500_club_operations/migration.sql","utf8"));
  async function insert(tenant:string,id:string,rev:number,title:string,qty:number){
    const body={title,category:"Sport",location:"Lager",minimum:2,archived:false,note:"PRIVATE NOTE",stock:{total:20,repair:1,loans:{"team:alpha":qty,"team:beta":1,"person:private":2}}};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
      VALUES(${tenant},${id},'stock',${rev},${JSON.stringify(body)}::jsonb,'synthetic','Test')`;
  }
  await insert(ctx.t,"ball",1,"Old revision",7);await insert(ctx.t,"ball",2,"Trainingsball",3);
  await insert("catalog-beta","foreign",1,"Foreign article",9);
},45000);
afterAll(async()=>fixture?.close());
beforeEach(()=>{
  mocks.tx.mockReset().mockImplementation((fn:(tx:Prisma.TransactionClient)=>Promise<unknown>,opts)=>fixture.db.$transaction(fn,opts));
  mocks.authority.mockReset().mockResolvedValue(true);
  mocks.context.mockReset().mockResolvedValue(ctx);
});
it("reads latest tenant stock and exact team distribution, including old records without lots",async()=>{
  const result=await readStockCatalog(ctx,parseCatalogFilter({}));
  expect(result).toMatchObject({ok:true,count:1,selected:{title:"Trainingsball",free:13,issued:6},
    distribution:{teams:[{id:"alpha",name:"F2",issued:3}],unresolved:1}});
  expect(JSON.stringify(result)).not.toMatch(/Foreign|Old revision|PRIVATE|person:|private|team:beta/);
  expect(mocks.authority).toHaveBeenCalledTimes(2);
});
it("does not disclose team distribution without team rights, and rejects scope revocation",async()=>{
  mocks.context.mockResolvedValueOnce({...ctx,teams:false});
  const result=await readStockCatalog({...ctx,teams:false},parseCatalogFilter({}));
  expect(result).toMatchObject({ok:true,distribution:null});
  mocks.authority.mockResolvedValueOnce(false);
  await expect(readStockCatalog(ctx,parseCatalogFilter({}))).rejects.toThrow("denied");
  mocks.context.mockResolvedValueOnce({...ctx,teams:false});
  await expect(readStockCatalog(ctx,parseCatalogFilter({}))).rejects.toThrow("denied");
});
