import {afterAll,beforeAll,beforeEach,describe,it,expect,vi} from "vitest";
import type {Prisma} from "@prisma/client";
import {accessMigratedDatabase} from "../../scripts/stage/access-memory.mjs";
import {readStockBatch,saveStockBatch,findBatchHolders,readTeamStockBatch,saveTeamStockBatch,readTeamSeasonStockBatch,saveTeamSeasonStockBatch} from "./inventory-batch-actions";
import {parseBatch,BATCH_LIMIT,type BatchRow} from "./inventory-batch";
import {inventoryNotices} from "./operation-feedback";
import type {Inventory} from "./inventory";

const mocks=vi.hoisted(()=>({context:vi.fn(),authority:vi.fn(),refresh:vi.fn(),tx:vi.fn(),read:vi.fn(),
  person:{findFirst:vi.fn(),findMany:vi.fn()},team:{findFirst:vi.fn()},teamSeason:{findMany:vi.fn(),findFirst:vi.fn()}}));
vi.mock("server-only",()=>({}));
vi.mock("next/navigation",()=>({notFound:()=>{throw Error("denied")},redirect:(href:string)=>{throw Error("redirect:"+href)}}));
vi.mock("next/cache",()=>({revalidatePath:mocks.refresh}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:mocks.tx,$queryRaw:mocks.read,person:mocks.person,team:mocks.team,teamSeason:mocks.teamSeason}}));
vi.mock("./access",()=>({inventoryContext:mocks.context}));
vi.mock("./mutation-authority",()=>({currentOperationAuthority:mocks.authority,concurrentOperation:(e:{code?:string})=>e?.code==="P2034"}));
const tenant="batch-a",foreign="batch-b",actor="synthetic-admin",team="team:batch-team-a",person="person:batch-person-a";
const context={t:tenant,user:actor,teams:true,people:true,today:"2026-12-29",zone:"UTC"};
const path="/vereinsleitung/material?notice=batch#inventory";
let fixture:Awaited<ReturnType<typeof accessMigratedDatabase>>;
const stock=(title:string,patch:Partial<Inventory>={}):Inventory=>({title,category:"Training",location:"Lager",note:"PRIVATE",detail:"SECRET",
  minimum:1,archived:false,stock:{total:10,repair:1,loans:{[team]:3,"team:other":1}},
  lots:[{holder:team,quantity:1,due:"2026-12-28"},{holder:team,quantity:2,due:"2027-01-05"},{holder:"team:other",quantity:1,due:""}],...patch});
