import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect,it } from "vitest";
import { InventoryViewNav } from "./TeamInventoryOverview";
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
