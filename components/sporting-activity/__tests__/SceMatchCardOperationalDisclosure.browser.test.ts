// @vitest-environment node
import {compile} from "tailwindcss";
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE||chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));
const folder=resolve("components/sporting-activity");
browserTest("match preparation disclosure preserves focus, controlled state, readiness and parent navigation at all widths",async()=>{
  const base=["theme","preflight","utilities"].map(file=>readFileSync(resolve("node_modules/tailwindcss",file+".css"),"utf8")).join("\n");
  const compiler=await compile(base);
  const css=compiler.build(readFileSync(resolve(folder,"SceMatchCardCollapsibleOperationalDetails.tsx"),"utf8").split(/[\s"'<>\x60]+/));
  const bundle=await build({alias:{"@":resolve(".")},bundle:true,write:false,platform:"browser",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:folder,contents:`
      import {useState} from "react";
      import {createRoot} from "react-dom/client";
      import {SceMatchCardCollapsibleOperationalDetails as Disclosure,SceMatchCardReadinessToggle as Ready} from "./SceMatchCardCollapsibleOperationalDetails";
      function Fixture(){
        const [expanded,setExpanded]=useState(false);
        const [navigation,setNavigation]=useState(0);
        const [pointer,setPointer]=useState(0);
        const detail=<div><p>{"LangeSpielvorbereitungsinformation".repeat(25)}</p><button>Aufstellung ansehen</button></div>;
        return <main><output aria-label="Navigation">{navigation}</output><output aria-label="Pointer">{pointer}</output>
          <article onClick={()=>setNavigation(v=>v+1)} onPointerDown={()=>setPointer(v=>v+1)} style={{border:"1px solid #e2e5e9",padding:12}}>
            <Disclosure matchId="fixture-a" panelId="details-a" summary={<h2>FC Beispiel gegen FC Test</h2>} details={detail}
              summaryControl={({expanded,toggle,panelId})=><Ready expanded={expanded} onToggle={toggle} panelId={panelId}>Vorbereitung offen</Ready>}/>
          </article>
          <article style={{padding:12}}>
            <Disclosure testId="controlled" matchId="fixture-b" panelId="details-b" expanded={expanded} onExpandedChange={setExpanded} summary={<h2>Kontrollierter Test</h2>} details={<p>Kontrollierte Details</p>}/>
            <button onClick={()=>setExpanded(false)}>Extern schliessen</button>
          </article></main>
      }
      createRoot(document.getElementById("root")).render(<Fixture/>);
    `}});
  const browser=await chromium.launch({executablePath});
  try{
    const page=await browser.newPage({locale:"de-CH",hasTouch:true,reducedMotion:"reduce"});
    page.setDefaultTimeout(5000);
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>{errors.push(route.request().url());return route.abort()});
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({content:css+'\n:root{--foreground:#18304a;--surface-2:#f1f5f9;--sce-primary:#a3501a;--border:#e2e5e9}body{padding:12px;color:var(--foreground)}main{max-width:1200px;margin:auto}'});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    const toggle=page.getByTestId("sce-match-collapsible-operational-details-toggle");
    const readiness=page.getByTestId("sce-match-readiness-toggle");
    const panel=page.locator("#details-a");
    const controlled=page.getByTestId("controlled-toggle");
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});
      expect(await toggle.getAttribute("aria-expanded")).toBe("false");
      expect(await toggle.getAttribute("aria-controls")).toBe("details-a");
      expect(await panel.isVisible()).toBe(false);
      expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect((await readiness.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await toggle.press("Enter");
      expect(await panel.isVisible()).toBe(true);
      expect(await readiness.getAttribute("aria-expanded")).toBe("true");
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),String(width)).toBeLessThanOrEqual(width+1);
      expect(await toggle.evaluate(el=>getComputedStyle(el.querySelector("svg")!).transitionDuration)).toBe("0s");
      await toggle.press("Space");
      expect(await panel.isVisible()).toBe(false);
      expect(await toggle.evaluate(el=>el===document.activeElement)).toBe(true);
      await readiness.press("Enter");
      expect(await panel.isVisible()).toBe(true);
      await readiness.click();
      expect(await panel.isVisible()).toBe(false);
      expect(await page.getByLabel("Navigation").textContent()).toBe("0");
      expect(await page.getByLabel("Pointer").textContent()).toBe("0");
    }
    await page.setViewportSize({width:768,height:900});
    await page.evaluate(()=>{document.body.style.zoom="2"});
    await readiness.press("Enter");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await readiness.press("Space");
    await page.evaluate(()=>{document.body.style.zoom="1"});
    await controlled.press("Enter");
    expect(await page.locator("#details-b").isVisible()).toBe(true);
    await page.getByRole("button",{name:"Extern schliessen"}).click();
    expect(await controlled.getAttribute("aria-expanded")).toBe("false");
    expect(await page.locator("#details-b").isVisible()).toBe(false);
    expect(errors).toEqual([]);
  }finally{await browser.close()}
},30000);
