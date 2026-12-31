import { beforeAll, afterAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../scripts/stage/access-memory.mjs";
import { readFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { readTeamInventory, readCockpitTeamInventory } from "./team-inventory-reader";

const mocks=vi.hoisted(()=>({tx:vi.fn(), authority:vi.fn(), context:vi.fn(),audit:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("denied")}}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:mocks.tx}}));
vi.mock("./access",()=>({inventoryContext:mocks.context}));
vi.mock("@/lib/audit/audit-record",()=>({writeAuditRecord:mocks.audit}));
vi.mock("./mutation-authority",()=>({currentOperationAuthority:mocks.authority}));

const ctx={t:"inv-alpha",user:"synthetic-admin",teams:true,people:false,today:"2026-12-28",zone:"UTC"};
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
beforeAll(async()=>{
  fixture=await accessDatabase();
  const {db}=fixture;
  await db.tenant.createMany({data:[
    {id:ctx.t,key:"inventory-alpha",name:"Synthetic Alpha"},
    {id:"inv-beta",key:"inventory-beta",name:"Synthetic Beta"},
  ]});
  await db.team.createMany({data:[
    {id:"alpha-team",slug:"alpha-team",category:"JUNIOREN",websiteVisible:false,infoboardVisible:false,tenantId:ctx.t,name:"Alpha F2",isActive:true},
    {id:"alpha-zero",slug:"alpha-zero",category:"JUNIOREN",websiteVisible:false,infoboardVisible:false,tenantId:ctx.t,name:"Alpha E1",isActive:true},
    {id:"beta-team",slug:"beta-team",category:"JUNIOREN",websiteVisible:false,infoboardVisible:false,tenantId:"inv-beta",name:"Foreign name",isActive:true},
  ]});
  // ClubOperation is canonical SQL-only, deliberately absent from Prisma's model schema.
  await db.$executeRawUnsafe(readFileSync("prisma/migrations/20261225204500_club_operations/migration.sql","utf8"));
  const insert=async(tenant:string,id:string,rev:number,quantity:number,holder:string,kind="stock")=>{
    const body={title:"Synthetic material",category:"Tests",location:"Lager",archived:false,
      note:"PRIVATE NOTE",movementNote:"PRIVATE HISTORY",stock:{total:100,repair:0,loans:{[holder]:quantity}},
      lots:[{holder,quantity,due:"2026-12-31"}]};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
      VALUES(${tenant},${id},${kind},${rev},${JSON.stringify(body)}::jsonb,'synthetic','Test')`;
  };
  await insert(ctx.t,"balls",1,9,"team:alpha-team");
  await insert(ctx.t,"balls",2,3,"team:alpha-team");
  await insert("inv-beta","balls",1,50,"team:beta-team");
  await insert(ctx.t,"foreign-holder",1,4,"team:beta-team");
  await insert(ctx.t,"personal",1,6,"person:private-person");
  await insert(ctx.t,"request",1,8,"team:alpha-team","request");
},45000);
afterAll(async()=>fixture?.close());
beforeEach(()=>{
  mocks.tx.mockReset().mockImplementation((fn:(tx:Prisma.TransactionClient)=>Promise<unknown>,opts)=>fixture.db.$transaction(fn,opts));
  mocks.authority.mockReset().mockResolvedValue(true);
  mocks.context.mockReset().mockResolvedValue(ctx);
  mocks.audit.mockReset().mockResolvedValue(undefined);
});
it("reads latest same-tenant stock revisions only and never outputs person IDs, foreign names, historical notes, or extra totals",async()=>{
  const result=await readTeamInventory(ctx);
  expect(result).toMatchObject({ok:true,unresolvedQuantity:4,groups:expect.arrayContaining([
    expect.objectContaining({id:"alpha-team",quantity:3,soon:3,items:[expect.objectContaining({id:"balls",quantity:3})]}),
    expect.objectContaining({id:"alpha-zero",quantity:0,items:[]}),
  ])});
  expect(JSON.stringify(result)).not.toMatch(/beta-team|Foreign name|PRIVATE|private-person|request/);
  expect(mocks.tx).toHaveBeenCalledExactlyOnceWith(expect.any(Function),{isolationLevel:"RepeatableRead"});
  expect(mocks.authority).toHaveBeenCalledTimes(2);
  expect(await fixture.db.$queryRaw`SELECT count(*)::int AS count FROM "ClubOperation"`).toEqual([{count:6}]);
});
it("rejects missing team authority before any transaction and fresh authority before data reads",async()=>{
  await expect(readTeamInventory({...ctx,teams:false})).rejects.toThrow("denied");
  expect(mocks.tx).not.toHaveBeenCalled();
  mocks.authority.mockResolvedValueOnce(false);
  await expect(readTeamInventory(ctx)).rejects.toThrow("denied");
  expect(mocks.context).not.toHaveBeenCalled();
});
it.each([{t:"inv-beta"},{user:"other"},{teams:false},{today:"2026-12-29"}])("rejects a changed own-account context after the read: %j",async patch=>{
  mocks.context.mockResolvedValueOnce({...ctx,...patch});
  await expect(readTeamInventory(ctx)).rejects.toThrow("denied");
});
it("rechecks permission after query and denies revocation",async()=>{
  mocks.authority.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(readTeamInventory(ctx)).rejects.toThrow("denied");
});

it("reads exact selected team from latest canonical stock only; no other tenant or holder information",async()=>{
  const result=await readCockpitTeamInventory(ctx,"alpha-team");
  expect(result).toMatchObject({ok:true,unresolvedQuantity:0,groups:[{id:"alpha-team",quantity:3,items:[{id:"balls",quantity:3}]}]});
  expect(JSON.stringify(result)).not.toMatch(/alpha-zero|beta-team|Foreign name|PRIVATE|personal|foreign-holder/);
  const empty=await readCockpitTeamInventory(ctx,"alpha-zero");
  expect(empty).toMatchObject({ok:true,groups:[{id:"alpha-zero",quantity:0,items:[]}]});
  await expect(readCockpitTeamInventory(ctx,"beta-team")).rejects.toThrow("denied");
});
it("denies missing and revoked authority on the selected-team route",async()=>{
  await expect(readCockpitTeamInventory({...ctx,teams:false},"alpha-team")).rejects.toThrow("denied");
  expect(mocks.tx).not.toHaveBeenCalled();
  mocks.authority.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(readCockpitTeamInventory(ctx,"alpha-team")).rejects.toThrow("denied");
});

it("audits only a valid, nonempty scoped team report and rejects unauthorized export",async()=>{
  await readCockpitTeamInventory(ctx,"alpha-team","");
  expect(mocks.audit).toHaveBeenCalledExactlyOnceWith(expect.anything(),expect.objectContaining({tenantId:ctx.t,actorUserId:ctx.user,action:"EXPORT_PREPARED",metadataJson:{day:ctx.today,seasonFiltered:false}}));
  mocks.audit.mockClear();
  await readCockpitTeamInventory(ctx,"alpha-team","unknown-season");
  expect(mocks.audit).not.toHaveBeenCalled();
  await expect(readCockpitTeamInventory(ctx,"beta-team","")).rejects.toThrow("denied");
  expect(mocks.audit).not.toHaveBeenCalled();
});
