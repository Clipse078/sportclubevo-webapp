import { beforeEach, expect, test, vi } from "vitest";
import { findHolders, saveInventory, stockHistory } from "./inventory-actions";
import { inventoryNotices } from "./operation-feedback";
import type { Inventory } from "./inventory";

const db = vi.hoisted(() => ({
  session: vi.fn(), authority:vi.fn(),tx:vi.fn(), read: vi.fn(), write: vi.fn(), lookup: vi.fn(), refresh: vi.fn(),
  person: {findFirst: vi.fn(), findMany: vi.fn()}, team: {findFirst: vi.fn(), findMany: vi.fn()},
}));
vi.mock("next/navigation", () => ({
  notFound() {throw Error("denied")}, redirect(destination: string) {throw Error(destination)},
}));
vi.mock("next/cache", () => ({revalidatePath: db.refresh}));
vi.mock("@/lib/db/prisma", () => ({prisma: {
  $queryRaw: db.read, $executeRaw: db.write, $transaction:db.tx, person: db.person, team: db.team,
}}));
vi.mock("./access", () => ({
  inventoryContext: db.session, operationTime: (timeZone: string) => new Intl.DateTimeFormat("de-CH", {timeZone}),
}));
vi.mock("./mutation-authority",()=>({
  currentOperationAuthority:db.authority,concurrentOperation:(error:{code?:string})=>error.code==="P2034",
}));
vi.mock("./lookup-people", () => ({lookupPeople: db.lookup}));

const scope = {t:"club", user:"manager", people:true, teams:true, today:"2026-12-26", zone:"UTC"};
const path = "/vereinsleitung/material";
const stock = (): Inventory => ({
  title:"Test", variant:"S", location:"A", minimum:2, category:"Test", note:"",
  archived:false, detail:"", stock:{total:10, repair:1, loans:{"team:alpha":5}},
  lots:[{holder:"team:alpha", quantity:2, due:"2026-12-28"}, {holder:"team:alpha", quantity:3, due:"2026-12-30"}],
});
function fields(action:string, values:Record<string,string> = {}) {
  const data = new FormData();
  data.set("action", action);
  data.set("_inline", "yes");
  for(const [key,value] of Object.entries(values)) data.set(key, value);
  return data;
}
const write = (data:FormData) => saveInventory("club","manager","balls",4,data);
const issue = (holder="team:alpha") => fields("issue", {holder, quantity:"2", due:"2026-12-31"});

beforeEach(() => {
  vi.resetAllMocks();
  db.session.mockResolvedValue(scope);
  db.authority.mockResolvedValue(true);
  db.tx.mockImplementation(async run=>run({$executeRaw:db.write,person:db.person,team:db.team}));
  db.read.mockImplementation(async () => [{body:stock(), revision:4}]);
  db.write.mockResolvedValue(1);
  db.team.findFirst.mockResolvedValue({id:"alpha"});
  db.person.findFirst.mockResolvedValue({id:"test"});
});

test("stale account, tenant, item and ambiguous form submissions never reach the ledger", async () => {
  for(const [tenant,actor,id] of [["other","manager","balls"],["club","other","balls"],["club","manager","a&item=b"]]){
    await expect(saveInventory(tenant,actor,id,4,issue())).rejects.toThrow("denied");
  }
  for(const key of ["action","holder","quantity","due"]) {
    const data = issue();
    data.append(key, "different");
    expect(await write(data)).toEqual({message:inventoryNotices.invalid, stale:false});
  }
  expect(db.read).not.toHaveBeenCalled();
  expect(db.write).not.toHaveBeenCalled();
});