async function insert(db:Pick<Prisma.TransactionClient,"$executeRaw">,t:string,id:string,revision:number,body:Inventory,kind="stock"){
  await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
    VALUES(${t},${id},${kind},${revision},${JSON.stringify(body)}::jsonb,'fixture','Seed')`;
}
async function latest(){
  return fixture.db.$queryRaw<{id:string;revision:number;body:Inventory;action:string;actor:string}[]>`
    SELECT DISTINCT ON(id) id,revision,body,action,actor FROM "ClubOperation" WHERE tenant=${tenant} AND kind='stock' ORDER BY id,revision DESC`;
}
const row=(id:string,patch:Partial<BatchRow>={}):BatchRow=>({id,revision:1,quantity:1,action:"issue",returnDue:"",...patch});
function form(rows:BatchRow[],holder=team,due="2027-01-05",note=""){
  const f=new FormData();f.set("rows",JSON.stringify(rows));f.set("holder",holder);f.set("due",due);f.set("movementNote",note);f.set("_inline","yes");if(holder.startsWith("team:")&&["issue","handover"].includes(rows[0]?.action)){f.set("teamSeasonId","batch-season-a");f.set("custodian",person);}return f;
}
const save=(f:FormData)=>saveStockBatch(tenant,actor,f);
const fail=(code:keyof typeof inventoryNotices)=>({message:inventoryNotices[code],stale:code==="stale"});
beforeAll(async()=>{
  fixture=await accessMigratedDatabase();
  const {db}=fixture;
  await db.tenant.createMany({data:[{id:tenant,key:tenant,name:"Synthetic A"},{id:foreign,key:foreign,name:"Synthetic B"}]});
  await db.team.createMany({data:[
    {id:"batch-team-a",slug:"team-a",name:"Synthetic A",tenantId:tenant,category:"JUNIOREN",isActive:true},
    {id:"batch-team-inactive",slug:"team-inactive",name:"Retired",tenantId:tenant,category:"JUNIOREN",isActive:false},
    {id:"batch-team-b",slug:"team-b",name:"Foreign",tenantId:foreign,category:"JUNIOREN",isActive:true}
  ]});
  await db.season.createMany({data:[{id:"batch-season-1",key:"batch-season-1",name:"Synthetic first season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")},{id:"batch-season-2",key:"batch-season-2",name:"Synthetic next season",startDate:new Date("2027-07-01"),endDate:new Date("2028-06-30")}]});
  await db.teamSeason.createMany({data:[{id:"batch-season-a",teamId:"batch-team-a",seasonId:"batch-season-1",displayName:"Synthetic current"},{id:"batch-season-next",teamId:"batch-team-a",seasonId:"batch-season-2",displayName:"Synthetic next"},{id:"batch-season-foreign",teamId:"batch-team-b",seasonId:"batch-season-1",displayName:"Foreign"}]});
  await db.person.createMany({data:[
    {id:"batch-person-a",tenantId:tenant,firstName:"Synthetic",lastName:"Active",isActive:true},
    {id:"batch-person-inactive",tenantId:tenant,firstName:"Synthetic",lastName:"Retired",isActive:false},
    {id:"batch-person-b",tenantId:foreign,firstName:"Synthetic",lastName:"Foreign",isActive:true}
  ]});
},90000);
afterAll(async()=>fixture?.close());
beforeEach(async()=>{
  const {db}=fixture;
  vi.resetAllMocks();
  mocks.context.mockResolvedValue(context);mocks.authority.mockResolvedValue(true);
  mocks.tx.mockImplementation((fn,opts)=>db.$transaction(fn,opts));
  mocks.read.mockImplementation((query:TemplateStringsArray|Prisma.Sql,...values:unknown[])=>db.$queryRaw(query,...values));
  mocks.teamSeason.findMany.mockImplementation(args=>db.teamSeason.findMany(args));
  mocks.teamSeason.findFirst.mockImplementation(args=>db.teamSeason.findFirst(args));
  mocks.team.findFirst.mockImplementation(args=>db.team.findFirst(args));
  mocks.person.findFirst.mockImplementation(args=>db.person.findFirst(args));
  mocks.person.findMany.mockImplementation(args=>db.person.findMany(args));
  await db.$executeRaw`DELETE FROM "ClubOperation" WHERE tenant IN (${tenant},${foreign})`;
  await insert(db,tenant,"ball",1,stock("Ball"));
  await insert(db,tenant,"shirt",1,stock("Shirt"));
  await insert(db,tenant,"archived",1,stock("Archived",{archived:true}));
  await insert(db,tenant,"sample",1,stock("Sample",{sample:true}));
  await insert(db,tenant,"retired",1,stock("Retired",{stock:{total:4,repair:0,loans:{"team:batch-team-inactive":2}},
    lots:[{holder:"team:batch-team-inactive",quantity:2,due:""}]}));
  await insert(db,tenant,"request",1,stock("Private request"),"request");
  await insert(db,foreign,"foreign",1,stock("Foreign"));
});

describe("batch parser",()=>{
  it("rejects duplicate, overflowing, malformed and mixed operation rows",()=>{
    for(const rows of [[row("ball"),row("ball")], Array.from({length:BATCH_LIMIT+1},(_,i)=>row("id-"+i)),
      [row("ball",{quantity:1.2})],[row("ball",{quantity:0})],[row("ball",{revision:0})],
      [row("ball",{revision:2147483647})],[row("ball",{id:"foo?bar"})],
      [row("ball"),row("shirt",{action:"return"})],[row("ball",{returnDue:"undated"})]]){
      expect(parseBatch(form(rows))).toBeNull();
    }
    const duplicated=form([row("ball")]);duplicated.append("holder",team);expect(parseBatch(duplicated)).toBeNull();
    expect(parseBatch(form([row("ball")],"team:foreign#id"))).toBeNull();
    expect(parseBatch(form([row("ball")]))).toMatchObject({holder:team,rows:[row("ball")]});
  });
});

describe("real migrated stock batch",()=>{
  it("selects only eligible latest tenant stock, projects no loan keys or private fields, and bounds lookup",async()=>{
    await insert(fixture.db,tenant,"ball",2,stock("Ball current"));
    expect(await readTeamStockBatch(tenant,actor,"batch-team-a","team:batch-team-inactive",false,"")).toEqual({ok:false});
    const issued=await readTeamStockBatch(tenant,actor,"batch-team-a",team,true,"ball");
    expect(issued).toMatchObject({ok:true,more:false,seasons:[{id:"batch-season-next",name:"Synthetic next season"},{id:"batch-season-a",name:"Synthetic first season"}],articles:[{id:"ball",revision:2,name:"Ball current · Lager",quantity:5,dates:[]}]});
    expect(JSON.stringify(issued)).not.toMatch(/PRIVATE|SECRET|team:other|foreign/);
    const returned=await readStockBatch(tenant,actor,team,false,"");
    expect(returned).toMatchObject({ok:true,articles:[{id:"ball",quantity:3,dates:[["2026-12-28",1],["2027-01-05",2]]},{id:"shirt",quantity:3}]});
    expect(await readStockBatch(tenant,actor,"team:batch-team-b",true,"")).toEqual({ok:false});
    expect(await readStockBatch(tenant,actor,team,true,"x".repeat(101))).toEqual({ok:false});
    await fixture.db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
      SELECT ${tenant},'bounded-'||n,'stock',1,${JSON.stringify(stock("Bounded stock"))}::jsonb,'fixture','Seed'
      FROM generate_series(1,101) n`;
    const bounded=await readStockBatch(tenant,actor,team,true,"bounded stock");
    expect(bounded).toMatchObject({ok:true,more:true});
    expect(bounded.ok&&bounded.articles).toHaveLength(100);
  });
  it("starts the authorised destination-season read while stock is pending, without weakening scope checks",async()=>{
    mocks.authority.mockResolvedValueOnce(false);
    expect(await readStockBatch(tenant,actor,team,true,"ball")).toEqual({ok:false});
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.teamSeason.findMany).not.toHaveBeenCalled();
    mocks.authority.mockClear();
    let releaseStock!:()=>void;
    const gate=new Promise<void>(resolve=>{releaseStock=resolve;});
    mocks.read.mockImplementationOnce(async (query:TemplateStringsArray|Prisma.Sql,...values:unknown[])=>{
      await gate;
      return fixture.db.$queryRaw(query,...values);
    });
    const pending=readStockBatch(tenant,actor,team,true,"ball");
    try {
      await vi.waitFor(()=>{
        expect(mocks.read).toHaveBeenCalledOnce();
        expect(mocks.teamSeason.findMany).toHaveBeenCalledWith(expect.objectContaining({
          where:{teamId:"batch-team-a",team:{tenantId:tenant,isActive:true},status:"ACTIVE"},
        }));
      });
      expect(mocks.authority).toHaveBeenCalledOnce();
      expect(mocks.team.findFirst).toHaveBeenCalledOnce();
    } finally {
      releaseStock();
      await pending;
    }
    expect(await pending).toMatchObject({ok:true,articles:[{id:"ball"}],seasons:[{id:"batch-season-next"},{id:"batch-season-a"}]});
    expect(mocks.authority).toHaveBeenCalledTimes(2);
    expect(mocks.team.findFirst).toHaveBeenCalledTimes(2);
  });
  it("does not expose stale scope, revoked rights or changed account after lookup",async()=>{
    mocks.context.mockResolvedValueOnce(context).mockResolvedValueOnce({...context,user:"other"});
    expect(await readStockBatch(tenant,actor,team,true,"")).toEqual({ok:false});
    mocks.authority.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect(await readStockBatch(tenant,actor,team,true,"")).toEqual({ok:false});
    mocks.context.mockResolvedValueOnce({...context,teams:false});
    expect(await readStockBatch(tenant,actor,team,true,"")).toEqual({ok:false});
    expect(await findBatchHolders(tenant,actor,true,"Synthetic")).toEqual([{id:person,name:"Synthetic Active"}]);
    expect(await findBatchHolders(tenant,actor,false,"Synthetic")).toEqual([{id:person,name:"Synthetic Active"},{id:"person:batch-person-inactive",name:"Synthetic Retired"}]);
    mocks.context.mockResolvedValueOnce(context).mockResolvedValueOnce({...context,people:false});
    expect(await findBatchHolders(tenant,actor,false,"Synthetic")).toEqual([]);
  });
  it("atomically issues multiple articles, preserves other custody and records same batch audit correlation",async()=>{
    const input=form([row("ball",{quantity:2}),row("shirt",{quantity:4})]);
    expect(await saveTeamStockBatch(tenant,actor,"batch-team-inactive",input)).toEqual(fail("holder"));
    expect((await latest()).find(r=>r.id==="ball")?.revision).toBe(1);
    await expect(saveTeamStockBatch(tenant,actor,"batch-team-a",input)).rejects.toThrow("redirect:/vereinsleitung/material?sicht=teams&team=batch-team-a&notice=batch#inventory");
    const all=await latest(),ball=all.find(r=>r.id==="ball")!,shirt=all.find(r=>r.id==="shirt")!;
    expect(ball).toMatchObject({revision:2,actor,action:expect.stringContaining("Sammelbuchung"),body:{stock:{loans:{[team]:5,"team:other":1}},batchId:expect.any(String)}});
    expect(shirt).toMatchObject({revision:2,body:{stock:{loans:{[team]:7,"team:other":1}},batchId:ball.body.batchId}});
    expect(ball.body.lots?.at(-1)).toMatchObject({custody:{teamSeasonId:"batch-season-a",personId:"batch-person-a",id:expect.any(String)}});
    expect(mocks.tx).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"Serializable"});
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(await save(form([row("ball",{quantity:2}),row("shirt",{quantity:4})]))).toEqual(fail("stale"));
    expect(await latest()).toEqual(all);
  });
  it("books intact returns, damaged returns and explicit due lots with remaining custody",async()=>{
    const f=form([row("ball",{action:"return",returnDue:"2027-01-05"}),row("shirt",{action:"broken",quantity:2,returnDue:"2027-01-05"})],team,"","Synthetic damage");
    await expect(save(f)).rejects.toThrow("redirect:"+path);
    const all=await latest(),ball=all.find(r=>r.id==="ball")!,shirt=all.find(r=>r.id==="shirt")!;
    expect(ball.body).toMatchObject({stock:{total:10,repair:1,loans:{[team]:2,"team:other":1}},lots:[{holder:team,quantity:1,due:"2026-12-28"},{holder:team,quantity:1,due:"2027-01-05"},{holder:"team:other",quantity:1,due:""}]});
    expect(shirt.body).toMatchObject({stock:{total:10,repair:3,loans:{[team]:1,"team:other":1}},movementNote:"Synthetic damage",batchId:ball.body.batchId});
    await expect(save(form([row("ball",{revision:2,action:"missing",returnDue:"2026-12-28"})],team,"","Lost"))).rejects.toThrow("redirect:"+path);
    expect((await latest()).find(r=>r.id==="ball")!.body).toMatchObject({stock:{total:9,repair:1,loans:{[team]:1,"team:other":1}}});
  });
  it("splits same article return by condition in a single revision and preserves explicit lot before FIFO",async()=>{
    const data=form([row("ball",{action:"return",quantity:2}),row("ball",{action:"broken",quantity:1,returnDue:"2027-01-05"}),row("shirt",{action:"return",quantity:1})],team,"","Split condition");
    expect(parseBatch(data)?.rows).toHaveLength(3);
    await expect(save(data)).rejects.toThrow("redirect:"+path);
    const all=await latest(),ball=all.find(r=>r.id==="ball")!,shirt=all.find(r=>r.id==="shirt")!;
    expect(ball.revision).toBe(2);expect(ball.body.stock).toEqual({total:10,repair:2,loans:{"team:other":1}});
    expect(ball.action).toContain("Defekt zurück · 1 · Frist 2027-01-05 + Rückgabe · 2");
    expect(ball.body.batchId).toBe(shirt.body.batchId);
    expect(await fixture.db.$queryRaw`SELECT count(*)::int AS n FROM "ClubOperation" WHERE tenant=${tenant} AND id='ball'`).toEqual([{n:2}]);
  });
  it("fails atomically for a split that exceeds one due lot or repeats the same movement",async()=>{
    const before=await latest();
    expect(await save(form([row("ball",{action:"return",quantity:1,returnDue:"2026-12-28"}),row("ball",{action:"broken",quantity:1,returnDue:"2026-12-28"})],team,"","Split"))).toEqual(fail("stock"));
    expect(parseBatch(form([row("ball",{action:"return"}),row("ball",{action:"return"})],team,""))).toBeNull();
    expect(parseBatch(form([row("ball",{action:"return"}),row("ball",{action:"broken",revision:2})],team,"","Split"))).toBeNull();
    expect(await latest()).toEqual(before);
  });
  it("does not write any article when one article is overdrawn, stale, archived, sample, foreign or wrong due",async()=>{
    const initial=await latest();
    for(const [data,error] of [
      [form([row("ball"),row("shirt",{quantity:6})]),"stock"],
      [form([row("ball"),row("shirt",{revision:2})]),"stale"],
      [form([row("ball"),row("archived")]),"stock"],
      [form([row("ball"),row("sample")]),"stale"],
      [form([row("ball"),row("foreign")]),"stale"],
      [form([row("ball"),row("request")]),"stale"],
      [form([row("ball",{action:"return"}),row("shirt",{action:"return",quantity:2,returnDue:"2026-12-28"})],team,""),"stock"],
      [form([row("ball",{action:"broken"})],team,""),"reason"],
      [form([row("ball")],team,"2026-12-28"),"stock"],
    ] as const){
      expect(await save(data)).toEqual(fail(error));expect(await latest()).toEqual(initial);
    }
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
  it("rolls back all the SQL inserts if even one revision conflicts after planning",async()=>{
    const before=await latest();
    mocks.tx.mockImplementationOnce((fn,opts)=>fixture.db.$transaction(async tx=>{
      const intercepted=new Proxy(tx,{get(target,key,receiver){
        if(key==="$executeRaw")return async(...args:Parameters<typeof tx.$executeRaw>)=>{
          await insert(tx,tenant,"shirt",2,stock("Simulated late collision"));
          return tx.$executeRaw(...args);
        };
        return Reflect.get(target,key,receiver);
      }});
      return fn(intercepted);
    },opts));
    expect(await save(form([row("ball"),row("shirt")]))).toEqual(fail("stale"));
    expect(await latest()).toEqual(before);
  });
  it("denies absent team and person permissions and revoked write authority, inactive issue but permits old custody return",async()=>{
    const before=await latest();
    await expect(saveStockBatch(foreign,actor,form([row("ball")]))).rejects.toThrow("denied");
    await expect(saveStockBatch(tenant,"other",form([row("ball")]))).rejects.toThrow("denied");
    mocks.context.mockResolvedValueOnce({...context,teams:false});
    await expect(save(form([row("ball")]))).rejects.toThrow("denied");
    mocks.context.mockResolvedValueOnce({...context,people:false});
    await expect(save(form([row("ball")],person))).rejects.toThrow("denied");
    mocks.authority.mockResolvedValueOnce(false);
    await expect(save(form([row("ball")]))).rejects.toThrow("denied");
    expect(await save(form([row("ball")],"team:batch-team-b"))).toEqual(fail("holder"));
    expect(await save(form([row("ball")],"team:batch-team-inactive"))).toEqual(fail("holder"));
    expect(await latest()).toEqual(before);
    await expect(save(form([row("retired",{action:"return",quantity:2,returnDue:"undated"})],"team:batch-team-inactive",""))).rejects.toThrow("redirect:"+path);
    expect((await latest()).find(r=>r.id==="retired")!.body.stock.loans).toEqual({});
    await expect(save(form([row("ball")],person))).rejects.toThrow("redirect:"+path);
  });
});

