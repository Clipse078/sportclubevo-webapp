import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
import Operations from "./Operations";
import { requestNotices } from "./operation-feedback";

// Render the real detail page and exercise its bound action. Keep Prisma and
// the session synthetic. This suite never needs a connection or credentials.
const m = vi.hoisted(() => ({
  read: vi.fn(), write: vi.fn(), transaction: vi.fn(), access: vi.fn(),
  authority:vi.fn(), accounts: vi.fn(), active: vi.fn(), team: vi.fn(), refresh: vi.fn(),
  action: null as null | ((data: FormData) => Promise<unknown>),
}));
vi.mock("next/navigation", () => ({
  notFound() { throw new Error("unavailable"); },
  redirect() { throw new Error("redirect"); },
}));
vi.mock("next/cache", () => ({ revalidatePath: m.refresh }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  $queryRaw: m.read, $transaction: m.transaction,
  user: {findMany: m.accounts, findFirst: m.active}, team: {findFirst: m.team},
} }));
vi.mock("@/components/ui/page", () => ({ PageShell: ({ children }: {children:ReactNode}) => children }));
vi.mock("./access", () => ({
  inventoryContext: m.access, activeAdmin: (tenant:string) => ({tenant}),
  operationTime: () => new Intl.DateTimeFormat("de-CH", { timeZone: "UTC" }),
}));
vi.mock("./mutation-authority",()=>({
  currentOperationAuthority:m.authority,concurrentOperation:(error:{code?:string})=>error.code==="P2034",
}));
vi.mock("./OperationForm", () => ({
  OperationForm({action, children}: {action: NonNullable<typeof m.action>; children:ReactNode}) {
    m.action = action;
    return children;
  },
}));
vi.mock("./TemplatePanel", () => ({ TemplatePanel: vi.fn() }));
vi.mock("./consent-review", () => ({ canAudit: vi.fn() }));
vi.mock("./material-options", () => ({
  materialOptions: async () => ({
    articles: [], teams: [{id:"junior", name:"Junioren"}],
    offers: [{id:"ball", name:"Ball · Halle", free:6}],
  }),
}));

const staff = [{id:"a",firstName:"Test",lastName:"A"}, {id:"b",firstName:"Test",lastName:"B"}];
const ctx = {t:"fixture", user:"a", today:"2026-12-26", zone:"UTC", people:false, teams:false};
const item = "test-application";
const request = {
  owner:"a", title:"Testantrag", category:"Sport", note:"Privater Inhalt", reason:"",
  reviewer:"", state:"draft",
};
const pending = {
  ...request, reviewer:"b", state:"submitted",
  material:{team:"junior",teamName:"Junioren",article:"ball",title:"Ball · Halle",quantity:2,due:"2027-01-15"},
};
const article = {
  id:"ball",revision:8,
  body:{title:"Ball",location:"Halle",archived:false,stock:{total:6,repair:0,loans:{}}},
};
const data = (values: Record<string,string>) => {
  const fd = new FormData();
  fd.set("_inline","yes");
  for (const [key,value] of Object.entries(values)) fd.set(key,value);
  return fd;
};
const decision = () => data({action:"review",decision:"approved",reason:"Bedarf geprüft"});
const show = async (body:typeof request, historyRevision=3) => {
  const changed = new Date("2026-12-25T15:00:00Z");
  m.read.mockResolvedValueOnce([{id:item,revision:3,body,changed}])
    .mockResolvedValueOnce([{revision:historyRevision,actor:"a",action:"Test",changed}]);
  return renderToStaticMarkup(await Operations({kind:"request",item}));
};
async function send(fd:FormData) {
  if (!m.action) throw new Error("No rendered form");
  return m.action(fd);
}
beforeEach(() => {
  vi.resetAllMocks();
  m.action = null;
  m.accounts.mockResolvedValue(staff);
  m.access.mockResolvedValue(ctx);
  m.active.mockResolvedValue({id:"a"});
  m.team.mockResolvedValue({id:"junior"});
  m.authority.mockResolvedValue(true);
  m.transaction.mockImplementation(async run => run({$executeRaw:m.write,$queryRaw:m.read,team:{findFirst:m.team}}));
  m.write.mockResolvedValue(1);
});

