import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
import { WebsiteReviewPanel } from "./WebsiteReviewPanel";
import { navigationGroups, projectStructure, reviewedStructure, type Selection } from "./website-projection";

type Action = (form:FormData) => Promise<unknown>;
type Preview = { save:Action; approve?:Action; withdraw?:Action; initial:Selection; needsReview:boolean };
const m = vi.hoisted(() => ({
  context:vi.fn(), source:vi.fn(), access:vi.fn(), write:vi.fn(), refresh:vi.fn(),
  preview:null as Preview|null,
}));
vi.mock("next/navigation", () => ({
  redirect(url:string){ throw new Error(url); },
  notFound(){ throw new Error("unavailable"); },
}));
vi.mock("next/cache", () => ({revalidatePath:m.refresh}));
vi.mock("@/lib/db/prisma", () => ({prisma:{$executeRaw:m.write}}));
vi.mock("./season-source", () => ({
  orgSeasons:async () => [
    {id:"winter",name:"Winter",startDate:new Date("2026-12-01")},
    {id:"summer",name:"Sommer",startDate:new Date("2026-06-01")},
  ],
}));
vi.mock("./website-review", () => ({
  reviewAccess:m.access, reviewContext:m.context, source:m.source,
  reviewTimeline:async () => [], suggestSeason:vi.fn(),
}));
vi.mock("./SeasonAssignments", () => ({SeasonAssignments:()=>null}));
vi.mock("./WebsitePreview", () => ({
  WebsitePreview(props:Preview){ m.preview=props; return null; },
}));

const units = [
  {id:"unit-root",name:"Verein",parentId:null,description:"internal"},
  {id:"unit-junior",name:"Nachwuchs",parentId:"unit-root"},
];
const team = {
  id:"private-id",displayName:"B Junioren",websiteVisible:true,
  orgUnits:[
    {orgUnitId:"unit-root",isPrimary:false,displayOrder:1},
    {orgUnitId:"unit-junior",isPrimary:true,displayOrder:2},
  ],
};
const selection = {units:units.map(u=>u.id),teams:[team.id]};
const snapshot = projectStructure(units,[team],selection).roots;
const last = {actor:"writer",revision:4,selection,snapshot,approved:false};
const current = {units,teams:[team],fresh:true,last,version:()=>"v1"};
const context = {tenant:"fixture",actor:"reviewer"};
const destination = "/dashboard/org-units?view=website&season=winter";
const stale = destination+"&stale=1";
const checked = () => {
  const f = new FormData();
  f.set("checkedLabels","yes");
  return f;
};
async function open(){
  m.preview=null;
  const html=renderToStaticMarkup(await WebsiteReviewPanel({season:"winter",stale:false}));
  expect(html).toContain("Es wird nichts veröffentlicht");
  const preview = m.preview as Preview|null;
  if(!preview) throw Error("Expected preview controls");
  return preview;
}
beforeEach(()=>{
  vi.resetAllMocks();
  m.context.mockResolvedValue(context);
  m.source.mockResolvedValue(current);
  m.access.mockImplementation(async (_tenant, editTeams)=>editTeams?false:context.actor);
  m.write.mockResolvedValue(1);
});

test("review requires a second person, even if the author changes during an open preview",async()=>{
  const author = {...current,last:{...last,actor:context.actor}};
  m.source.mockResolvedValueOnce(author);
  expect((await open()).approve).toBeUndefined();
  const {approve}=await open();
  m.source.mockResolvedValueOnce(author);
  await expect(approve!(checked())).rejects.toThrow(stale);
  expect(m.write).not.toHaveBeenCalled();
});

test("approval rechecks the actor, club and role and never trusts an earlier permission",async()=>{
  const {approve}=await open();
  for(const next of [{...context,actor:"someone"},{...context,tenant:"another"}]){
    m.context.mockResolvedValueOnce(next);
    await expect(approve!(checked())).rejects.toThrow("unavailable");
  }
  expect(m.source).toHaveBeenCalledTimes(1);
  m.access.mockResolvedValueOnce(false);
  await expect(approve!(checked())).rejects.toThrow("unavailable");
  expect(m.write).not.toHaveBeenCalled();
});

