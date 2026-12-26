// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

type FixtureWindow=Window & typeof globalThis & {unit:(id:string)=>void; changes:[string,string,string,string][]};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("unit staff resets on a context change and needs confirmation before ending or restoring one function",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(readFileSync("lib/org/InlineStaff.tsx","utf8").split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    alias:{"@/lib/people":resolve("lib/people")},
    plugins:[{name:"local",setup(b){
      b.onResolve({filter:/^(next\/navigation|\.\/staff-actions)$/},a=>({path:a.path,namespace:"mock"}));
      b.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:`
        export const useRouter=()=>({refresh(){}});
        let ended=false;
        window.changes=[];
        export const unitStaff=async(ctx,inactive)=>ctx.unitId==="first"&&inactive===ended?
          [{id:"role1",version:"v1",name:"Fiktive Person",key:"TRAINER"}]:[];
        export const setStaffStatus=async(ctx,id,v,action)=>{
          window.changes.push([ctx.unitId,id,v,action]);ended=action==="end";return "";
        };
        export const searchStaff=async()=>[1,2].map(i=>({id:"person"+i,name:"Demo · Person "+i}));
        export const saveStaff=async()=>"";
      `}));
    }}],
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import InlineStaff from "./lib/org/InlineStaff";
      const root=createRoot(document.getElementById("root"));
      window.unit=id=>root.render(<InlineStaff tenantId="tenant" actor="manager" unitId={id}/>);
      window.unit("first");
    `}});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:320,height:780}});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root" style="padding:16px"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4000);
    const click=(label:string)=>page.getByText(label,{exact:true}).click();
    await click("Ändern");
    await page.locator('input[name="assignment"]').waitFor({state:"attached"});
    await page.evaluate(()=>(window as FixtureWindow).unit("second"));
    await page.getByText("Zugewiesen · 0").waitFor();
    expect(await page.getByText("Fiktive Person").count()).toBe(0);
    expect(await page.locator('input[name="assignment"]').count()).toBe(0);
    await page.evaluate(()=>(window as FixtureWindow).unit("first"));
    await page.getByRole("searchbox").fill("Demo");
    await click("Demo · Person 2");
    expect(await page.locator('input[name="person"]').inputValue()).toBe("person2");
    await page.getByText("Demo · Person 2",{exact:true}).waitFor();
    await click("Abbrechen");
    await click("Beenden");
    expect(await page.evaluate(()=>(window as FixtureWindow).changes)).toEqual([]);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    await click("Funktion beenden");
    await page.getByText("Zugewiesen · 0").waitFor();
    await click("Beendete Funktionen");
    await click("Wiederherstellen");
    await click("Funktion wiederherstellen");
    await page.getByText("Beendet · 0").waitFor();
    await click("Aktive Funktionen");
    await page.getByText("Zugewiesen · 1").waitFor();
    expect(await page.evaluate(()=>(window as FixtureWindow).changes)).toEqual([
      ["first","role1","v1","end"],["first","role1","v1","restore"]
    ]);
  }finally{await browser.close()}
},45000);