test("one admin can keep a draft without getting a self-approval path", async () => {
  m.accounts.mockResolvedValue([staff[0]]);
  const html = await show(request);
  expect(html).toContain("Für die Freigabe fehlt eine berechtigte zweite Person");
  expect(html).toContain("Entwurf speichern");
  expect(html).not.toContain("Einreichen");
  const fields = {title:"Test",note:"Nur ein Entwurf"};
  for (const reviewer of ["","a"]) {
    m.read.mockResolvedValueOnce([{revision:3,body:{...request}}]);
    expect(await send(data({...fields,action:"send",reviewer}))).toMatchObject({message:requestNotices.decision});
  }
  expect(m.transaction).not.toHaveBeenCalled();
  m.read.mockResolvedValueOnce([{revision:3,body:{...request}}]);
  await expect(send(data({...fields,action:"edit"}))).rejects.toThrow("redirect");
  expect(m.write).toHaveBeenCalledTimes(1);
  expect(JSON.parse(m.write.mock.calls[0][4])).toMatchObject({owner:"a",state:"draft",reviewer:""});
});

test("another account and a stale detail cannot expose a private draft or its history",async () => {
  m.access.mockResolvedValue({...ctx,user:"b"});
  await expect(show({...request,reviewer:"b"})).rejects.toThrow("unavailable");
  expect(m.read).toHaveBeenCalledTimes(1);
  m.read.mockReset();
  await expect(show(pending,2)).rejects.toThrow("unavailable");
  expect(m.action).toBeNull();
});

test("a pending decision is bound to the session, club and live inventory permission",async () => {
  const reviewer = {...ctx,user:"b",teams:true};
  m.access.mockResolvedValue(reviewer);
  await show(pending);
  for (const changed of [{t:"other"},{user:"c"},{teams:false}]) {
    m.access.mockResolvedValue({...reviewer,...changed});
    if ("teams" in changed) m.read.mockResolvedValueOnce([{revision:3,body:pending}]);
    await expect(send(decision())).rejects.toThrow("unavailable");
  }
  expect(m.transaction).not.toHaveBeenCalled();
  expect(m.team).not.toHaveBeenCalled();
});

test("a decision requires a single outcome, a reason and an active applicant before issuing",async () => {
  m.access.mockResolvedValue({...ctx,user:"b",teams:true});
  await show(pending);
  const multiple = decision();
  multiple.append("decision","rejected");
  for (const invalid of [multiple, data({action:"review",decision:"approved",reason:" "})]) {
    expect(await send(invalid)).toMatchObject({message:requestNotices.decision});
  }
  expect(m.read).toHaveBeenCalledTimes(2);
  m.read.mockResolvedValueOnce([{revision:3,body:pending}]);
  m.active.mockResolvedValueOnce(null);
  expect(await send(decision())).toMatchObject({message:requestNotices.inactive});
  expect(m.team).not.toHaveBeenCalled();
  expect(m.transaction).not.toHaveBeenCalled();
});

test("a changed team, a moved article or insufficient stock stops an otherwise valid decision",async () => {
  m.access.mockResolvedValue({...ctx,user:"b",teams:true});
  await show(pending);
  m.team.mockResolvedValueOnce(null);
  m.read.mockResolvedValueOnce([{revision:3,body:pending}]);
  expect(await send(decision())).toMatchObject({message:requestNotices.stock});
  expect(m.team).toHaveBeenCalledWith(expect.objectContaining({
    where:{tenantId:"fixture",id:"junior",name:"Junioren",isActive:true},
  }));
  for (const changes of [{location:"Anderes Lager"},{stock:{total:6,repair:5,loans:{}}}]) {
    m.read.mockResolvedValueOnce([{revision:3,body:pending}])
      .mockResolvedValueOnce([{...article,body:{...article.body,...changes}}]);
    expect(await send(decision())).toMatchObject({message:requestNotices.stock});
  }
  expect(m.transaction).not.toHaveBeenCalled();
});

test.each(["returned","rejected"])("%s keeps the reason on the request without a stock movement",async decision => {
  m.access.mockResolvedValue({...ctx,user:"b",teams:true});
  await show(pending);
  m.read.mockResolvedValueOnce([{revision:3,body:pending}]);
  const reason = "Bitte den Bedarf erläutern";
  await expect(send(data({action:"review",decision,reason}))).rejects.toThrow("redirect");
  expect(m.write).toHaveBeenCalledTimes(1);
  expect(JSON.parse(m.write.mock.calls[0][4])).toMatchObject({state:decision,reason});
  expect(m.refresh).toHaveBeenCalledTimes(1);
  expect(m.refresh).toHaveBeenCalledWith("/dashboard/formulare-freigaben");
});