it("requires explicit authorized season and person, isolates identical-date allocations, and hands over partial custody without changing stock",async()=>{
  const noScope=form([row("ball")]);noScope.delete("teamSeasonId");
  const badSeason=form([row("ball")]);badSeason.set("teamSeasonId","batch-season-foreign");
  const badPerson=form([row("ball")]);badPerson.set("custodian","person:batch-person-b");
  const inactive=form([row("ball")]);inactive.set("custodian","person:batch-person-inactive");
  const initial=await latest();
  for(const data of [noScope,badSeason,badPerson,inactive])expect(await save(data)).toMatchObject({stale:false});
  expect(await latest()).toEqual(initial);
  await expect(save(form([row("ball",{quantity:2})]))).rejects.toThrow("redirect:"+path);
  const issued=(await latest()).find(r=>r.id==="ball")!;
  const allocation=issued.body.lots!.find(l=>l.custody)!.custody!.id;
  const read=await readStockBatch(tenant,actor,team,false,"ball");
  expect(read).toMatchObject({ok:true,articles:[{legacyQuantity:3,allocations:[{id:allocation,quantity:2,season:"Synthetic first season",custodian:"Synthetic Active"}]}]});
  expect(JSON.stringify(read)).not.toContain("batch-person-a");
  mocks.context.mockResolvedValue({...context,people:false});
  const concealed=await readStockBatch(tenant,actor,team,false,"ball");
  expect(JSON.stringify(concealed)).not.toMatch(/Synthetic Active|batch-person-a/);
  expect(await save(form([row("ball",{revision:2})]))).toEqual(fail("holder"));
  mocks.context.mockResolvedValue(context);
  const transfer=form([row("ball",{revision:2,action:"handover",quantity:1,returnDue:"2027-01-05",allocation})],team,"2027-08-02","Confirmed transfer");
  transfer.set("teamSeasonId","batch-season-next");
  await expect(save(transfer)).rejects.toThrow("redirect:"+path);
  const moved=(await latest()).find(r=>r.id==="ball")!;
  expect(moved.body.stock).toEqual(issued.body.stock);
  expect(moved.body.lots).toEqual(expect.arrayContaining([
    expect.objectContaining({quantity:1,custody:{id:allocation,teamSeasonId:"batch-season-a",personId:"batch-person-a"}}),
    expect.objectContaining({quantity:1,custody:{id:expect.any(String),teamSeasonId:"batch-season-next",personId:"batch-person-a"}})
  ]));
  const over=form([row("ball",{revision:3,action:"return",quantity:2,returnDue:"2027-01-05",allocation})],team,"");
  expect(await save(over)).toEqual(fail("stock")); // cannot silently consume legacy at same due date
  await expect(save(form([row("ball",{revision:3,action:"broken",quantity:1,returnDue:"2027-01-05",allocation})],team,"","Damage"))).rejects.toThrow("redirect:"+path);
  const returned=(await latest()).find(r=>r.id==="ball")!;
  expect(returned.body.stock).toMatchObject({repair:2,loans:{[team]:4}});
  expect(returned.body.lots!.some(l=>l.custody?.id===allocation)).toBe(false);
  expect(returned.body.lots!.some(l=>l.custody?.teamSeasonId==="batch-season-next")).toBe(true);
  expect(returned.body.lots!.find(l=>l.holder===team&&l.due==="2027-01-05"&&!l.custody)?.quantity).toBe(2);
});


