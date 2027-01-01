import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect,it } from "vitest";
import { InventoryViewNav } from "./TeamInventoryOverview";
import { isMaterialBatchRequest } from "./material-route-mode";
it.each([
  [{teams:false},"Bestände"],
  [{teams:false,catalog:true},"Katalog"],
  [{teams:true},"Teams"],
  [{teams:false,report:true},"Berichte"],
] as const)("keeps all four routes and one active navigation state: %j", (props,label)=>{
  const html=renderToStaticMarkup(createElement(InventoryViewNav,props));
  for(const path of ["?sicht=katalog","?sicht=teams","?sicht=bericht"])expect(html).toContain(path);
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html.match(/<a [^>]*aria-current="page"[\s\S]*?<\/a>/)?.[0]).toContain(label);
});
it("preserves material-only permission for all views",()=>{
  const html=renderToStaticMarkup(createElement(InventoryViewNav,{teams:false,catalog:true,showTeams:false}));
  expect(html).not.toContain("sicht=teams");expect(html).toContain("sicht=bericht");expect(html).toContain("sicht=katalog");
});

it("offers the order queue only with explicit teams and people authority; one selected view",()=>{
  const html=renderToStaticMarkup(createElement(InventoryViewNav,{teams:false,showOrders:true,orders:true}));
  expect(html).toContain("sicht=bestellungen");
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html.match(/<a [^>]*aria-current="page"[\s\S]*?<\/a>/)?.[0]).toContain("Bestellungen");
  expect(renderToStaticMarkup(createElement(InventoryViewNav,{teams:true}))).not.toContain("sicht=bestellungen");
});

it("separates submitted order review from supplier drafts with independent visibility and active state",()=>{
  const props={teams:false,showOrders:true,showSupplierDraft:true,supplierDraft:true};
  const html=renderToStaticMarkup(createElement(InventoryViewNav,props));
  expect(html).toContain("sicht=bestellungen");expect(html).toContain("sicht=lieferanten");
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html.match(/<a [^>]*aria-current="page"[\s\S]*?<\/a>/)?.[0]).toContain("Lieferantenentwürfe");
  expect(renderToStaticMarkup(createElement(InventoryViewNav,{teams:false,showOrders:true}))).not.toContain("sicht=lieferanten");
  expect(renderToStaticMarkup(createElement(InventoryViewNav,{teams:false,showSupplierDraft:true}))).not.toContain("sicht=bestellungen");
});

it("keeps trainer demand, reviewed requests and supplier planning independently visible",()=>{
  for(const [key,label] of [["teamDemand","Teambedarf"],["orders","Bestellungen"],["supplierDraft","Lieferantenentwürfe"]] as const){
    const html=renderToStaticMarkup(createElement(InventoryViewNav,{teams:false,showOrders:true,showSupplierDraft:true,showTeamDemand:true,[key]:true}));
    for(const route of ["sicht=teambedarf","sicht=bestellungen","sicht=lieferanten"])expect(html).toContain(route);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html.match(/<a [^>]*aria-current="page"[\s\S]*?<\/a>/)?.[0]).toContain(label);
  }
  expect(renderToStaticMarkup(createElement(InventoryViewNav,{teams:false,showOrders:true,showSupplierDraft:true}))).not.toContain("sicht=teambedarf");
});

it("preserves material query precedence while isolating the batch module",()=>{
  expect(isMaterialBatchRequest({batch:"1",team:"team-a"})).toBe(true);
  expect(isMaterialBatchRequest({batch:"1",item:"stock-a"})).toBe(false);
  expect(isMaterialBatchRequest({batch:"1",new:"1"})).toBe(false);
  expect(isMaterialBatchRequest({batch:["1","0"]})).toBe(false);
  expect(isMaterialBatchRequest({batch:"1",item:["stock-a","stock-b"]})).toBe(true);
  expect(isMaterialBatchRequest({sicht:"katalog"})).toBe(false);
});