test("two issues against one revision produce one redirect and one stale reply", async () => {
  db.write.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
  const outcome = await Promise.allSettled([write(issue()),write(issue())]);
  expect(outcome.filter(r => r.status==="rejected").map(r => r.reason.message)).toEqual([path+"?item=balls#inventory"]);
  expect(outcome.filter(r => r.status==="fulfilled").map(r => r.value)).toEqual([{message:inventoryNotices.stale,stale:true}]);
  for(const [parts,tenant,id,version,body,user] of db.write.mock.calls) {
    expect(parts.join("")).toContain("ON CONFLICT DO NOTHING");
    expect([tenant,id,version,user]).toEqual(["club","balls",5,"manager"]);
    expect(JSON.parse(body).stock).toEqual({total:10,repair:1,loans:{"team:alpha":7}});
  }
  expect(db.refresh).toHaveBeenCalledTimes(1);
  db.read.mockResolvedValueOnce([{body:stock(),revision:5}]);
  expect(await write(issue())).toMatchObject({stale:true});
  expect(db.write).toHaveBeenCalledTimes(2);
});

test("issue requires live tenant holders and matching permissions", async () => {
  for(const [kind,key] of [["person","test"],["team","alpha"]] as const) {
    db[kind].findFirst.mockResolvedValueOnce(null);
    expect(await write(issue(kind+":"+key))).toMatchObject({message:inventoryNotices.holder});
    expect(db[kind].findFirst).toHaveBeenCalledWith({
      where:{tenantId:"club",id:key,isActive:true},select:{id:true},
    });
    db.session.mockResolvedValueOnce({...scope,people:false,teams:false});
    expect(await write(issue(kind+":"+key))).toMatchObject({message:inventoryNotices.holder});
    expect(db[kind].findFirst).toHaveBeenCalledTimes(1);
  }
  expect(db.write).not.toHaveBeenCalled();
});

test("damaged returns use only the chosen loan, with a reason and a single repair entry", async () => {
  const values = {holder:"team:alpha",returnDue:"2026-12-30",quantity:"2"};
  expect(await write(fields("broken",values))).toMatchObject({message:inventoryNotices.reason});
  expect(await write(fields("return",{...values,quantity:"4"}))).toMatchObject({message:inventoryNotices.stock});
  expect(await write(fields("archive"))).toMatchObject({message:inventoryNotices.open});
  expect(db.write).not.toHaveBeenCalled();
  await expect(write(fields("broken",{...values,movementNote:"Testschaden"}))).rejects.toThrow(path);
  const result = JSON.parse(db.write.mock.calls[0][4]);
  expect(result.stock).toEqual({total:10,repair:3,loans:{"team:alpha":3}});
  expect(result.lots).toEqual([stock().lots![0],{holder:"team:alpha",quantity:1,due:"2026-12-30"}]);
  expect(result.movementNote).toBe("Testschaden");
  expect(db.write).toHaveBeenCalledTimes(1);
});

test("new articles retain size, staff and threshold but ordinary edits cannot replace the balance", async () => {
  const data = fields("edit",{title:"Leibchen",variant:"XL",category:"Kleidung",location:"B",
    minimum:"3",total:"99",responsible:"person:test"});
  db.read.mockResolvedValueOnce([]);
  await expect(saveInventory("club","manager","shirts",0,data)).rejects.toThrow(path);
  expect(JSON.parse(db.write.mock.calls[0][4])).toMatchObject({
    title:"Leibchen",category:"Kleidung",location:"B",variant:"XL",minimum:3,responsible:"person:test",
    stock:{total:99,loans:{},repair:0},
  });
  await expect(write(data)).rejects.toThrow(path);
  expect(JSON.parse(db.write.mock.calls[1][4]).stock).toEqual(stock().stock);
  db.person.findFirst.mockResolvedValueOnce(null);
  expect(await write(data)).toMatchObject({message:inventoryNotices.invalid});
  expect(db.write).toHaveBeenCalledTimes(2);
});

test("a directory lookup that outlives its permission returns no people", async () => {
  db.lookup.mockResolvedValue([{id:"test",name:"Demo"}]);
  db.session.mockResolvedValueOnce(scope).mockResolvedValueOnce({...scope,people:false});
  expect(await findHolders("club","manager","demo")).toEqual([]);
  expect(await findHolders("other","manager","demo")).toEqual([]);
  expect(db.lookup).toHaveBeenCalledTimes(1);
});

