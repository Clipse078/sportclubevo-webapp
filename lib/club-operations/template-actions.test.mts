import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
import { TemplatePanel } from "./TemplatePanel";
import { requestNotices } from "./operation-feedback";
import type { Template, TemplateEvent } from "./templates";

type Submit = (data:FormData) => Promise<unknown>;
type Load = (through:number) => Promise<TemplateEvent[]>;
const m = vi.hoisted(()=>({
  authority:vi.fn(),access:vi.fn(), read:vi.fn(), accounts:vi.fn(), write:vi.fn(), tx:vi.fn(), refresh:vi.fn(),
  forms:[] as Submit[], histories:[] as Load[],
}));
vi.mock("next/navigation",()=>({
  notFound(){throw Error("unavailable");},
  redirect(path:string){throw Error(path);},
}));
vi.mock("next/cache",()=>({revalidatePath:m.refresh}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  $queryRaw:m.read,$executeRaw:m.write,$transaction:m.tx,
  user:{findMany:m.accounts},tenant:{findUnique:async()=>({timezone:"Europe/Zurich"})},
}}));
vi.mock("./access",()=>({
  operator:m.access,activeAdmin:(tenant:string)=>({tenant}),
  operationTime:(timeZone:string)=>new Intl.DateTimeFormat("de-CH",{timeZone}),
}));
vi.mock("./mutation-authority",()=>({
  currentOperationAuthority:m.authority,concurrentOperation:(error:{code?:string})=>error.code==="P2034",
}));
vi.mock("./OperationForm",()=>({
  OperationForm({action}:{action:Submit}){m.forms.push(action);return null;},
}));
vi.mock("./TemplateEditor",()=>({
  TemplateEditor:()=>null,
  TemplateHistory({load}:{load:Load}){m.histories.push(load);return null;},
}));

const account={t:"club",user:"reviewer"};
const ids=["reviewer","applicant1","applicant2"];
const people=ids.map(id=>({id,firstName:"Test",lastName:id}));
const template:Template={
  id:"00000000-0000-4000-8000-00000000001a",version:12,
  definition:{title:"Test",instructions:"Test instructions",archived:false,
    fields:[{label:"Test field",type:"text",required:true,options:[]}]},
};
function targets(...owners:string[]){
  const input=new FormData();
  input.set("_inline","yes");
  if(owners.length>1)input.set("batch","yes");
  for(const owner of owners)input.append("owner",owner);
  return input;
}
beforeEach(async()=>{
  vi.resetAllMocks();
  m.forms.length=m.histories.length=0;
  m.access.mockResolvedValue(account);
  m.read.mockResolvedValueOnce([template]);
  m.accounts.mockResolvedValue(people);
  m.authority.mockResolvedValue(true);
  m.tx.mockImplementation(async run=>run({$executeRaw:m.write,user:{findMany:m.accounts}}));
  renderToStaticMarkup(await TemplatePanel({...account,people,expanded:true}));
  expect(m.forms).toHaveLength(2);
  expect(m.histories).toHaveLength(1);
  m.read.mockClear();
});

test("a partial batch conflict rolls back, and replay uses the original guard ID",async()=>{
  const [assign]=m.forms;
  const data=targets("applicant1","applicant2");
  m.write.mockResolvedValueOnce(2).mockResolvedValueOnce(1);
  await expect(assign(data)).rejects.toThrow("notice=batch");
  expect(await assign(data)).toMatchObject({stale:true});
  await expect(m.tx.mock.results[1].value).rejects.toBeInstanceOf(Error);
  expect(m.refresh).toHaveBeenCalledTimes(1);
  const [first,replay]=m.write.mock.calls;
  expect(first.slice(1,5)).toEqual(["club","reviewer","club",template.id]);
  expect(first[6]).toBe(12);
  const assigned=JSON.parse(first[5]);
  expect(assigned).toEqual([
    {id:expect.any(String),owner:"applicant1",reviewer:"reviewer"},
    {id:expect.any(String),owner:"applicant2",reviewer:"reviewer"},
  ]);
  expect(assigned[0].id).not.toBe(assigned[1].id);
  expect(JSON.parse(replay[5])[0].id).toBe(assigned[0].id);
});

