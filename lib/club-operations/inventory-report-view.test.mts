import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { InventoryReport } from "./InventoryReport";
import { InventoryViewNav } from "./TeamInventoryOverview";
import { buildStockReport, parseReportFilter } from "./inventory-report";

const filter=parseReportFilter("active","");
const report=buildStockReport(Array.from({length:28},(_,i)=>({id:"a"+i,body:{
  title:"Test "+String(i).padStart(2,"0"),category:"A",location:"B",archived:false,minimum:3,stock:{total:5,repair:1,loans:{"person:private":2}},
}})),"2026-12-30",filter);
const load=async()=>({ok:false as const});
it("paginates report rows, gives count links, and allows material-only users without team links",()=>{
  const view=renderToStaticMarkup(createElement(InventoryReport,{report,filter,page:1,load}));
  expect(view).toContain("Test 24");expect(view).not.toContain("Test 25");expect(view).toContain("1–25 von 28");
  expect(view).toContain("item=a0#bestand-aendern");expect(view).not.toContain("person:private");
  expect(view).toContain("CSV exportieren");
  const nav=renderToStaticMarkup(createElement(InventoryViewNav,{teams:false,report:true,showTeams:false}));
  expect(nav).toContain("Berichte");expect(nav).not.toContain("sicht=teams");expect(nav).toContain('aria-current="page"');
});
it("does not show a download or partial figures when integrity fails",()=>{
  const view=renderToStaticMarkup(createElement(InventoryReport,{report:{ok:false,reason:"integrity"},filter,load}));
  expect(view).toContain("nicht verfügbar");expect(view).not.toContain("CSV exportieren");
});
