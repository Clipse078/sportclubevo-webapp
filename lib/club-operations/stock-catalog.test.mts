import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StockCatalog } from "./StockCatalog";
import { InventoryViewNav } from "./TeamInventoryOverview";
import { buildCatalog, buildCatalogDistribution, catalogTeamHoldings, parseCatalogFilter, type CatalogSource } from "./stock-catalog";

const base:CatalogSource = {id:"ball",body:{ title:"Trainingsball",variant:"Gr. 4",category:"Sport",location:"Lager",minimum:5,archived:false,
  stock:{total:20,repair:2,loans:{"team:alpha":3,"person:private":4,"team:foreign":1}},
  lots:[{holder:"team:alpha",quantity:3,due:"2026-12-31"},{holder:"person:private",quantity:4,due:""},{holder:"team:foreign",quantity:1,due:""}]}};
describe("stock catalog projection",()=>{
  it("uses actual stock balances, filters category and title and keeps raw holders out of the view",()=>{
    const filter=parseCatalogFilter({q:"ball lager",kategorie:"Sport",artikel:"ball"});
    const view=buildCatalog([base],filter);
    expect(view).toMatchObject({ok:true,count:1,selected:{id:"ball",free:10,issued:8,total:20,minimum:5}});
    expect(JSON.stringify(view)).not.toMatch(/person:|private|foreign|lots|loans/);
    expect(buildCatalog([base],parseCatalogFilter({q:"unknown"}))).toMatchObject({ok:true,count:0,selected:null});
  });
  it("uses exact team IDs and masks unknown or personal holder data",()=>{
    const distribution=buildCatalogDistribution(catalogTeamHoldings(base),[{id:"alpha",name:"F2",isActive:true}]);
    expect(distribution).toEqual({teams:[{id:"alpha",name:"F2",isActive:true,issued:3}],unresolved:1});
    expect(JSON.stringify(distribution)).not.toMatch(/foreign|private|person/);
  });
  it("clamps page, handles archives, and rejects inconsistent stock",()=>{
    const rows=Array.from({length:27},(_,i)=>({id:"x"+i,body:{...base.body,title:"Artikel "+String(i).padStart(2,"0")}}));
    expect(buildCatalog(rows,parseCatalogFilter({seite:"99999999"}))).toMatchObject({ok:true,page:2,pages:2,count:27,items:[{id:"x25"},{id:"x26"}]});
    expect(buildCatalog([{...base,body:{...base.body,archived:true}}],parseCatalogFilter({status:"all"}))).toEqual({ok:false,reason:"integrity"});
    expect(buildCatalog([{...base,body:{...base.body,lots:[]}}],parseCatalogFilter({}))).toEqual({ok:false,reason:"integrity"});
  });
  it("renders catalog selection, stock data and canonical management links without exposing unrelated holders",()=>{
    const filter=parseCatalogFilter({});
    const view=buildCatalog([base],filter);
    if(!view.ok)throw Error("fixture");
    view.distribution=buildCatalogDistribution(catalogTeamHoldings(base),[{id:"alpha",name:"F2",isActive:true}]);
    const html=renderToStaticMarkup(createElement(StockCatalog,{view,filter,canIssue:true}));
    expect(html).toContain("Trainingsball");
    expect(html).toContain("saisonübergreifend");
    expect(html).toContain("3 Stk.");
    expect(html).toContain("item=ball#ausgeben");
    expect(html).toContain("sicht=teams&amp;team=alpha");
    expect(html).not.toMatch(/person:|private|foreign/);
    const restricted=renderToStaticMarkup(createElement(StockCatalog,{view:{...view,distribution:null},filter,canIssue:false}));
    expect(restricted).not.toContain("Teamzuordnungen");
    expect(restricted).not.toContain("#ausgeben");
    const nav=renderToStaticMarkup(createElement(InventoryViewNav,{teams:false,catalog:true,showTeams:false}));
    expect(nav).toContain("Katalog");
    expect(nav).not.toContain("sicht=teams");
  });
});

it("separates held stock from issued units without exposing request identifiers",()=>{
  const held={...base,body:{...base.body,stock:{...base.body.stock,reservations:{"private-request":3}}}};
  const view=buildCatalog([held],parseCatalogFilter({artikel:"ball"}));
  expect(view).toMatchObject({ok:true,selected:{free:7,issued:8,reserved:3}});
  expect(JSON.stringify(view)).not.toContain("private-request");
});
