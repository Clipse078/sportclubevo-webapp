// @vitest-environment node
import {compile} from "tailwindcss";
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

const exe=process.env.SCE_TEST_CHROMIUM_EXECUTABLE||chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(exe));
const dir=resolve("components/admin/vereinsleitung");

browserTest("grouped meeting rows keep unique accessible names, responsive metadata and manager-only edit links",async()=>{
  const base=["theme","preflight","utilities"].map(file=>readFileSync(resolve("node_modules/tailwindcss",file+".css"),"utf8")).join("\n");
  const compiler=await compile(base);
  const sources=[
    resolve(dir,"VereinsleitungMeetingsGroupedList.tsx"),
    resolve(dir,"VereinsleitungMeetingsList.tsx"),
    resolve("components/admin/club-development/sce-club-development-surface-styles.ts"),
    resolve("components/admin/shared/VisibilityScopeBadge.tsx"),
  ];
  const css=compiler.build(sources.flatMap(path=>readFileSync(path,"utf8").split(/[\s"'<>\x60]+/)));
  // Actual list, grouping, tenant formatters and visibility badge. Only the
  // Next.js navigation shell, domain icon and non-interactive badge chrome
  // are replaced in this isolated network-free fixture.
  const shims:Record<string,string>={
    "@/components/sce/navigation/IntentLink":`export default function Link({children,href,...props}){return <a href={href} {...props} onClick={e=>{e.preventDefault();document.querySelector("output").textContent=href}}>{children}</a>}`,
    "next/link":`export const useLinkStatus=()=>({pending:false})`,
    "@/components/icons/ProductDomainSceIcon":`export const ProductDomainSceIcon=()=>null`,
    "@/components/admin/shared/ReviewStageBadge":`export default function ReviewStageBadge(){return <span>Entwurf</span>}`,
    "@/components/ui":`export const Badge=({children})=><span>{children}</span>`,
  };
  const bundle=await build({bundle:true,write:false,platform:"browser",jsx:"automatic",define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"meeting-fixture-seams",setup(b){
      b.onResolve({filter:/^(?:@\/components\/|next\/link$)/},args=>shims[args.path]!==undefined?{path:args.path,namespace:"fixture"}:undefined);
      b.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:shims[args.path],loader:"tsx",resolveDir:dir}));
    }}],
    alias:{"@":resolve(".")},
    stdin:{loader:"tsx",resolveDir:dir,contents:`
      import {useState} from "react";
      import {createRoot} from "react-dom/client";
      import Grouped from "./VereinsleitungMeetingsGroupedList";
      import List from "./VereinsleitungMeetingsList";
      const long="SehrLangeOrtsangabeOhneTrennzeichen".repeat(8);
      const meetings=Array.from({length:28},(_,i)=>({
        slug:"fixture-"+i,title:"Vereinsleitungssitzung",
        meetingDate:new Date(Date.UTC(i<7?2090:2000,0,i+1,17,30)),
        location:i%2===0?long:"Online-Raum",
        attendeeCount:14,plannedDurationMin:95,
        status:i<14?"PLANNED":i<21?"COMPLETED":"CANCELLED",
        reviewStage:"DRAFT",visibilityScope:i%2===0?"PRIVATE":"RESTRICTED",
      }));
      function Fixture(){
        const [manage,setManage]=useState(false);
        const [dense,setDense]=useState(false);
        const [empty,setEmpty]=useState(false);
        return <main><button onClick={()=>setManage(v=>!v)}>Verwaltung umschalten</button><button onClick={()=>setDense(v=>!v)}>Dichte Liste</button><button onClick={()=>setEmpty(v=>!v)}>Leere Liste</button>
          <output aria-label="Navigation"></output>{dense?<List meetings={empty?[]:meetings} groupLabel="Alle Sitzungen" canManage={manage}/>:<Grouped meetings={empty?[]:meetings} canManage={manage} locale="de-CH" timezone="Europe/Zurich"/>}</main>
      }
      createRoot(document.getElementById("root")).render(<Fixture/>);
    `}});
  const browser=await chromium.launch({executablePath:exe});
  try{
    const page=await browser.newPage({locale:"de-CH",reducedMotion:"reduce",hasTouch:true});
    page.setDefaultTimeout(5000);
    const errors:string[]=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",route=>{errors.push(route.request().url());return route.abort()});
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({content:css+'\n:root{--foreground:#18304a;--surface:#fff;--surface-2:#f1f5f9;--sce-primary:#a3501a;--border:#e2e5e9;--text-2:#52647a;--muted:#52647a;--focus-ring:#a3501a}body{padding:12px;color:var(--foreground)}main{max-width:1180px;margin:auto}.sce-count-badge{font-variant-numeric:tabular-nums}'});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    const open=page.getByTestId("vereinsleitung-meeting-card-link"),edit=page.getByTestId("vereinsleitung-meeting-card-edit");
    await open.first().waitFor();
    expect(await page.getByRole("list",{name:"Kommende Sitzungen"}).getByRole("listitem").count()).toBe(7);
    expect(await page.getByRole("list",{name:"Vergangene, noch offene Sitzungen"}).getByRole("listitem").count()).toBe(7);
    expect(await page.getByRole("list",{name:"Abgeschlossene Sitzungen"}).getByRole("listitem").count()).toBe(7);
    expect(await page.getByRole("list",{name:"Abgesagte Sitzungen"}).getByRole("listitem").count()).toBe(7);
    expect(await open.count()).toBe(28);expect(await edit.count()).toBe(0);
    const names=await open.evaluateAll(els=>els.map(el=>el.getAttribute("aria-label")));
    expect(new Set(names).size).toBe(28);
    expect(names.every(n=>n?.includes("Sitzung öffnen")&&n?.includes("Uhr"))).toBe(true);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});await page.evaluate(()=>window.scrollTo(0,0));
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),String(width)).toBeLessThanOrEqual(width+1);
      expect((await open.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await open.first().focus();await open.first().press("Enter");
      expect(await page.getByLabel("Navigation").textContent()).toBe("/vereinsleitung/meetings/fixture-0");
      await page.getByRole("button",{name:"Verwaltung umschalten"}).click();
      expect(await edit.count()).toBe(28);
      expect((await edit.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),String(width)+" manager").toBeLessThanOrEqual(width+1);
      await edit.first().focus();await edit.first().press("Enter");
      expect(await page.getByLabel("Navigation").textContent()).toBe("/vereinsleitung/meetings/fixture-0/edit");
      await page.getByRole("button",{name:"Verwaltung umschalten"}).click();
      expect(await edit.count()).toBe(0);
    }
    await page.setViewportSize({width:768,height:900});
    await page.evaluate(()=>{document.body.style.zoom="2"});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await page.getByRole("button",{name:"Verwaltung umschalten"}).click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await page.evaluate(()=>{document.body.style.zoom="1"});
    await page.getByRole("button",{name:"Dichte Liste"}).click();
    expect(await page.getByRole("list",{name:"Alle Sitzungen"}).getByRole("listitem").count()).toBe(28);
    await open.last().scrollIntoViewIfNeeded();
    await open.last().focus();await open.last().press("Enter");
    expect(await page.getByLabel("Navigation").textContent()).toBe("/vereinsleitung/meetings/fixture-27");
    expect(await page.getByRole("listitem").first().evaluate(el=>getComputedStyle(el).contentVisibility)).toBe("auto");
    await page.getByRole("button",{name:"Leere Liste"}).click();
    expect(await open.count()).toBe(0);
    expect(await edit.count()).toBe(0);
    expect(errors).toEqual([]);
  }finally{await browser.close()}
},45000);
