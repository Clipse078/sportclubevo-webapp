// @vitest-environment node
import {compile} from "tailwindcss";
import {existsSync,readFileSync,mkdirSync} from "node:fs";
import {resolve} from "node:path";
import {build} from "esbuild";
import {chromium} from "playwright";
import {it,expect} from "vitest";

type FixtureWindow = Window & {
  fetches:string[];writes:string[];held:(()=>void)[];mode:string;
  delay:boolean;fail:boolean;show:(mode:string)=>void;
};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("publishing keeps the latest filter, keyboard scope and published reader boundary",async()=>{
  const folder=resolve("components/admin/publishing");
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(["components/admin/publishing/PublishingCenter.tsx","lib/publishing/editorial-types.ts"]
    .map(path=>readFileSync(path,"utf8")).join(" ").split(/[\s"'<>`]+/));
  const bundle=await build({bundle:true,write:false,platform:"browser",jsx:"automatic",alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"shell",setup(b){
      b.onResolve({filter:/^(next\/link|@\/components\/(icons\/.*|ui\/page))$/},a=>({path:a.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"jsx",resolveDir:folder,contents:`
        import React from "react";
        export const SectionCard=({children})=><section>{children}</section>;
        export const EmptyState=({heading})=><h3>{heading}</h3>;
        export const ProductDomainSceIcon=()=>null, AttentionSceIcon=()=>null;
        export default function Link(props){return <a {...props}/>}
      `}));
    }}],
    stdin:{loader:"tsx",resolveDir:folder,contents:`
      import {createRoot} from "react-dom/client";
      import PublishingCenter from "./PublishingCenter";
      const root=createRoot(document.getElementById("root"));
      window.fetches=[];window.writes=[];window.held=[];window.mode="reader";
      window.fetch=async(url,init)=>{
        if(init?.method==="POST"){window.writes.push(url);throw Error("synthetic offline")}
        const params=new URL(url,"https://fixture.invalid").searchParams;
        window.fetches.push(params.toString());
        if(window.fail)return Response.json({error:"Testfehler"},{status:503});
        const type=params.get("type"),status=params.get("status"),after=params.get("after");
        const index=after?Number(after):0,limit=Number(params.get("limit"));
        const total=status==="ARCHIVED"?0:233;
        const items=Array.from({length:Math.min(limit,total-index)},(_,i)=>{
          const kind=type==="ALL"?(i%2?"news":"page"):type;
          return {id:String(index+i),title:kind+"-"+(index+i)+" "+(i?"Test":"Lang".repeat(35)),
            type:kind,slug:"slug-"+i,status:status==="ALL"?"DRAFT":status,authorDisplay:null,
            updatedAt:"2026-12-01T08:30:00Z",publishedAt:null,scheduledAt:null,editHref:"/edit/"+i};
        });
        const counts={DRAFT:12,ARCHIVED:0,SCHEDULED:1,PUBLISHED:220,IN_REVIEW:0,total:233};
        const result=Response.json({items,counts:{all:counts,news:counts,pages:counts},
          context:{canManageNews:window.mode!=="reader",canManagePages:window.mode==="admin",approvedDataOnly:true},
          meta:{limit,offset:0,total,nextCursor:index+items.length<total?String(index+items.length):null}});
        if(window.delay&&type==="news")return new Promise(done=>window.held.push(()=>done(result)));
        return result;
      };
      window.show=mode=>{window.mode=mode;root.render(<PublishingCenter key={mode} readOnly={mode==="reader"} />)};
      window.show("reader");
    `},
  });
  const browser=await chromium.launch({executablePath});
  try{
    const page=await browser.newPage({locale:"de-CH",reducedMotion:"reduce",viewport:{width:390,height:800}});
    const failures:string[]=[];
    page.setDefaultTimeout(4000);
    page.on("pageerror",e=>failures.push(e.message));
    await page.route("**/*",route=>{failures.push("unexpected network");return route.abort()});
    await page.setContent('<!doctype html><html lang="de"><body data-sce-theme="white"><main id="root"></main></body></html>');
    await page.addStyleTag({content:css+"\n:root{--foreground:#18304A;--text-2:#52647A;--sce-primary:#A3501A;--muted:#52647A;--border:#E2E5E9;--surface:#fff;--surface-2:#F8FAFC} body{padding:12px;color:var(--foreground)}"});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    const table=page.getByRole("table");
    await table.waitFor();
    const button=(name:string)=>page.getByRole("button",{name,exact:true});
    expect(await page.evaluate(()=>(window as FixtureWindow).fetches[0])).toContain("status=PUBLISHED");
    expect(await table.getByRole("link").count()).toBe(0);
    expect(await table.locator("tbody tr").count()).toBe(25);
    await page.evaluate(()=>{(window as FixtureWindow).delay=true});
    await button("News").press("Enter");
    await page.waitForFunction(()=>(window as FixtureWindow).held.length===1);
    await button("Seiten").press("Enter");
    await table.getByText(/^page-1 /).waitFor();
    await page.evaluate(async()=>{(window as FixtureWindow).held.pop()!();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
    expect(await table.getByText(/^news-/).count()).toBe(0);
    await button("Weiter").press("Enter");
    await table.getByText(/^page-25 /).waitFor();
    expect(await page.evaluate(()=>document.activeElement?.getAttribute("data-publishing-page"))).toBe("2");
    await button("Zurück").press("Space");
    await table.getByText(/^page-0 /).waitFor();
    await button("Filter zurücksetzen").press("Enter");
    await table.getByText(/^news-1 /).waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).fetches.every((u:string)=>u.includes("status=PUBLISHED")))).toBe(true);
    await page.evaluate(()=>{(window as FixtureWindow).fail=true});
    await button("Aktualisieren").click();
    await page.getByRole("alert").waitFor();
    expect(await table.count()).toBe(0);
    await page.evaluate(()=>{(window as FixtureWindow).fail=false;(window as FixtureWindow).delay=false});
    await button("Aktualisieren").click();
    await table.waitFor();
    await page.evaluate(()=>(window as FixtureWindow).show("news"));
    await page.getByRole("link",{name:/Bearbeiten · news-1 /}).waitFor();
    expect(await page.getByRole("link",{name:/Bearbeiten · page-/}).count()).toBe(0);
    expect(await table.locator('a[href="/edit/0"]').count()).toBe(0);
    await page.evaluate(()=>(window as FixtureWindow).show("admin"));
    await page.getByRole("link",{name:/Bearbeiten · page-0 /}).waitFor();
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),"width "+width).toBeLessThanOrEqual(width+1);
      expect((await button("Weiter").boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if(width===320||width===1180){
        mkdirSync("test-results/sce-list-selection",{recursive:true});
        await page.screenshot({path:"test-results/sce-list-selection/publishing-"+width+".png"});
      }
    }
    await page.setViewportSize({width:320,height:900});
    expect((await page.getByText(/^page-0 /).first().boundingBox())!.y).toBeLessThan(590);
    const contrast=await page.getByRole("status").evaluate(el=>{
      const rgb=getComputedStyle(el).color.match(/\d+/g)!.slice(0,3).map(Number)
        .map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
      return 1.05/(.05+.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await page.setViewportSize({width:768,height:900});
    await page.evaluate(()=>document.body.style.zoom="2");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await page.evaluate(()=>document.body.style.zoom="1");
    await page.emulateMedia({forcedColors:"active"});
    await table.getByRole("button").last().focus();
    await page.keyboard.press("Tab");
    expect(await button("Weiter").evaluate(el=>el===document.activeElement)).toBe(true);
    expect(await button("Weiter").evaluate(el=>getComputedStyle(el).outlineStyle)).not.toBe("none");
    await page.emulateMedia({forcedColors:"none"});
    await page.getByRole("button",{name:/Zur Prüfung einreichen · page-0 /}).click();
    await page.getByRole("alert").waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).writes)).toEqual(["/api/website-pages/0/publish?action=submit"]);
    await page.setViewportSize({width:390,height:900});
    await page.getByLabel("Veröffentlichungsstatus").selectOption("ARCHIVED");
    await page.getByText("Keine Inhalte in dieser Ansicht").waitFor();
    expect(failures).toEqual([]);
  }finally{await browser.close()}
},35000);
