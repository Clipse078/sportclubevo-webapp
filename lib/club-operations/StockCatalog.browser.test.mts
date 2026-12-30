// @vitest-environment node
import { compile } from "tailwindcss";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { StockCatalog } from "./StockCatalog";
import { buildCatalog, parseCatalogFilter, buildCatalogDistribution, catalogTeamHoldings, type CatalogSource } from "./stock-catalog";

it("renders actual catalog component in Chromium and exercises selection, search, keyboard and responsive layout", async () => {
  const compiler=await compile(["theme","preflight","utilities"].map(part=>readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const source=readFileSync(resolve("lib/club-operations/StockCatalog.tsx"),"utf8");
  const css=compiler.build(source.split(/[\s"'<>\x60]+/));
  const rows:CatalogSource[]=Array.from({length:30},(_,i)=>({id:"article-"+i,body:{
    title:i===0?"Trainingsball":i===1?"Markierkegel":"Testartikel "+String(i).padStart(2,"0"),
    category:i===0?"Bälle":"Training",location:"Lager",minimum:2,archived:false,
    stock:{total:12,repair:1,loans:{"team:alpha":3,"person:private":2}},
  }}));
  const browser=await chromium.launch({executablePath:process.env.SCE_TEST_CHROMIUM_EXECUTABLE||chromium.executablePath(),headless:true});
  try {
    const page=await browser.newPage({viewport:{width:390,height:850},locale:"de-CH",reducedMotion:"reduce"});
    const errors:string[]=[];
    page.setDefaultTimeout(5000); page.setDefaultNavigationTimeout(10000);
    page.on("requestfailed", request => console.info("catalog request failed",request.url(),request.failure()));
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("http://catalog.test/**",async route=>{
      console.info("catalog fixture route",route.request().url());
      const q=Object.fromEntries(new URL(route.request().url()).searchParams);
      const filter=parseCatalogFilter(q);
      const view=buildCatalog(rows,filter);
      if(view.ok&&view.selected){
        const row=rows.find(row=>row.id===view.selected?.id)!;
        view.distribution=buildCatalogDistribution(catalogTeamHoldings(row),[{id:"alpha",name:"F2",isActive:true}]);
      }
      await route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+
        ':root{--sce-primary:#925024;--text-2:#52606f;--surface:#fff;--surface-2:#f8f6f3;--border:#c8d1dc;--border-strong:#8796a5;--sce-color-surface-selected:#efdfd2}body{padding:16px;color:#18304a}.fca-button-secondary,.fca-button-primary{display:inline-flex;align-items:center;padding:8px 12px;border:1px solid #8796a5;border-radius:8px}.fca-button-primary{background:#925024;color:white}</style></head><body>'+
        renderToStaticMarkup(createElement(StockCatalog,{view,filter,canIssue:true}))+'</body></html>'});
    });
    await page.goto("http://catalog.test/vereinsleitung/material?sicht=katalog");
    console.info("catalog initial navigation",page.url());
    for (const width of [320,390,768,1280,1440,3440]) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect(await page.getByRole("region",{name:"Artikeldetails"}).isVisible()).toBe(true);
    }
    await page.setViewportSize({width:390,height:850});
    const search=page.getByRole("searchbox",{name:"Artikel suchen"});
    await search.focus();await search.fill("Trainingsball");
    await Promise.all([page.waitForURL(/q=Trainingsball/),page.getByRole("button",{name:"Suchen"}).click()]);
    console.info("catalog search complete",page.url());
    expect(await page.getByRole("heading",{name:"Trainingsball"}).isVisible()).toBe(true);
    expect(await page.getByRole("link",{name:"Ausgeben",exact:true}).getAttribute("href")).toBe("/vereinsleitung/material?item=article-0#ausgeben");
    expect(await page.getByRole("link",{name:/F2/}).getAttribute("href")).toContain("team=alpha");
    expect(await page.locator("body").innerText()).not.toContain("person:private");
    await Promise.all([page.waitForURL(url=>!url.searchParams.has("q")),page.getByRole("link",{name:"Zurücksetzen"}).click()]);
    console.info("catalog reset complete",page.url());
    await page.getByRole("link",{name:/Markierkegel/}).focus();
    await Promise.all([page.waitForURL(/artikel=article-1/),page.keyboard.press("Enter")]);
    console.info("catalog selection complete",page.url());
    expect(await page.getByRole("heading",{name:"Markierkegel"}).isVisible()).toBe(true);
    expect(errors).toEqual([]);
  } finally {await browser.close();}
},45000);