test("history bounds the page, conceals raw account identifiers and rechecks directory access", async () => {
  const rows = Array.from({length:21},(_,i) => ({
    revision:21-i,changed:new Date("2026-12-25T12:00:00Z"),total:21-i,repair:0,borrowed:0,fields:[],
    action:"Zugang",actor:"other-account",holder:i%2?"person:test":"team:alpha",note:null,
  }));
  db.read.mockResolvedValue(rows);
  const read = () => stockHistory("club","manager","balls",21,21);
  db.session.mockResolvedValue({...scope,people:false,teams:false});
  const result = await read();
  expect(result?.entries).toHaveLength(20);
  expect(result?.next).toBe(1);
  expect(result?.entries[19]).toMatchObject({free:2,previousFree:1,by:"Vereinsverwaltung",holder:"Nicht verfügbar"});
  expect(JSON.stringify(result)).not.toMatch(/other-account|person:test|team:alpha/);
  expect(db.team.findMany).not.toHaveBeenCalled();
  expect(db.person.findMany).not.toHaveBeenCalled();
  db.team.findMany.mockResolvedValue([]);
  db.person.findMany.mockResolvedValue([]);
  db.session.mockResolvedValueOnce(scope);
  expect(await read()).toBeNull();
  expect(db.team.findMany.mock.calls[0][0].where).toEqual({tenantId:"club",id:{in:["alpha"]}});
  expect(db.person.findMany.mock.calls[0][0].where).toEqual({tenantId:"club",id:{in:["test"]}});
  db.read.mockResolvedValueOnce([]);
  expect(await read()).toBeNull();
});

test("late loss of a material or team right and a transaction conflict do not amend stock",async()=>{
  db.authority.mockResolvedValueOnce(false);
  await expect(write(issue())).rejects.toThrow("denied");
  expect(db.authority.mock.calls[0].slice(1)).toEqual(["club","manager",{material:true,people:false,teams:true}]);
  db.team.findFirst.mockResolvedValueOnce({id:"alpha"}).mockResolvedValueOnce(null);
  expect(await write(issue())).toMatchObject({stale:true});
  db.tx.mockRejectedValueOnce({code:"P2034"});
  expect(await write(issue())).toMatchObject({stale:true});
  expect(db.write).not.toHaveBeenCalled();
  expect(db.refresh).not.toHaveBeenCalled();
});

test("fresh material workspace denial suppresses a previously read recipient selection",async()=>{
  db.lookup.mockResolvedValue([{id:"test",name:"Synthetic"}]);
  db.authority.mockResolvedValueOnce(false);
  expect(await findHolders("club","manager","test")).toEqual([]);
});


test("fresh denial prevents directory and history reads before fetching private data",async()=>{
  db.authority.mockResolvedValue(false);
  expect(await findHolders("club","manager","Demo")).toEqual([]);
  expect(await stockHistory("club","manager","balls",4,4)).toBeNull();
  expect(db.lookup).not.toHaveBeenCalled();
  expect(db.read).not.toHaveBeenCalled();
  expect(db.person.findMany).not.toHaveBeenCalled();
});
test("an abandoned responsible-person edit is rejected and revision overflow never reaches SQL",async()=>{
  db.session.mockResolvedValue({...scope,people:false});
  const edit=fields("edit",{title:"Ball",minimum:"1",responsible:""});
  expect(await write(edit)).toMatchObject({message:inventoryNotices.invalid});
  await expect(saveInventory("club","manager","balls",2147483647,issue())).rejects.toThrow("denied");
  expect(await stockHistory("club","manager","balls",2147483648,4)).toBeNull();
  expect(db.write).not.toHaveBeenCalled();
  expect(db.read).toHaveBeenCalledTimes(1);
});
