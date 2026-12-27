import { beforeEach, expect, test, vi } from "vitest";
import { addLink, changeOrder, linkVersion, type Link } from "./season-links";
import { seasonFor, seasonSummary } from "./season-summary";
import { assignmentRows, loadSeasonCounts, orgSeasons } from "./season-source";
import { scopedSeasonPlacements, seasonPlacementSelect } from "./season-placement-privacy";
import { projectStructure } from "./website-projection";

const db=vi.hoisted(()=>({seasons:vi.fn(),teams:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  season:{findMany:db.seasons},teamSeason:{findMany:db.teams},
}}));
beforeEach(()=>vi.resetAllMocks());

const units=[
  {id:"root",name:"Verein",parentId:null},
  {id:"youth",name:"Nachwuchs",parentId:"root"},
  {id:"sport",name:"Sport",parentId:"root"},
];
const active=units.map(u=>u.id);
const link=(orgUnitId:string, isPrimary:boolean, displayOrder=1):Link=>({orgUnitId,isPrimary,displayOrder});
const row=(orgUnits:Link[])=>({id:"squad",displayName:"Team A",websiteVisible:true,orgUnits});

test("season choices, editor and counts use the same active tenant boundary",async()=>{
  const choices=[{id:"current"},{id:"later"}];
  db.seasons.mockResolvedValue(choices);
  db.teams.mockResolvedValue([{...row([]),orgUnits:[link("sport",true),link("youth",false)].map(l=>({...l,tenantId:"club",orgUnit:{tenantId:"club"}}))}]);
  const seasons=await orgSeasons("club");
  expect(seasonFor(seasons,"foreign")).toEqual(choices[0]);
  expect(seasonFor(seasons,"later")).toEqual(choices[1]);
  expect(seasonFor([],"current")).toBeUndefined();
  expect(db.seasons.mock.calls[0][0].where).toEqual({teamSeasons:{some:{
    status:"ACTIVE",team:{tenantId:"club",isActive:true,tenant:{status:"ACTIVE"}},
  }}});
  const rows=await assignmentRows("club","later");
  expect(await loadSeasonCounts("club","later",active)).toEqual(seasonSummary(active,rows));
  for(const [query] of db.teams.mock.calls){
    expect(query.where).toEqual({seasonId:"later",status:"ACTIVE",team:{tenantId:"club",isActive:true,tenant:{status:"ACTIVE"}}});
    expect(query.select.orgUnits).toEqual({select:seasonPlacementSelect});
  }
  expect(db.teams.mock.calls[1][0].select).toEqual({
    orgUnits:{select:seasonPlacementSelect},
  });
});

test("all 81 combinations of absent, secondary and primary links agree in the chart and menu",()=>{
  const ids=[...active,"retired"];
  const selected={units:active,teams:["squad"]};
  for(let mask=0;mask<3**ids.length;mask++){
    const links=ids.flatMap((id,i)=>{
      const choice=Math.floor(mask/3**i)%3;
      return choice?[link(id,choice===2)]:[];
    });
    const primary=links.filter(l=>l.isPrimary);
    const valid=primary.length===1&&active.includes(primary[0].orgUnitId);
    const team=row(links);
    const summary=seasonSummary(active,[team]);
    const menu=projectStructure(units,[team],selected);
    expect(summary.assigned).toBe(Number(valid));
    expect(summary.conflicts).toBe(Number(!valid));
    expect(menu.conflicts).toHaveLength(summary.conflicts);
    expect(menu.assignments.has(team.id)).toBe(valid);
    const root=menu.roots[0];
    for(const unit of units){
      const branch=[root,...root.children].find(item=>item.label===unit.name)!;
      const current=links.find(item=>item.orgUnitId===unit.id);
      const owner=valid&&current?.isPrimary===true;
      expect(summary.byUnit.get(unit.id)).toEqual({
        primary:Number(owner),secondary:Number(valid&&current?.isPrimary===false),
      });
      expect(branch.teams).toEqual(owner?[team.displayName]:[]);
    }
    // An omitted parent or an opted-out team never gets an alternative
    // placement through a secondary link.
    const hidden=projectStructure(units,[team],{...selected,units:["sport","youth"]});
    expect(hidden.roots).toEqual([]);
    expect(JSON.stringify(projectStructure(units,[{...team,websiteVisible:false}],selected).roots))
      .not.toContain(team.displayName);
  }
});

test("changing primary and order retains the prior season and blocks stale choices",()=>{
  const previous=[link("sport",true,10),link("youth",false,4)];
  const original=linkVersion(previous);
  const current=addLink(previous,"youth",true,original);
  expect(()=>addLink(current,"root",false,original)).toThrow();
  expect(()=>changeOrder(current,"youth","2",original)).toThrow();
  const reordered=changeOrder(current,"youth","2",linkVersion(current));
  expect(reordered).toEqual([link("sport",false,10),link("youth",true,2)]);
  expect(linkVersion(previous)).toBe(original);
  for(const [links,owner] of [[previous,"sport"],[reordered,"youth"]] as const){
    const assignments=seasonSummary(active,[row(links)]);
    expect(assignments.byUnit.get(owner)?.primary).toBe(1);
    const website=projectStructure(units,[row(links)],{units:active,teams:["squad"]});
    expect(website.assignments.get("squad")?.primary).toBe(owner);
    expect(website.roots[0].children.flatMap(branch=>branch.teams)).toEqual(["Team A"]);
  }
});

test("corrupt ownership is visible as a conflict without disclosing a foreign unit or hiding an ambiguous primary", async () => {
  const local = {...link("sport",true),tenantId:"club",orgUnit:{tenantId:"club"}};
  const foreign = {...link("private-foreign-unit",true),tenantId:"foreign",orgUnit:{tenantId:"foreign"}};
  const mismatch = {...link("private-mismatched-unit",false),tenantId:"club",orgUnit:{tenantId:"foreign"}};
  const unowned = {...link("legacy-unowned-unit",false),tenantId:"club",orgUnit:{tenantId:null}};
  const placement = scopedSeasonPlacements("club",[local,foreign,mismatch,unowned]);
  expect(placement).toEqual({ownershipConflict:true,orgUnits:[link("sport",true)]});
  const team = {...row(placement.orgUnits),...placement};
  expect(JSON.stringify(team)).not.toMatch(/foreign|mismatched|unowned/);
  expect(seasonSummary(active,[team])).toMatchObject({assigned:0,conflicts:1});
  const plan = projectStructure(units,[team],{units:active,teams:["squad"]});
  expect(plan.assignments.size).toBe(0);
  expect(plan.conflicts).toEqual([{team:"Team A",reason:"Ungültige Teamzuordnung"}]);
  expect(plan.blocked).toContain("Team A");
  db.teams.mockResolvedValue([{id:"squad",displayName:"Team A",orgUnits:[local,foreign,mismatch,unowned]}]);
  expect(await assignmentRows("club","later")).toEqual([{id:"squad",displayName:"Team A",...placement}]);
  expect(await loadSeasonCounts("club","later",active)).toMatchObject({conflicts:1,assigned:0});
});
