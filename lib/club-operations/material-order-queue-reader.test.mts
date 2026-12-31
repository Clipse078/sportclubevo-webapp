import {beforeAll,afterAll,beforeEach,expect,it,vi} from "vitest";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {accessDatabase} from "../../scripts/stage/access-memory.mjs";
import {readFileSync} from "node:fs";
import type {Prisma} from "@prisma/client";
import {readMaterialQueue} from "./material-order-queue-reader";
import {buildMaterialQueue,MATERIAL_QUEUE_LIMIT,type QueueInput} from "./material-order-queue";
import {MaterialOrderQueue} from "./MaterialOrderQueue";
const mocks=vi.hoisted(()=>({tx:vi.fn(),authority:vi.fn(),context:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("denied")}}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:mocks.tx}}));
vi.mock("./access",()=>({inventoryContext:mocks.context}));
vi.mock("./mutation-authority",()=>({currentOperationAuthority:mocks.authority}));
const ctx={t:"orders-alpha",user:"synthetic-admin",teams:true,people:true,today:"2026-12-30",zone:"UTC"};
const material={article:"ball",title:"Training ball · Lager",team:"alpha",teamName:"F2",teamSeasonId:"alpha-season",personId:"PRIVATE PERSON",quantity:5,due:"2027-01-30",reservationId:"partial",shortage:{reservedAtSubmission:2,missingAtSubmission:3}};
const stock={total:6,repair:0,loans:{"person:PRIVATE-HOLDER":2},reservations:{partial:2,unassigned:1}};
let fixture:Awaited<ReturnType<typeof accessDatabase>>;
beforeAll(async()=>{
  fixture=await accessDatabase();const {db}=fixture;
  await db.tenant.createMany({data:[{id:ctx.t,key:"orders-alpha",name:"Alpha"},{id:"orders-beta",key:"orders-beta",name:"Beta"}]});
  await db.team.createMany({data:[{id:"alpha",slug:"alpha",category:"JUNIOREN",tenantId:ctx.t,name:"F2",isActive:true},
    {id:"beta",slug:"beta",category:"JUNIOREN",tenantId:"orders-beta",name:"Foreign team",isActive:true}]});
  await db.season.create({data:{id:"orders-season",key:"orders-season",name:"2026/27",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  await db.teamSeason.createMany({data:[{id:"alpha-season",teamId:"alpha",seasonId:"orders-season",displayName:"Annual"},{id:"beta-season",teamId:"beta",seasonId:"orders-season",displayName:"Foreign season"}]});
  await db.$executeRawUnsafe(readFileSync("prisma/migrations/20261225204500_club_operations/migration.sql","utf8"));
  async function insert(tenant:string,id:string,revision:number,kind:string,body:object){
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
      VALUES(${tenant},${id},${kind},${revision},${JSON.stringify(body)}::jsonb,'fixture','Test')`;
  }
  await insert(ctx.t,"ball",1,"stock",{title:"Old article",location:"Lager",stock:{total:100,repair:0,loans:{}}});
  await insert(ctx.t,"ball",2,"stock",{title:"Training ball",location:"Lager",stock,note:"PRIVATE STOCK NOTE"});
  await insert("orders-beta","ball",1,"stock",{title:"Foreign article",location:"Lager",stock});
  const request={title:"F2 order",note:"PRIVATE REQUEST NOTE",state:"submitted",owner:"other",reviewer:ctx.user,material};
  await insert(ctx.t,"partial",1,"request",request);
  await insert(ctx.t,"wrong-reviewer",1,"request",{...request,title:"Reviewer mismatch",assignedReviewer:"other-reviewer",material:{...material,reservationId:undefined,shortage:undefined}});
  await insert(ctx.t,"own-zero",1,"request",{...request,title:"Own order",owner:ctx.user,reviewer:"other",material:{...material,quantity:4,reservationId:undefined,shortage:{reservedAtSubmission:0,missingAtSubmission:4}}});
  await insert(ctx.t,"unassigned",1,"request",{...request,title:"UNASSIGNED PRIVATE",reviewer:"someone-else"});
  await insert(ctx.t,"closed",1,"request",{...request,title:"CLOSED PRIVATE"});
  await insert(ctx.t,"closed",2,"request",{...request,state:"rejected"});
  await insert(ctx.t,"draft",1,"request",{...request,state:"draft",title:"DRAFT PRIVATE"});
  await insert("orders-beta","partial",1,"request",{...request,title:"FOREIGN PRIVATE"});
  await insert(ctx.t,"foreign-context",1,"request",{...request,title:"Invalid scope",material:{...material,article:"foreign-id",title:"Foreign request article",team:"beta",teamName:"Foreign team",teamSeasonId:"beta-season",reservationId:undefined,shortage:undefined}});
},45000);
afterAll(async()=>fixture?.close());
beforeEach(()=>{
  mocks.tx.mockReset().mockImplementation((fn:(tx:Prisma.TransactionClient)=>Promise<unknown>,opts)=>fixture.db.$transaction(fn,opts));
  mocks.authority.mockReset().mockResolvedValue(true);
  mocks.context.mockReset().mockResolvedValue(ctx);
});
it("reads only own or assigned submitted requests from the latest revision with safe stock-first projections",async()=>{
  const result=await readMaterialQueue(ctx);
  if(!result.ok)throw Error("queue failed");
  expect(result.rows).toHaveLength(4);
  expect(result.rows.find(r=>r.id==="wrong-reviewer")).toMatchObject({status:"review",held:null,free:null,missing:null});
  expect(JSON.stringify(result)).not.toContain("other-reviewer");
  expect(result.rows.find(r=>r.id==="partial")).toMatchObject({title:"F2 order",quantity:5,held:2,free:1,missing:2,status:"shortage",teamName:"F2",seasonName:"2026/27"});
  expect(result.rows.find(r=>r.id==="own-zero")).toMatchObject({mine:true,held:0,free:1,missing:3,status:"shortage"});
  expect(result.rows.find(r=>r.id==="foreign-context")).toMatchObject({teamName:"Team nicht verfügbar",article:"Artikel nicht verfügbar",status:"review",held:null,free:null});
  expect(JSON.stringify(result)).not.toMatch(/PRIVATE|Foreign|Old article|person:|beta-season|foreign-id/);
  expect(mocks.authority).toHaveBeenCalledTimes(2);
  const markup=renderToStaticMarkup(createElement(MaterialOrderQueue,{result,params:{anfrage:"partial",status:"shortage"},zone:ctx.zone}));
  expect(markup).toContain("Lager zuerst");expect(markup).toContain("Fehlmenge 2");expect(markup).toContain("Freigabe prüfen");
  expect(markup).not.toMatch(/Invalid scope|type="checkbox"|PRIVATE/);
});
it("denies absent, changed or revoked authority before or after the read",async()=>{
  await expect(readMaterialQueue({...ctx,people:false})).rejects.toThrow("denied");
  expect(mocks.tx).not.toHaveBeenCalled();
  mocks.authority.mockResolvedValueOnce(false);
  await expect(readMaterialQueue(ctx)).rejects.toThrow("denied");
  mocks.context.mockResolvedValueOnce({...ctx,t:"orders-beta"});
  await expect(readMaterialQueue(ctx)).rejects.toThrow("denied");
  mocks.authority.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(readMaterialQueue(ctx)).rejects.toThrow("denied");
});
it("reports limits and refuses inconsistent reservations rather than promising stock",()=>{
  const row:QueueInput={id:"partial",title:"F2 order",changed:new Date(),mine:false,workflowValid:true,material};
  const articles=[{id:"ball",body:{title:"Training ball",location:"Lager",stock:{...stock,reservations:{partial:1}}}}];
  const teams=[{id:"alpha",name:"F2",isActive:true}];
  const seasons=[{id:"alpha-season",teamId:"alpha",status:"ACTIVE",season:{id:"orders-season",name:"2026/27"}}];
  expect(buildMaterialQueue([row],articles,teams,seasons,ctx.today)).toMatchObject({ok:true,rows:[{held:null,free:null,status:"review"}]});
  expect(buildMaterialQueue(Array.from({length:MATERIAL_QUEUE_LIMIT+1},()=>row),articles,teams,seasons,ctx.today)).toEqual({ok:false,reason:"limit"});
  expect(buildMaterialQueue([{...row,material:{...material,quantity:-1}}],articles,teams,seasons,ctx.today)).toEqual({ok:false,reason:"integrity"});
});

it("does not advertise a ready issue when the independent reviewer or custody ledger is inconsistent",()=>{
  const row:QueueInput={id:"partial",title:"F2 order",changed:new Date(),mine:false,workflowValid:true,material};
  const item={id:"ball",body:{title:"Training ball",location:"Lager",stock:{total:10,repair:0,loans:{"person:PRIVATE-HOLDER":2},reservations:{partial:2}}}};
  const teams=[{id:"alpha",name:"F2",isActive:true}];
  const seasons=[{id:"alpha-season",teamId:"alpha",status:"ACTIVE",season:{id:"orders-season",name:"2026/27"}}];
  expect(buildMaterialQueue([row],[item],teams,seasons,ctx.today)).toMatchObject({ok:true,rows:[{status:"ready",free:6,held:2,missing:0}]});
  const broken={...item,body:{...item.body,lots:[{holder:"person:PRIVATE-HOLDER",quantity:1,due:"2027-01-01"}]}};
  const result=buildMaterialQueue([row],[broken],teams,seasons,ctx.today);
  expect(result).toMatchObject({ok:true,rows:[{status:"review",free:null,held:null,missing:null}]});
  expect(JSON.stringify(result)).not.toContain("PRIVATE-HOLDER");
  expect(buildMaterialQueue([{...row,workflowValid:false}],[item],teams,seasons,ctx.today)).toMatchObject({ok:true,rows:[{status:"review",free:null,held:null,missing:null}]});
});

it("preserves exact serial label and refuses impossible serialized or consumable procurement readiness",()=>{
  const row:QueueInput={id:"partial",title:"Serial",changed:new Date(),mine:false,workflowValid:true,material:{...material,title:"Camera · CAM-01 · Lager",quantity:1,shortage:undefined}};
  const item={id:"ball",body:{title:"Camera",location:"Lager",trackingMode:"serialized" as const,serialNumber:"CAM-01",stock:{total:1,repair:0,loans:{},reservations:{partial:1}}}};
  const teams=[{id:"alpha",name:"F2",isActive:true}];
  const seasons=[{id:"alpha-season",teamId:"alpha",status:"ACTIVE",season:{id:"orders-season",name:"2026/27"}}];
  expect(buildMaterialQueue([row],[item],teams,seasons,ctx.today)).toMatchObject({ok:true,rows:[{article:"Camera · CAM-01 · Lager",status:"ready",held:1,free:0}]});
  expect(buildMaterialQueue([{...row,material:{...row.material,quantity:2,shortage:{reservedAtSubmission:1,missingAtSubmission:1}}}],[item],teams,seasons,ctx.today)).toMatchObject({ok:true,rows:[{status:"review",held:null}]});
  const consumable={...item,body:{...item.body,trackingMode:"consumable" as const,serialNumber:undefined}};
  expect(buildMaterialQueue([{...row,material:{...row.material,title:"Camera · Lager"}}],[consumable],teams,seasons,ctx.today)).toMatchObject({ok:true,rows:[{status:"review",held:null}]});
});
