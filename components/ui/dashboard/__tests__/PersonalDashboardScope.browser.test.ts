// @vitest-environment node
type BrowserFixture = Window & { show(mode:string):void };
import { compile } from "tailwindcss";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE||chromium.executablePath();
const browserTest=it.skipIf(process.env.GITHUB_WORKFLOW!=="SCE Design System governance"&&!existsSync(executablePath));

browserTest("personal dashboard keeps the calendar usable with and without tasks, dense and empty days",async()=>{
  const folder=resolve("components/ui/dashboard");
  const compiler=await compile(["theme","preflight","utilities"].map(part=>
    readFileSync(resolve("node_modules/tailwindcss",part+".css"),"utf8")).join("\n"));
  const bundle=await build({bundle:true,metafile:true,write:false,platform:"browser",jsx:"automatic",
    alias:{"@":resolve(".")},define:{"process.env.NODE_ENV":'"production"'},
    plugins:[{name:"fixture",setup(b){
      b.onResolve({filter:/^(next-intl|@\/components\/sce\/navigation\/IntentLink|\.\/(DashboardEmptyState|PersonalProgrammeAgendaRow|PersonalProgrammeCanonicalAgendaRow))$/},
        a=>({path:a.path,namespace:"fixture"}));
      b.onResolve({filter:/.*/},a=>a.importer.endsWith("/programme-feed-groups.ts")?
        {path:"group-input",namespace:"fixture"}:undefined);
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"jsx",resolveDir:folder,contents:`
        import React from "react";
        export const de={},fr={},enUS={},it={};
        export const format=()=>{},matchDayKeyInTimezone=()=>{},getDayWindow=()=>{},formatIsoDay=()=>{},
          startOfLocalDay=()=>{},sortPersonalProgrammeItems=()=>{},personalProgrammeDayKey=()=>{};
        export default function Link(props){return <a {...props}/>}
        export const useTranslations=()=>key=>({
          groupToday:"Heute",groupTomorrow:"Morgen",openCalendar:"Kalender öffnen",
          viewAll:"Alle anzeigen",todayNextTitle:"Mein Programm",title:"Übersicht",
          emptyDescription:"Keine Termine",unsupported:"Nicht verfügbar"
        })[key]||key;
        export const DashboardEmptyState=({description})=><p>{description}</p>;
        export const PersonalProgrammeAgendaRow=({item,timeLabel,highlighted})=>
          <p data-first={highlighted}>{timeLabel} · {item.id}</p>;
        export const PersonalProgrammeCanonicalAgendaRow=PersonalProgrammeAgendaRow;
      `}));
    }}],
    stdin:{loader:"tsx",resolveDir:folder,contents:`
      import {createRoot} from "react-dom/client";
      import {PersonalDashboardWorkspace} from "./PersonalDashboardWorkspace";
      import {PersonalProgrammeFeed} from "./PersonalProgrammeFeed";
      const root=createRoot(document.getElementById("root"));
      const groups=[{dayKey:"2026-12-24",labelKind:"today",items:[{id:"Training"}]},
        {dayKey:"2026-12-25",labelKind:"tomorrow",items:Array.from({length:1000},(_,i)=>({id:i+"Lang".repeat(70)}))}];
      window.show=mode=>root.render(mode==="day"?
        <PersonalProgrammeFeed supported groups={groups.slice(0,1)} timeLabelById={{}} viewAllHref="/dashboard/mein-programm" hideDayHeading/>:
        <PersonalDashboardWorkspace monthParam="2026-12" groups={mode==="empty"?[]:groups}
          tasksSlot={mode==="paired"?<p>{"Aufgabe".repeat(90)}</p>:null}
          programmeSupported={mode!=="denied"} timeLabelById={{Training:"11:30"}}/>);
      window.show("single");
    `},
  });
  const source=Object.keys(bundle.metafile.inputs).filter(path=>/^(lib|components)\//.test(path))
    .map(path=>readFileSync(path,"utf8")).join(" ");
  const css=compiler.build(source.split(/[\s"'<>\x60]+/));
  const browser=await chromium.launch({executablePath});
  try{
    const page=await browser.newPage({locale:"de-CH",reducedMotion:"reduce"});
    const errors:string[]=[];
    page.on("pageerror",err=>errors.push(err.message));
    await page.route("**/*",route=>{errors.push("unexpected fetch");return route.abort()});
    page.setDefaultTimeout(4000);
    await page.setContent('<!doctype html><html lang="de"><main id="root"></main></html>');
    await page.addStyleTag({content:css+"\n:root{--border:#E2E5E9;--foreground:#18304A;--text-2:#52647A;--muted:#52647A;--surface:#fff;--surface-2:#F8FAFC;--sce-primary:#A3501A}body{padding:12px;color:var(--foreground)}"});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    const show=async(mode:string)=>page.evaluate(async m=>{
      (window as typeof window & BrowserFixture).show(m);await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    },mode);
    const programme=page.getByTestId("personal-dashboard-programme-section");
    const tasks=page.getByTestId("personal-dashboard-tasks-section");
    const link=page.getByTestId("personal-programme-open-calendar");
    await link.waitFor();
    expect(await link.getAttribute("href")).toBe("/dashboard/mein-programm?ansicht=kalender&monat=2026-12");
    await page.keyboard.press("Tab");
    expect(await link.evaluate(el=>el===document.activeElement)).toBe(true);
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});
      for(const mode of ["paired","single"]){
        await show(mode);
        expect(await tasks.count()).toBe(mode==="paired"?1:0);
        expect(await page.getByRole("list",{name:"Heute"}).getByRole("listitem").count()).toBe(1);
        expect(await page.getByRole("list",{name:"Morgen"}).getByRole("listitem").count()).toBe(4);
        expect(await page.locator('[data-first="true"]').count()).toBe(1);
        expect(await page.getByText(/11:30 · Training/).count()).toBe(1);
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        const box=(await programme.boundingBox())!;
        if(mode==="paired"&&width>=1600)expect((await tasks.boundingBox())!.x).toBeGreaterThan(box.x+box.width);
        else expect(box.width).toBeGreaterThanOrEqual(width-26);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      }
    }
    await show("empty");
    await page.getByText("Keine Termine").waitFor();
    expect(await page.getByRole("list").count()).toBe(0);
    await show("denied");
    expect(await link.count()).toBe(0);
    expect(await page.getByRole("listitem").count()).toBe(0);
    await page.setViewportSize({width:768,height:900});
    await page.evaluate(()=>document.body.style.zoom="2");
    await show("paired");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
    await page.evaluate(()=>document.body.style.zoom="1");
    await page.setViewportSize({width:320,height:900});
    await show("day");
    expect(await page.getByRole("list",{name:"Heute"}).count()).toBe(1);
    expect((await page.getByTestId("personal-programme-view-all").boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(errors).toEqual([]);
  }finally{await browser.close()}
},35000);