test("approval issues exactly once in the request transaction and stale retries never reissue",async () => {
  m.access.mockResolvedValue({...ctx,user:"b",teams:true});
  await show(pending);
  m.read.mockResolvedValueOnce([{revision:3,body:pending}]).mockResolvedValueOnce([article]);
  await expect(send(decision())).rejects.toThrow("redirect");
  expect(m.transaction).toHaveBeenCalledTimes(1);
  expect(m.transaction.mock.calls[0][1]).toEqual({isolationLevel:"Serializable"});
  expect(m.write).toHaveBeenCalledTimes(2);
  const [approval, issue] = m.write.mock.calls;
  expect(approval.slice(1,4)).toEqual(["fixture",item,4]);
  expect(JSON.parse(approval[4])).toMatchObject({state:"approved",reason:"Bedarf geprüft"});
  expect(issue.slice(1,4)).toEqual(["fixture","ball",9]);
  expect(JSON.parse(issue[4])).toMatchObject({stock:{loans:{"team:junior":2}}});
  expect(issue[5]).toBe("b");
  m.read.mockResolvedValueOnce([{revision:4,body:JSON.parse(approval[4])}]);
  expect(await send(decision())).toMatchObject({stale:true});
  expect(m.write).toHaveBeenCalledTimes(2);
});

test.each([1,2])("a revision collision at write %i rejects the transaction before refresh",async at => {
  m.access.mockResolvedValue({...ctx,user:"b",teams:true});
  await show(pending);
  m.read.mockResolvedValueOnce([{revision:3,body:pending}]).mockResolvedValueOnce([article]);
  if(at===2) m.write.mockResolvedValueOnce(1);
  m.write.mockResolvedValueOnce(0);
  expect(await send(decision())).toMatchObject({stale:true});
  expect(m.write).toHaveBeenCalledTimes(at);
  await expect(m.transaction.mock.results[0].value).rejects.toBeInstanceOf(Error);
  expect(m.refresh).not.toHaveBeenCalled();
});

test("revocation in the transaction or an interrupted decision cannot book stock or approve",async()=>{
  m.access.mockResolvedValue({...ctx,user:"b",teams:true});
  await show(pending);
  m.authority.mockClear();
  for(const actorRevoked of [true,false]){
    m.read.mockResolvedValueOnce([{revision:3,body:pending}]).mockResolvedValueOnce([article]);
    if(actorRevoked)m.authority.mockResolvedValueOnce(false);
    else m.authority.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await expect(send(decision())).rejects.toThrow("unavailable");
  }
  expect(m.authority.mock.calls[0].slice(1)).toEqual(["fixture","b",{material:true,teams:true}]);
  expect(m.authority.mock.calls[2].slice(1)).toEqual(["fixture","a"]);
  m.read.mockResolvedValueOnce([{revision:3,body:pending}]).mockResolvedValueOnce([article]);
  m.transaction.mockRejectedValueOnce({code:"P2034"});
  expect(await send(decision())).toMatchObject({stale:true});
  expect(m.write).not.toHaveBeenCalled();
  expect(m.refresh).not.toHaveBeenCalled();
});

test("the final current authority gate denies the private display after successful queries",async()=>{
  m.access.mockResolvedValue({...ctx,user:"b",teams:true});
  m.authority.mockResolvedValueOnce(false);
  await expect(show(pending)).rejects.toThrow("unavailable");
  expect(m.action).toBeNull();
});


test("test stock cannot satisfy a real material approval",async()=>{
  m.access.mockResolvedValue({...ctx,user:"b",teams:true});
  await show(pending);
  m.read.mockResolvedValueOnce([{revision:3,body:pending}]).mockResolvedValueOnce([{...article,body:{...article.body,sample:true}}]);
  expect(await send(decision())).toMatchObject({message:requestNotices.stock});
  expect(m.transaction).not.toHaveBeenCalled();
  expect(m.write).not.toHaveBeenCalled();
});
test("submission rechecks the exact stock revision in its transaction without reserving units",async()=>{
  const draft={...pending,state:"draft"};
  m.access.mockResolvedValue({...ctx,teams:true});
  await show(draft);
  const submit=()=>send(data({action:"submitted"}));
  m.read.mockResolvedValueOnce([{revision:3,body:draft}]).mockResolvedValueOnce([article]).mockResolvedValueOnce([{revision:9}]);
  expect(await submit()).toMatchObject({stale:true});
  expect(m.write).not.toHaveBeenCalled();
  m.read.mockResolvedValueOnce([{revision:3,body:draft}]).mockResolvedValueOnce([article]).mockResolvedValueOnce([{revision:8}]);
  await expect(submit()).rejects.toThrow("redirect");
  expect(m.write).toHaveBeenCalledTimes(1);
  expect(JSON.parse(m.write.mock.calls[0][4])).toMatchObject({state:"submitted"});
});
