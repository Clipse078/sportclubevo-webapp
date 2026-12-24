// @vitest-environment node
import { compile } from "tailwindcss";
import { build } from "esbuild";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest("material demo keeps row metadata, keyboard disclosure and columns aligned",async()=>{
  const folder=resolve("app/(admin)/vereinsleitung/material");
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const bundle=await build({
    bundle:true,write:false,metafile:true,platform:"browser",jsx:"automatic",alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"isolated-material-shell",setup(b){
      b.onResolve({filter:/^@\/components\/(icons\/.*|ui\/(page|patterns))$/},args=>
        ({path:args.path,namespace:"frame"}));
      b.onLoad({filter:/.*/,namespace:"frame"},()=>({loader:"jsx",resolveDir:folder,contents:`
        export const PageShell=({children})=><main>{children}</main>;
        export const SectionCard=({children})=><section>{children}</section>;
        export const ListPagePattern=({title,headerActions,headerBadge,children})=>
          <div><h1>{title}</h1>{headerBadge}{headerActions}{children}</div>;
        export const ArchiveSceIcon=props=><svg aria-hidden="true" className={props.className}/>;
        export const MaterialInventorySceIcon=ArchiveSceIcon, ProductDomainSceIcon=ArchiveSceIcon;
      `}));
    }}],
    stdin:{loader:"tsx",resolveDir:folder,contents:`
      import {createRoot} from "react-dom/client";
      import MaterialPage from "./page";
      createRoot(document.getElementById("root")).render(<MaterialPage/>);
    `},
  });
  const source=Object.keys(bundle.metafile.inputs).filter(p=>/^(app|components)\//.test(p))
    .map(p=>readFileSync(resolve(p),"utf8")).join(" ");
  const css=compiler.build(source.split(/[\s"'<>\x60]+/));
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({reducedMotion:"reduce",locale:"de-CH",viewport:{width:320,height:800}});
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({content:css+"\n:root{--sce-primary:#925024;--foreground:#18304a;--text-2:#52606f;--muted:#52606f;--surface:#fff;--surface-2:#f8f6f3;--border:#c8d1dc}body{padding:16px;color:var(--foreground)}"});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    const table=page.getByRole("table",{name:"Materialbestand"});
    await table.waitFor();
    await page.getByText(/Demodaten/).waitFor();
    expect(await page.getByRole("button",{name:/Material erfassen/}).count()).toBe(0);
    expect(await page.locator('[data-sce-card-family="summary-metric"]').count()).toBe(4);
    expect((await table.boundingBox())!.y).toBeLessThan(600);
    const first=table.locator("tbody tr").first();
    const summary=first.locator("summary");
    expect(await table.getByRole("rowheader").count()).toBe(12);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      const expected=width<640?2:width<768?3:width<1024?4:width<1280?5:7;
      const headings=table.getByRole("columnheader");
      expect(await headings.count()).toBe(expected);
      expect(await headings.allTextContents()).toContain("Status");
      const mismatch=await table.evaluate(el=>{
        const columns=Array.from(el.querySelectorAll("thead th")).filter(cell=>cell.clientWidth);
        return Array.from(el.querySelectorAll("tbody tr")).some(row=>{
          const cells=Array.from(row.children).filter(cell=>cell.clientWidth);
          return cells.length!==columns.length || cells.some((cell,i)=>
            Math.abs(cell.getBoundingClientRect().left-columns[i]!.getBoundingClientRect().left)>1);
        });
      });
      expect(mismatch,String(width)).toBe(false);
      expect(await table.evaluate(el=>el.scrollWidth-el.parentElement!.clientWidth)).toBeLessThanOrEqual(1);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect(await first.innerText()).toContain("Materialraum Im Brüel");
      expect(await first.innerText()).toContain("Verfügbar");
      if(width<1280){
        expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(await summary.innerText()).toContain("Details");
        expect(await summary.textContent()).toContain("Matchbälle");
        await summary.press("Enter");
        expect(await first.innerText()).toContain("M. Keller");
        expect(await first.innerText()).toContain("05. Aug 2026");
        expect(await first.locator("details").evaluate(e=>e.hasAttribute("open"))).toBe(true);
        await summary.press("Space");
        expect(await first.innerText()).not.toContain("M. Keller");
      }else{
        expect(await summary.isVisible()).toBe(false);
        expect(await first.innerText()).toContain("M. Keller");
      }
    }
    await page.setViewportSize({width:768,height:850});
    await page.evaluate(()=>document.body.style.zoom="2");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await page.emulateMedia({forcedColors:"active"});
    await page.getByRole("region",{name:"Materialbestand"}).focus();
    await page.keyboard.press("Tab");
    expect(await summary.evaluate(e=>document.activeElement===e && getComputedStyle(e).outlineStyle!=="none")).toBe(true);
    expect(errors).toEqual([]);
  }finally{await browser.close()}
},45000);
