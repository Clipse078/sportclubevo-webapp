import { expect, it } from "vitest";
import { buildStockReport, exportStockCsv, parseReportFilter, STOCK_REPORT_LIMIT, type StockReportSource } from "./inventory-report";

const today = "2026-12-30";
const source = (id: string, patch: Record<string,unknown> = {}): StockReportSource => ({ id, body: {
  title: "Trainingsball", variant: "Grösse 4", category: "Training", location: "Lager",
  archived: false, minimum: 5, stock: { total: 20, repair: 3, loans: { "person:PRIVATE": 8, "team:PRIVATE": 4 } },
  lots: [
    { holder: "person:PRIVATE", quantity: 3, due: "2026-12-28" },
    { holder: "person:PRIVATE", quantity: 5, due: "2027-01-03" },
    { holder: "team:PRIVATE", quantity: 4, due: "" },
  ],
  note: "PRIVATE NOTE", responsible: "person:PRIVATE", lastCount: "2026-12-20", ...patch,
} });
it("reconciles current inventory and uses actual club-day deadlines, hiding holders and notes", () => {
  const report = buildStockReport([source("a"),source("b",{archived:true,stock:{total:10,repair:0,loans:{}},lots:[]}),source("c",{title:"Leibchen",lastCount:null})],today,parseReportFilter("active",""));
  expect(report).toMatchObject({ ok:true, totals: { articles:2,total:40,free:10,issued:24,repair:6,low:2,late:6,uncounted:1 },
    rows:expect.arrayContaining([expect.objectContaining({id:"a",late:3,soon:5,undated:4,lastCount:"2026-12-20"})]) });
  expect(JSON.stringify(report)).not.toContain("PRIVATE");
  expect(buildStockReport([source("a"),source("b",{archived:true,stock:{total:10,repair:0,loans:{}},lots:[]})],today,parseReportFilter("archive","")).ok).toBe(true);
});
it("filters by article, status, category and location with a bounded search", () => {
  const rows=[source("a"),source("b",{title:"Reparaturfrei",minimum:0,stock:{total:5,repair:0,loans:{}},lots:[],lastCount:null})];
  for (const status of ["low","late","repair"]) expect(buildStockReport(rows,today,parseReportFilter(status,"GRÖSSE"))).
    toMatchObject({ok:true,rows:[expect.objectContaining({id:"a"})]});
  expect(buildStockReport(rows,today,parseReportFilter("uncounted","Lager"))).toMatchObject({ok:true,rows:[expect.objectContaining({id:"b"})]});
  expect(parseReportFilter(["archive"],"x".repeat(150))).toEqual({status:"active",query:"x".repeat(100)});
});
it("rejects malformed stock, duplicate rows, inconsistent lots, impossible dates and overflow rather than exporting partial data", () => {
  for (const rows of [
    [source("a"),source("a")],
    [source("a",{stock:{total:4,repair:2,loans:{"person:PRIVATE":9}}})],
    [source("a",{lots:[]})], [source("a",{lastCount:"2027-02-30"})],
    [source("a",{lots:[{holder:"person:PRIVATE",quantity:8,due:"2026-99-01"},{holder:"team:PRIVATE",quantity:4,due:""}]})],
  ]) expect(buildStockReport(rows,today,parseReportFilter("active",""))).toEqual({ok:false,reason:"integrity"});
  expect(buildStockReport(Array.from({length:STOCK_REPORT_LIMIT+1},(_,i)=>source("a"+i)),today,parseReportFilter("active",""))).toEqual({ok:false,reason:"limit"});
});
it("exports semicolon-separated UTF-8, escapes quotes and formulas, and includes every filtered row without private data", () => {
  const report = buildStockReport([source("a",{title:" \t=HYPERLINK(1)",variant:'"XL";S'}),source("b",{title:"@SUM(1)",category:"-Formel",location:"+Lager"})],
    today,parseReportFilter("active",""));
  if (!report.ok) throw Error("fixture");
  const csv=exportStockCsv(report);
  expect(csv.startsWith("\uFEFF")).toBe(true);
  expect(csv).toContain('"\'  =HYPERLINK(1)"');
  expect(csv).toContain('"""XL"";S"');
  expect(csv).toContain('"\'@SUM(1)"');
  expect(csv).toContain('"\'-Formel"');
  expect(csv).toContain('"\'+Lager"');
  expect(csv.trim().split("\r\n")).toHaveLength(3);
  expect(csv).not.toContain("PRIVATE");
});

it("counts reserved units separately and never exports exact reservation identifiers",()=>{
  const row=source("held",{stock:{total:20,repair:3,loans:{"person:PRIVATE":8,"team:PRIVATE":4},reservations:{"private-request":2}}});
  const report=buildStockReport([row],today,parseReportFilter("active",""));
  expect(report).toMatchObject({ok:true,totals:{total:20,free:3,issued:12,reserved:2,repair:3}});
  if(!report.ok)throw Error("fixture");
  expect(exportStockCsv(report)).toContain('"Reserviert"');
  expect(exportStockCsv(report)).not.toContain("private-request");
});
