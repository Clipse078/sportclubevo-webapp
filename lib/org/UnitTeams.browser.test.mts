// @vitest-environment node
import {existsSync,readFileSync} from "node:fs";
import {resolve} from "node:path";
import {compile} from "tailwindcss";
import {build} from "esbuild";
import {chromium} from "playwright";
import {expect,it} from "vitest";

type FixtureWindow=Window & typeof globalThis & {display:(enabled:boolean,roster?:boolean)=>void; writes:number};

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("the season chart opens the exact team without routing, submitting or widening read access",async()=>{
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const css=compiler.build(["components/admin/org/OrgUnitBuilderWorkspace.tsx","lib/org/TeamEditor.tsx","components/ui/SwitchToggle.tsx"]
    .map(p=>readFileSync(p,"utf8")).join(" ").split(/[\s"'<>]+/));
  const result=await build({bundle:true,write:false,jsx:"automatic",platform:"browser",
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {createRoot} from "react-dom/client";
      import Workspace from "./components/admin/org/OrgUnitBuilderWorkspace";
      import {TeamEditor} from "./lib/org/TeamEditor";
      import {activeRootedOrgUnits} from "./lib/org/active-unit-tree";
      const root=createRoot(document.getElementById("root"));
      const units=Array.from({length:70},(_,i)=>({id:"u"+i,name:i?"Bereich "+i:"Verein",
        parentId:i?(i<=20?"u"+Math.floor((i-1)/4):"u"+(1+(i%4))):null,status:"ACTIVE",archivedAt:null,_count:{children:0,memberships:0}}));
      units.push({id:"orphan",name:"Verwaiste Einheit",parentId:"missing",status:"ACTIVE",archivedAt:null,_count:{children:0,memberships:0}});
      const link=(i,p=true)=>({orgUnitId:"u"+i,isPrimary:p,displayOrder:i});
      const teams=[{id:"other",displayName:"Andere",orgUnits:[link(3)]},
        {id:"conflict",displayName:"Konflikt",orgUnits:[link(2),link(3)]},
        {id:"target",displayName:"Rangliste U19",orgUnits:[link(12),link(19,false)]},
        {id:"long",displayName:"Team".repeat(25),orgUnits:[link(17)]},
        {id:"corrupt",displayName:"Verwaistes Team",orgUnits:[{orgUnitId:"orphan",isPrimary:true,displayOrder:0}]}];
      window.writes=0;
      window.display=(editable,roster=false)=>{
        const chart=<Workspace tenantId="fixture" orgUnits={units} builderEnrichment={{}} showArchived={false}
          club={{displayName:"Sportverein"}} canManage={editable} archivedOrgUnits={[]} parentOptions={[]}
          rosterTeams={roster?teams:undefined} rosterSeason={roster?"season-25":undefined}/>;
        root.render(editable?<TeamEditor teams={teams} units={activeRootedOrgUnits(units)} saveAction={async()=>{window.writes++;return null}}>
          {chart}</TeamEditor>:chart);
      };
      window.display(true);
    `},plugins:[{name:"isolated-shell",setup(b){
      b.onResolve({filter:/^(?:@\/|next\/)/},a=>{
        if(a.path==="@/lib/org/TeamEditor")return {path:resolve("lib/org/TeamEditor.tsx")};
        if(a.path==="@/lib/org/active-unit-tree")return {path:resolve("lib/org/active-unit-tree.ts")};
        if(a.path==="@/lib/org/unit-outline")return {path:resolve("lib/org/unit-outline.ts")};
        if(a.path==="@/components/sce/forms/SceCheckbox")return {path:resolve("components/sce/forms/SceCheckbox.tsx")};
        if(a.path==="@/components/ui/SwitchToggle")return {path:resolve("components/ui/SwitchToggle.tsx")};
        return {path:a.path,namespace:"shell"};
      });
      b.onLoad({filter:/.*/,namespace:"shell"},()=>({loader:"tsx",resolveDir:process.cwd(),contents:`
        export const cn=(...args)=>args.filter(Boolean).join(" "),useRouter=()=>({}),ClubCrest=()=>null,
          buildSceOrgUnitPreviewModel=()=>({}),deriveOrgUnitPeopleFromAssignments=()=>({allPeople:[]}),
          SCE_FORM_CONTROL_MICRO_UX_MARKERS={},SCE_FORM_CONTROL_MICRO_UX_FOCUS_RING_CLASS="",
          OrgBuilderHistoryProvider=({children})=>children;
        export default function Slot({unit,onClose}){return unit?<button onClick={onClose}>Zurück</button>:null}
      `}));
    }}]});
  const browser=await chromium.launch({executablePath,headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:320,height:840}});
    await page.route("**/*",r=>r.abort());
    await page.setContent('<!doctype html><html lang="de"><body><form id="org-season-picker"></form><div id="root" style="padding:16px"></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:result.outputFiles[0]!.text});
    page.setDefaultTimeout(4000);
    const find=page.getByRole("searchbox",{name:"Einheit oder Team suchen"});
    await find.waitFor();
    expect(await page.getByRole("tab",{name:"Hierarchie"}).getAttribute("aria-selected")).toBe("true");
    await page.getByText("1 Einheit hat keine gültige aktive Hierarchie.",{exact:false}).waitFor();
    expect(await page.getByRole("button",{name:"Verein einklappen"}).getAttribute("aria-expanded")).toBe("true");
    const branch=page.getByRole("button",{name:/^Bereich 1 (auf|ein)klappen$/});
    expect(await branch.getAttribute("aria-expanded")).toBe("false");
    expect(await page.getByRole("button",{name:"Bereich 5",exact:true}).count()).toBe(0);
    await branch.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button",{name:"Bereich 5",exact:true}).waitFor();
    await page.getByRole("button",{name:"Alle aufklappen"}).click();
    for(const [label,expected] of [["Liste","list"],["Organigramm","canvas"],["Hierarchie","overview"]] as const){
      await page.getByRole("tab",{name:label,exact:true}).click();
      const views=await page.locator("#org-season-picker").evaluate(form=>new FormData(form as HTMLFormElement).getAll("view"));
      expect(views).toEqual([expected]);
    }
    await page.getByText("Alle einklappen").click();
    await find.fill("U19");
    const main=page.getByRole("button",{name:"Rangliste U19 · Hauptzuordnung bearbeiten"});
    const secondary=page.getByRole("button",{name:"Rangliste U19 · Zusatzzuordnung bearbeiten"});
    await main.waitFor();
    await secondary.click();
    const picker=page.locator("#season-links select").first();
    await picker.waitFor();
    await page.waitForFunction(()=>document.activeElement===document.querySelector("#season-links select"));
    expect(await picker.inputValue()).toBe("target");
    await page.getByText("Haupteinheit · Bereich 12",{exact:true}).waitFor();
    await page.getByText("Zusätzlich · Bereich 19",{exact:true}).waitFor();
    await find.fill("");
    expect(await main.count()).toBe(0);
    await page.getByText("Alle aufklappen").click();
    const showTeams=page.getByRole("switch",{name:"Teams anzeigen"});
    await showTeams.focus();
    await page.keyboard.press("Space");
    expect(await showTeams.isChecked()).toBe(true);
    await main.waitFor();
    expect(await page.getByRole("button",{name:/Konflikt · Hauptzuordnung/}).count()).toBe(0);
    expect(await page.getByRole("button",{name:/Verwaistes Team · Hauptzuordnung/}).count()).toBe(0);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:850});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
    await page.evaluate(()=>(window as FixtureWindow).display(false));
    await page.getByRole("searchbox",{name:"Einheit suchen"}).waitFor();
    expect(await page.getByText("Teams anzeigen").count()).toBe(0);
    expect(await page.getByText(/Rangliste/).count()).toBe(0);
    expect(await page.evaluate(()=>(window as FixtureWindow).writes)).toBe(0);
    expect(await page.getByRole("link",{name:/Kader/}).count()).toBe(0);
    await page.evaluate(()=>(window as FixtureWindow).display(false,true));
    const rosterSearch=page.getByRole("searchbox",{name:"Einheit oder Team suchen"});
    await rosterSearch.fill("Rangliste");
    const rosterLinks=page.getByRole("link",{name:"Kader · Rangliste U19"});
    await rosterLinks.first().waitFor();
    expect(await rosterLinks.count()).toBe(2);
    expect(await rosterLinks.first().getAttribute("href")).toBe("/dashboard/org-units?view=kader&season=season-25&team=target");
    expect(await page.getByRole("button",{name:/Rangliste U19.*bearbeiten/}).count()).toBe(0);
    expect(page.url()).toBe("about:blank");
  }finally{await browser.close()}
},45000);
