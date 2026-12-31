import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { InventoryViewNav, TeamInventoryOverview } from "./TeamInventoryOverview";
import type { TeamInventoryResult } from "./team-inventory";

const result: TeamInventoryResult = {ok:true,unresolvedQuantity:3,groups:Array.from({length:28},(_,i)=>({
  id:"team-"+i,name:i===0?"Junioren F2":"Testteam "+i,isActive:true,quantity:i===0?12:0,
  late:i===0?2:0,soon:i===0?4:0,undated:0,items:i===0?[{
    id:"ball",title:"Trainingsball",category:"Sport",location:"Lager",sample:true,quantity:12,late:2,soon:4,undated:0,
    dates:[["2026-12-27",2],["2026-12-30",4],["2027-02-01",6]],
  }]:[],
}))};
const render=(selected="",query="",page=1)=>renderToStaticMarkup(createElement(TeamInventoryOverview,{result,selected,query,page}));

describe("team inventory server presentation",()=>{
  it("shows the two views, current team allocations and bounded pagination",()=>{
    const nav=renderToStaticMarkup(createElement(InventoryViewNav,{teams:true}));
    expect(nav).toContain('aria-current="page"');
    expect(nav).toContain("Materialansichten");
    const html=render();
    expect(html).toContain("28 Teams · 1 mit Material");
    expect(html).toContain("12 Stk.");
    expect(html).toContain("2 überfällig");
    expect(html).toContain("3 Stück sind einem nicht verfügbaren Team");
    expect(html).toContain("team=team-24");
    expect(html).not.toContain("team=team-25");
    expect(html).toContain("seite=2");
    expect(render("","",2)).toContain("team=team-27");
  });
  it("shows reverse lookup, selected and encoded article anchors, and explicit season limitations",()=>{
    expect(render()).toContain("saisonübergreifend");
    const html=render("team-0");
    expect(html).toContain("1 Artikel · 12 Stück ausgegeben");
    expect(html).toContain("item=ball&amp;sicht=teams&amp;team=team-0#ausleihen");
    expect(html).toContain("27.12.2026");
    expect(html).toContain("+1 Fristen");
    expect(html).not.toContain("Testteam 1");
    expect(render("foreign")).toContain("Team nicht verfügbar");
    expect(render("team-1")).toContain("kein Material ausgeliehen");
  });
  it("filters team names and reports an integrity limit without partial numbers",()=>{
    expect(render("","Junioren")).not.toContain("Testteam");
    expect(render("","Junioren")).toContain("Junioren F2");
    expect(renderToStaticMarkup(createElement(TeamInventoryOverview,{result:{ok:false,reason:"limit"}}))).toContain("keine unvollständigen Zahlen");
  });
});

it("offers scoped batch issue or return only for the selected eligible team",()=>{
  expect(render("team-0")).toContain("Sammelausgabe");
  const inline=renderToStaticMarkup(createElement(TeamInventoryOverview,{result,selected:"team-0",bookingOpen:true}));
  expect(inline).not.toContain("Sammelausgabe");
  expect(inline).toContain("12 Stück ausgegeben");
  expect(render("team-0")).not.toContain("modus=ruecknahme"); // sample stock cannot be booked
  expect(render("foreign")).not.toContain("batch=1");
  const groups=result.ok?result.groups:[];
  const live={...groups[0],isActive:false,items:groups[0].items.map(item=>({...item,sample:false}))};
  const html=renderToStaticMarkup(createElement(TeamInventoryOverview,{result:{ok:true,groups:[live],unresolvedQuantity:0},selected:live.id}));
  expect(html).not.toContain("Sammelausgabe");
  expect(html).toContain("batch=1&amp;team=team-0&amp;modus=ruecknahme");
});

it("keeps selected-team cockpit filters and paging inside its dedicated route",()=>{
  const html=renderToStaticMarkup(createElement(TeamInventoryOverview,{result,selected:"team-0",today:"2026-12-30",cockpitPath:"/dashboard/teams/team-0/material"}));
  expect(html).toContain('action="/dashboard/teams/team-0/material"');
  expect(html).toContain("Materialverwaltung öffnen");
  expect(html).not.toContain("← Alle Teams");
  expect(html).not.toContain("Testteam 1");
  expect(html).toContain("Sammelausgabe");
});


it("links exact verified season to scoped return and rollover and shows cleared source balance",()=>{
  if(!result.ok)throw Error("fixture");
  const group=result.groups[0];
  const scoped={...group,items:group.items.map(item=>({...item,sample:false,custody:[{id:"lot",teamSeasonId:"s1",season:"Synthetic 2026/27",custodian:"Test",due:"2026-12-27",quantity:2}]}))};
  const base={result:{ok:true as const,groups:[scoped],unresolvedQuantity:0},selected:group.id,today:"2026-12-30",canHandover:true};
  const html=renderToStaticMarkup(createElement(TeamInventoryOverview,{...base,season:"s1"}));
  expect(html).toContain("team=team-0&amp;saison=s1&amp;modus=ruecknahme");
  expect(html).toContain("team=team-0&amp;saison=s1&amp;modus=uebergabe");
  expect(html).not.toContain("Sammelausgabe");
  const empty=renderToStaticMarkup(createElement(TeamInventoryOverview,{...base,season:"s2",verifiedSeason:{id:"s2",name:"Synthetic 2027/28"}}));
  expect(empty).toContain("0 Artikel · 0 Stück ausgegeben");
  expect(empty).not.toContain("modus=uebergabe");
});
