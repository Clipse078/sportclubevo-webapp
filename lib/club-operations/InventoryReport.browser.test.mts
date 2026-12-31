// @vitest-environment node
import { build } from "esbuild";
import { compile } from "tailwindcss";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";

it("renders the report, changes filters, downloads a full CSV and works at desktop and phone widths", async () => {
  const compiler=await compile(["theme","preflight","utilities"].map(part=>readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(["InventoryReport.tsx","InventoryReportDownload.tsx"].map(path=>readFileSync(resolve("lib/club-operations",path),"utf8")).join(" ").split(/[\s"'<>]+/));
  const bundle=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import { createRoot } from "react-dom/client";
      import { InventoryReport } from "./lib/club-operations/InventoryReport";
      import { buildStockReport,parseReportFilter,exportStockCsv } from "./lib/club-operations/inventory-report";
      const rows=Array.from({length:30},(_,i)=>({id:"article-"+i,body:{
        title:i===0?"Trainingsball":i===1?"Markierkegel":"Testartikel "+String(i).padStart(2,"0"),
        category:i===0?"Bälle":"Training",location:"Lager",minimum:i===0?5:0,archived:false,
        stock:{total:12,repair:1,loans:{"person:private":6}},lastCount:i===0?"2026-12-20":null,
        lots:[{holder:"person:private",quantity:6,due:"2026-12-28"}]
      }}));
      const params=new URLSearchParams(location.search),filter=parseReportFilter(params.get("status"),params.get("q"));
      const report=buildStockReport(rows,"2026-12-30",filter);
      createRoot(document.getElementById("root")).render(<InventoryReport report={report} filter={filter} page={Number(params.get("seite"))||1}
        load={async()=>report.ok?({ok:true,csv:exportStockCsv(report),filename:"material-inventar-2026-12-30.csv"}):({ok:false})}/>);
    `}});
  const browser=await chromium.launch({executablePath:process.env.SCE_TEST_CHROMIUM_EXECUTABLE||chromium.executablePath(),headless:true});
  try {
    const page=await browser.newPage({viewport:{width:390,height:850},locale:"de-CH",acceptDownloads:true,reducedMotion:"reduce"});
    const errors:string[]=[];
    page.setDefaultTimeout(5000);page.setDefaultNavigationTimeout(10000);
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("http://report.test/**",route=>route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+
      ':root{--sce-primary:#925024;--text-2:#52606f;--surface:#fff;--surface-2:#f8f6f3;--border:#c8d1dc;--border-strong:#8796a5}body{padding:16px;color:#18304a}.fca-button-secondary{display:inline-flex;align-items:center;padding:8px 12px;border:1px solid #8796a5;border-radius:8px}</style></head><body><main id="root"></main><script>'+bundle.outputFiles[0]!.text.replaceAll("</script","<\\/script")+'</script></body></html>'}));
    await page.goto("http://report.test/vereinsleitung/material?sicht=bericht");
    await page.getByRole("heading",{name:"Bestandsbericht"}).waitFor();
    for (const width of [320,390,768,1440,3440]) {
      await page.setViewportSize({width,height:880});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect(await page.getByRole("button",{name:"CSV exportieren"}).isVisible()).toBe(true);
    }
    const pending=page.waitForEvent("download");
    await page.getByRole("button",{name:"CSV exportieren"}).focus();
    await page.keyboard.press("Enter");
    const download=await pending;
    expect(download.suggestedFilename()).toBe("material-inventar-2026-12-30.csv");
    const stream=await download.createReadStream();
    const chunks:Buffer[]=[];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const csv=Buffer.concat(chunks).toString("utf8");
    expect(csv.trim().split("\r\n")).toHaveLength(31);
    expect(csv).not.toContain("person:private");
    await page.setViewportSize({width:390,height:850});
    await Promise.all([page.waitForURL(/seite=2/),page.getByRole("link",{name:"Weiter"}).click()]);
    await page.getByText("26–30 von 30").waitFor();
    await page.getByLabel("Bestandsstatus").selectOption("low");
    await Promise.all([page.waitForURL(/status=low/),page.getByRole("button",{name:"Anzeigen"}).click()]);
    await page.getByRole("heading",{name:"Trainingsball"}).waitFor();
    expect(await page.getByRole("heading",{name:"Markierkegel"}).count()).toBe(0);
    expect(await page.getByRole("link",{name:"Bestand prüfen / zählen"}).getAttribute("href")).toBe("/vereinsleitung/material?item=article-0#bestand-aendern");
    expect(errors).toEqual([]);
  } finally {await browser.close();}
},45000);
