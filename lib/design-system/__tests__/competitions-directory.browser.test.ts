// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {build} from "esbuild";
import {chromium} from "playwright";
import {compile} from "tailwindcss";
import {it,expect} from "vitest";

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE||chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("competition directory keeps page scope, mobile actions, reader controls and failure recovery",async()=>{
  const css=await compile(["theme","preflight","utilities"].map(k=>readFileSync("node_modules/tailwindcss/"+k+".css","utf8")).join("\n"));
  const bundle=await build({bundle:true,write:false,platform:"browser",jsx:"automatic",metafile:true,
    alias:{"@":resolve(".")},define:{"process.env.NODE_ENV":'"production"'},
    stdin:{resolveDir:resolve("."),loader:"tsx",contents:`
      import {createRoot} from "react-dom/client";
      import Workspace from "@/components/admin/competitions/CompetitionsListWorkspace";
      const root=createRoot(document.getElementById("root"));
      const base={officialName:"Cup",shortName:null,groupName:"Nord",competitionType:"TOURNAMENT_SERIES",gender:"MIXED",
        ageCategory:"FF-14",provider:"SFV",externalSeasonId:2027,lastSyncedAt:"2026-12-01T00:00:00.000Z",assignedTeamCount:12};
      const rows=Array.from({length:25},(_,i)=>({...base,id:"cup/"+i,officialName:"Cup "+i,isArchived:i===1}));
      rows[2]={...rows[2],officialName:"Wettkampf".repeat(18),shortName:"Kurz",groupName:"Region".repeat(16),ageCategory:"U".repeat(32)};
      window.calls=[];window.urls=[];window.refreshes=0;
      window.fetch=(url,init)=>new Promise((resolve,reject)=>{
        window.calls.push([url,init.method,init.body]);
        window.respond=(status,data)=>status?resolve(new Response(JSON.stringify(data),{status})):reject(new Error("offline"));
      });
      window.params=new URLSearchParams("page=2&gender=MIXED&tab=all");
      window.show=(role="admin",empty=false,filter=true)=>root.render(<Workspace
        page={Number(window.params.get("page")||1)} pageCount={empty?1:4} pageSize={25} totalItems={empty?0:91}
        competitions={empty?[]:rows} canManage={role!=="reader"} canDelete={role==="admin"} canSync={role==="admin"}
        hasSearchFilter={filter} />);
      window.visit=href=>{
        window.urls.push(href);
        window.params=new URL(href,"https://fixture.invalid").searchParams;
        window.show();
      };
      window.show();
    `},
    plugins:[{name:"in-memory",setup(b){
      b.onResolve({filter:/^@\/components\/sce\/dense$/},()=>({path:"dense",namespace:"fixture"}));
      b.onResolve({filter:/^(next\/navigation|@\/components\/(icons\/domain-sce-icon-components|sce\/feedback\/SceEmptyState)|\.\/Competition(sSyncButton|sCreateButton|EditDialog|DeleteButton))$/},a=>({path:a.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},({path})=>({loader:"tsx",resolveDir:resolve("."),contents:
        path==="dense"?["SceDataTable","SceDataTableRow","SceDenseSurface","SceDenseToolbar","SceEntityIdentity"].map(k=>'export * from "@/components/sce/dense/'+k+'";').join("\n"):
        path.startsWith("./")?'export default function Fixture(){return <button>'+path.slice(2)+'</button>}':
        `export const usePathname=()=>"/dashboard/competitions",useRouter=()=>({push:window.visit,replace:window.visit,refresh:()=>window.refreshes++}),
          useSearchParams=()=>window.params;
          export { Trophy as CompetitionSceIcon,Archive as ArchiveSceIcon } from "lucide-react";
          export function SceEmptyState({title}){return <p>{title}</p>}`}));
    }}]});
  const inputs=Object.keys(bundle.metafile.inputs).filter(x=>/^(lib|components)\//.test(x));
  const style=css.build(inputs.map(x=>readFileSync(x,"utf8")).join(" ").split(/[\s"'<>\x60]+/));
  const controls=readFileSync("app/globals.css","utf8").match(/\.fca-input,\s*\.fca-select,\s*\.fca-textarea\s*\{[^}]+\}|\.fca-input\.fca-search-input(?:\.fca-combobox-input)?\s*\{[^}]+\}/g);
  expect(controls?.length).toBeGreaterThanOrEqual(3);
  const browser=await chromium.launch({executablePath});
  try{
    const page=await browser.newPage({viewport:{width:320,height:900},reducedMotion:"reduce"});
    page.setDefaultTimeout(5000);
    const errors:string[]=[];
    page.on("pageerror",err=>errors.push(err.message));
    await page.route("**/*",route=>{errors.push(route.request().url());return route.abort()});
    await page.setContent('<!doctype html><html lang="de"><body data-sce-theme="white"><main id="root"></main></body></html>');
    await page.addStyleTag({content:style+controls!.join("\n")+`
      :root{--sce-color-border-strong:#536374;--sce-color-accent-primary:#925024;--radius-lg:10px;--sce-surface-border-elevated:#ccd4dd;--foreground:#18304a;--text-2:#52606f;--muted:#52606f;--sce-primary:#925024;--surface:#fff;--surface-2:#f7f8f9;--surface-3:#faede2;--border:#ccd4dd;--sce-success:#166540;--sce-success-light:#edf9ef}
      body{padding:12px;color:var(--foreground)}#root{max-width:1440px;margin:auto}.fca-select,.fca-button-secondary{padding:6px 10px;border:1px solid var(--border)}
    `});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    const next=page.getByRole("button",{name:"Nächste Seite"});
    const archive=page.getByRole("button",{name:"Archivieren · Cup 0",exact:true});
    const restore=page.getByRole("button",{name:"Wiederherstellen · Cup 1",exact:true});
    const search=page.getByTestId("competitions-search");
    await archive.waitFor();
    await page.getByText("Weitere Filter Mixed").waitFor();
    expect(await page.locator("tbody tr").count()).toBe(25);
    expect(await page.getByText("CompetitionDeleteButton").count()).toBe(1);
    for(const width of [320,390,768,1180,1440,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:920});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),"body "+width).toBeLessThanOrEqual(width+1);
      const overflow=await page.getByTestId("competitions-table-shell").evaluate(el=>el.scrollWidth-el.clientWidth);
      expect(overflow,"table "+width).toBeLessThanOrEqual(1);
      expect(await page.locator("tbody tr").first().evaluate(el=>getComputedStyle(el).display)).toBe(width<1024?"grid":"table-row");
      expect(await search.evaluate(el=>{
        const icon=el.parentElement!.querySelector("svg")!.getBoundingClientRect();
        return el.getBoundingClientRect().left+parseFloat(getComputedStyle(el).paddingLeft)>icon.right;
      })).toBe(true);
      for(const action of [archive,restore,next,search]){
        const box=(await action.boundingBox())!;
        expect(Math.min(box.width,box.height),"touch "+width).toBeGreaterThanOrEqual(44);
      }
    }
    await page.setViewportSize({width:768,height:900});
    await page.evaluate(()=>document.body.style.zoom="2");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await page.evaluate(()=>document.body.style.zoom="1");
    await page.setViewportSize({width:320,height:900});
    const icon=page.locator("[data-competition-icon]").first();
    expect(await icon.evaluate(el=>getComputedStyle(el).backgroundImage)).toContain("linear-gradient");
    expect(await page.locator("tbody tr").first().evaluate(el=>getComputedStyle(el).transitionProperty)).toBe("none");
    const contrast=await icon.evaluate(el=>{
      function luminance(rgb:number[]){
        const [r,g,b]=rgb.map(n=>n/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
        return .2126*r+.7152*g+.0722*b;
      }
      const foreground=luminance(getComputedStyle(el).color.match(/\d+/g)!.map(Number));
      return Math.min(...[[255,255,255],[250,237,226]].map(rgb=>(luminance(rgb)+.05)/(foreground+.05)));
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await page.evaluate(()=>document.body.dataset.sceTheme="dark");
    expect(await icon.evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
    await page.evaluate(()=>document.body.dataset.sceTheme="white");
    await page.emulateMedia({forcedColors:"active"});
    expect(await page.locator("[data-competition-icon]").first().evaluate(el=>getComputedStyle(el).backgroundImage)).toBe("none");
    await next.press("Tab");
    await next.focus();
    await next.press("Enter");
    await page.waitForFunction(()=>document.activeElement?.textContent?.includes("Seite 3 von 4"));
    expect(await page.evaluate("window.urls[0]")).toBe("/dashboard/competitions?page=3&gender=MIXED&tab=all");
    await page.emulateMedia({forcedColors:"none"});
    await search.fill(" Test ");
    expect(await page.locator("[inert]").count()).toBeGreaterThan(0);
    await page.getByLabel("Anbieter filtern").selectOption("MANUAL");
    await page.waitForFunction(()=>window.document.querySelector("[inert]")===null);
    await page.getByRole("button",{name:"Filter zurücksetzen (3)"}).press("Enter");
    expect(await search.evaluate(el=>document.activeElement===el)).toBe(true);
    await page.getByText("Weitere Filter Mixed").waitFor({state:"detached"});
    await page.waitForTimeout(320);
    expect(await page.evaluate("window.urls.slice(-1)[0]")).toBe("/dashboard/competitions?tab=all");
    await archive.press("Enter");
    expect(await restore.isDisabled()).toBe(true);
    await page.evaluate("window.respond(403,{})");
    await page.getByRole("alert").waitFor();
    await restore.press("Enter");
    await page.evaluate("window.respond(0)");
    await page.getByText(/ist unklar/).waitFor();
    expect(await page.evaluate("window.refreshes")).toBe(0);
    await archive.press("Enter");
    await page.evaluate('window.respond(200,{competition:{id:"other",isArchived:true}})');
    await page.getByText(/ist unklar/).waitFor();
    expect(await page.evaluate("window.refreshes")).toBe(0);
    await archive.press("Enter");
    await page.evaluate('window.respond(200,{competition:{id:"cup/0",isArchived:true}})');
    await page.waitForFunction("window.refreshes===1");
    expect(await page.evaluate("window.calls.map(x=>x[1])")).toEqual(["DELETE","PATCH","DELETE","DELETE"]);
    expect(await page.evaluate("window.calls[0][0]")).toBe("/api/competitions/cup%2F0");
    await page.evaluate('window.show("manager")');
    await page.getByText("CompetitionDeleteButton").waitFor({state:"detached"});
    expect(await page.getByText("CompetitionsSyncButton").count()).toBe(0);
    expect(await archive.count()).toBe(1);
    await page.getByRole("button",{name:"Bearbeiten · Cup 0",exact:true}).press("Enter");
    await page.getByText("CompetitionEditDialog").waitFor();
    await page.evaluate('window.show("reader")');
    await page.getByText("CompetitionEditDialog").waitFor({state:"detached"});
    await archive.waitFor({state:"detached"});
    expect(await page.locator("tbody button").count()).toBe(0);
    expect(await page.getByText("CompetitionsCreateButton").count()).toBe(0);
    await page.evaluate('window.show("manager")');
    await archive.waitFor();
    expect(await page.getByText("CompetitionEditDialog").count()).toBe(0);
    await page.evaluate('window.show("reader",true,true)');
    await page.getByText("Keine Treffer").waitFor();
    await page.evaluate('window.show("reader",true,false)');
    await page.getByText("Keine Wettkämpfe vorhanden").waitFor();
    expect(errors).toEqual([]);
  }finally{await browser.close()}
},60000);