test("the caller can create a private draft but cannot put themselves in a review batch",async()=>{
  const [assign]=m.forms;
  expect(await assign(targets("reviewer","applicant1"))).toMatchObject({message:requestNotices.invalid});
  expect(m.accounts).not.toHaveBeenCalled();
  m.write.mockResolvedValueOnce(1);
  await expect(assign(targets("reviewer"))).rejects.toThrow("?item=");
  expect(JSON.parse(m.write.mock.calls[0][5])).toEqual([{id:expect.any(String),owner:"reviewer",reviewer:""}]);
});

test("no assignment after a target loses access, and no work after a tenant or actor switch",async()=>{
  m.accounts.mockResolvedValueOnce([people[1]]);
  await expect(m.forms[0](targets("applicant1","applicant2"))).rejects.toThrow("unavailable");
  for(const changed of [{t:"other"},{user:"different"}]){
    m.access.mockResolvedValue({...account,...changed});
    for(const submit of m.forms)await expect(submit(targets("applicant1"))).rejects.toThrow("unavailable");
    await expect(m.histories[0](12)).rejects.toThrow("unavailable");
  }
  expect(m.accounts).toHaveBeenCalledTimes(1);
  expect(m.read).not.toHaveBeenCalled();
  expect(m.tx).not.toHaveBeenCalled();
  expect(m.write).not.toHaveBeenCalled();
});

test("archive appends the next version only if the selected version is current",async()=>{
  const archive=m.forms[1];
  m.read.mockResolvedValueOnce([{...template,version:13}]).mockResolvedValueOnce([template]);
  expect(await archive(targets())).toMatchObject({stale:true});
  expect(m.write).not.toHaveBeenCalled();
  m.write.mockResolvedValueOnce(1);
  await expect(archive(targets())).rejects.toThrow("?templates=1");
  const call=m.write.mock.calls[0];
  expect(call.slice(1,5)).toEqual(["club",template.id,13,"reviewer"]);
  expect(JSON.parse(call[5])).toEqual({...template.definition,archived:true});
});

test("history includes a page boundary comparison, omits previous content and rechecks the caller",async()=>{
  const [load]=m.histories;
  for(const cursor of [0,13,1.5]) await expect(load(cursor)).rejects.toThrow("unavailable");
  expect(m.read).not.toHaveBeenCalled();
  const rows=Array.from({length:11},(_,i)=>({
    ...template,version:12-i,actor:"former",changed:new Date("2026-12-25T23:30Z"),
    definition:{...template.definition,instructions:"old text "+i},
  }));
  m.read.mockResolvedValue(rows);
  const list=await load(12);
  expect(list).toHaveLength(10);
  expect(list[9].version).toBe(3);
  expect(list[9].changes).not.toContain("Vergleich nicht verfügbar");
  expect(list[9].author).toBe("Frühere Verwaltung");
  expect(JSON.stringify(list)).not.toMatch(/old text|Test field|former|00000000/);
  m.accounts.mockResolvedValueOnce([]);
  await expect(load(12)).rejects.toThrow("unavailable");
  await expect(load(8)).rejects.toThrow("unavailable");
});

test("a revoked assigner or target cannot create any private drafts, including a batch",async()=>{
  m.authority.mockResolvedValueOnce(false);
  await expect(m.forms[0](targets("applicant1"))).rejects.toThrow("unavailable");
  m.accounts.mockResolvedValueOnce(people).mockResolvedValueOnce([people[1]]);
  await expect(m.forms[0](targets("applicant1","applicant2"))).rejects.toThrow("unavailable");
  m.read.mockResolvedValueOnce([template]);
  m.authority.mockResolvedValueOnce(false);
  await expect(m.forms[1](targets())).rejects.toThrow("unavailable");
  expect(m.write).not.toHaveBeenCalled();
  expect(m.refresh).not.toHaveBeenCalled();
});