it("locks seasonal reconciliation to the exact source allocation before selection and mutation",async()=>{
  const source="batch-season-a",next="batch-season-next",teamId="batch-team-a";
  const body=stock("Season scoped",{
    stock:{total:10,repair:0,loans:{[team]:5}},
    lots:[{holder:team,quantity:2,due:"2027-01-05",custody:{id:"source-lot",teamSeasonId:source,personId:"batch-person-a"}},
      {holder:team,quantity:2,due:"2027-01-05",custody:{id:"other-lot",teamSeasonId:next,personId:"batch-person-a"}},
      {holder:team,quantity:1,due:"2027-01-05"}]
  });
  await insert(fixture.db,tenant,"exact-season",1,body);
  // More than a result page of unrelated loans must not hide the selected season.
  const unrelated=stock("A unrelated stock");
  await fixture.db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action)
    SELECT ${tenant},'unrelated-'||n,'stock',1,${JSON.stringify(unrelated)}::jsonb,'fixture','Seed' FROM generate_series(1,101) n`;
  const read=await readTeamSeasonStockBatch(tenant,actor,teamId,source,team,false,"");
  expect(read).toMatchObject({ok:true,more:false,articles:[{id:"exact-season",quantity:2,legacyQuantity:0,dates:[],allocations:[{id:"source-lot",quantity:2,teamSeasonId:source}]}]});
  expect(JSON.stringify(read)).not.toMatch(/other-lot|batch-person-a|Shirt/);
  expect(await readTeamSeasonStockBatch(tenant,actor,teamId,"batch-season-foreign",team,false,"")).toEqual({ok:false});
  expect(await readTeamSeasonStockBatch(tenant,actor,teamId,source,team,true,"")).toEqual({ok:false});
  const before=await latest();
  for(const allocation of ["other-lot",undefined]){
    const invalid=form([row("exact-season",{action:"return",quantity:1,returnDue:"2027-01-05",allocation})],team,"");
    expect(await saveTeamSeasonStockBatch(tenant,actor,teamId,source,invalid)).toEqual(fail("holder"));
  }
  expect(await latest()).toEqual(before);
  const transfer=form([row("exact-season",{action:"handover",quantity:1,returnDue:"2027-01-05",allocation:"source-lot"})],team,"2027-08-02","Confirmed scoped rollover");
  transfer.set("teamSeasonId",next);
  await expect(saveTeamSeasonStockBatch(tenant,actor,teamId,source,transfer)).rejects.toThrow("redirect:/vereinsleitung/material?sicht=teams&team="+teamId+"&saison="+source+"&notice=batch#inventory");
  const moved=(await latest()).find(r=>r.id==="exact-season")!;
  expect(moved.body.stock).toEqual(body.stock);
  expect(moved.body.lots).toEqual(expect.arrayContaining([expect.objectContaining({quantity:1,custody:expect.objectContaining({id:"source-lot",teamSeasonId:source})}),expect.objectContaining({quantity:2,custody:expect.objectContaining({id:"other-lot",teamSeasonId:next})})]));
  expect(moved.body.lots?.filter(l=>l.custody?.teamSeasonId===next).reduce((n,l)=>n+l.quantity,0)).toBe(3);
});