test("a missing or ambiguous check, a new revision and a changed team all block approval",async()=>{
  const {approve}=await open();
  const duplicate=checked();
  duplicate.append("checkedLabels","yes");
  for(const input of [new FormData(),duplicate]) await expect(approve!(input)).rejects.toThrow(stale);
  for(const change of [
    {fresh:false},{last:{...last,revision:5}},{version:()=>null},
    {teams:[{...team,websiteVisible:false}]},
    {teams:[{...team,displayName:"Anderes Team"}]},
    {teams:[{...team,orgUnits:team.orgUnits.map(l=>({...l,isPrimary:true}))}]},
    {units:[units[0],{...units[1],name:"test@example.invalid"}]},
  ]){
    m.source.mockResolvedValueOnce({...current,...change});
    await expect(approve!(checked())).rejects.toThrow(stale);
  }
  expect(m.write).not.toHaveBeenCalled();
  expect(m.refresh).not.toHaveBeenCalled();
});

test("approval binds the stored selection and rebuilds a label-only tree and primary menu",async()=>{
  const {approve}=await open();
  const input=checked();
  input.set("teams","other");
  await expect(approve!(input)).rejects.toThrow(destination);
  expect(m.source).toHaveBeenLastCalledWith("fixture","winter");
  expect(m.write).toHaveBeenCalledTimes(1);
  const [sql,tenant,season,revision,actor,stored,tree,approved]=m.write.mock.calls[0];
  expect(sql.join(" ")).toContain('INSERT INTO "OrgWebsiteReview"');
  expect([tenant,season,revision,actor,approved]).toEqual(["fixture","winter",5,"reviewer",true]);
  expect(JSON.parse(stored)).toEqual({...selection,sourceVersion:"v1"});
  expect(JSON.parse(tree)).toEqual([{label:"Verein",teams:[],children:[
    {label:"Nachwuchs",teams:["B Junioren"],children:[]},
  ]}]);
  expect(navigationGroups(JSON.parse(tree))).toEqual([{path:["Verein","Nachwuchs"],teams:["B Junioren"]}]);
  expect(m.refresh).toHaveBeenCalledExactlyOnceWith("/dashboard/org-units");
});

test("a racing writer leaves the current approved version alone",async()=>{
  const {approve}=await open();
  m.write.mockResolvedValueOnce(0);
  await expect(approve!(checked())).rejects.toThrow(stale);
  expect(m.write).toHaveBeenCalledTimes(1);
  expect(m.refresh).not.toHaveBeenCalled();
});

test("withdrawal is explicit, preserves scope and restores the existing website fallback",async()=>{
  m.source.mockResolvedValue({...current,last:{...last,approved:true}});
  const {withdraw,approve}=await open();
  expect(approve).toBeUndefined();
  const input=new FormData();
  await expect(withdraw!(input)).rejects.toThrow(stale);
  input.set("withdraw","yes");
  input.set("units","unit-root");
  await expect(withdraw!(input)).rejects.toThrow(stale);
  input.delete("units");
  await expect(withdraw!(input)).rejects.toThrow(destination);
  expect(m.write).toHaveBeenCalledTimes(1);
  const [,,,,,stored,tree,approved]=m.write.mock.calls[0];
  expect(JSON.parse(stored)).toEqual({...selection,sourceVersion:"v1",withdrawn:true});
  expect(approved).toBe(false);
  expect(reviewedStructure(units,[team],{selection:JSON.parse(stored),snapshot:JSON.parse(tree),approved})).toBeNull();
});

test("no valid primary or withdrawn visibility removes the old opt-in from the next draft",async()=>{
  for(const changed of [{...team,orgUnits:[]},{...team,websiteVisible:false},{...team,ownershipConflict:true}]){
    m.source.mockResolvedValueOnce({...current,teams:[changed],fresh:false});
    const preview=await open();
    expect(preview.needsReview).toBe(true);
    expect(preview.initial.teams).toEqual([]);
    expect(preview.approve).toBeUndefined();
    expect(preview.withdraw).toBeUndefined();
  }
});
