// @vitest-environment node
import { compile } from "tailwindcss";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const exe = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(exe));

browserTest("meeting carry-over, attendance and focus mode retain semantic colors and responsive controls", async () => {
  const dir = resolve("components/admin/meetings/workspace");
  const base = ["theme", "preflight", "utilities"].map(name => readFileSync(resolve("node_modules/tailwindcss", name + ".css"), "utf8")).join("\n");
  const compiler = await compile(base);
  const sources = ["MeetingSitzungsmodusFocusExperience.tsx", "MeetingWorkspaceSections.tsx", "MeetingCarryForwardPanel.tsx", "MeetingTraktandumAgendaNotes.tsx", "MeetingTraktandumOutcomeActions.tsx", "meetingWorkspaceFieldClasses.ts"].map(path => resolve(dir, path)).concat([
    resolve("components/sce/page/SceExpandablePanel.tsx"), resolve("lib/meetings/meeting-sitzungsmodus-primary-action-styles.ts"),
    resolve("components/admin/club-development/sce-club-development-surface-styles.ts"), resolve("components/ui/SwitchToggle.tsx"),
  ]);
  const css = compiler.build(sources.flatMap(path => readFileSync(path, "utf8").split(/[\s"'<>\x60]+/)));
  const shims: Record<string, string> = {
    "next/link": 'export default function Link({children,href,...props}){return <a href={href} {...props}>{children}</a>} export const useLinkStatus=()=>({pending:false})',
    "next/navigation": 'export const useSearchParams=()=>new URLSearchParams(); export const useRouter=()=>({refresh(){},push(){},replace(){}}); export const usePathname=()=>"/fixture";',
    "next/dynamic": 'export default function dynamic(){return ()=>null}',
    // Deferred/inactive workflows are outside this test: no invitation, task creation or approval.
    "@/components/admin/participation/SendEventInvitations": 'export const SendEventInvitations=()=>null',
    "@/components/admin/meetings/approval/MeetingDecisionApprovalPanel": 'export default function Panel(){return null}',
    "./MeetingDecisionTasksPanel": 'export const MeetingDecisionTasksPanel=()=>null',
    "@/components/admin/meetings/workspace/MeetingTraktandumAufgabeCreate": 'export const MeetingTraktandumAufgabeCreate=()=>null',

  };
  const bundle = await build({
    bundle: true, write: false, platform: "browser", jsx: "automatic",
    define: {"process.env.NODE_ENV": '"production"'},
    plugins: [{name:"next-shell-only", setup(b){
      b.onResolve({filter:/.*/}, args => shims[args.path] === undefined ? undefined : ({path:args.path,namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"}, args=>({contents:shims[args.path],loader:"tsx",resolveDir:dir}));
    }}],
    alias: {"@": resolve(".")},
    stdin: { loader:"tsx", resolveDir:dir, contents:`
      import {useState} from "react";
      import {createRoot} from "react-dom/client";
      import {IconPaint} from "@/components/design-system/icons/IconPaint";
      import {MeetingAgendaTimerProvider,useMeetingAgendaTimer} from "./MeetingAgendaTimerProvider";
      import {MeetingCarryForwardPanel} from "./MeetingCarryForwardPanel";
      import {MeetingParticipantsSection} from "./MeetingWorkspaceSections";
      import {MeetingSitzungsmodusFocusExperience} from "./MeetingSitzungsmodusFocusExperience";
      const items=[5,10,15,10].map((durationMin,i)=>({id:"topic-"+i,title:"Traktandum "+(i+1),durationMin,owner:null,ownerPersonId:null,initiativeId:null,notes:"",orderIndex:i+1,status:"OPEN",sourceAgendaItemId:null,initiative:null}));
      const meeting={id:"meeting-fixture",title:"Vereinsleitungssitzung",slug:"meeting-fixture",meetingDate:new Date("2026-12-29T18:00Z"),plannedDurationMin:40,status:"PLANNED"};
      const scope={meetingId:meeting.id,tenantId:"fixture-tenant",userId:"fixture-user"};
      const displayOrder=new Map(items.map((item,i)=>[item.id,i+1]));
      function Fixture(){
        const timer=useMeetingAgendaTimer();
        const [participants,setParticipants]=useState(["PRESENT","ABSENT","EXCUSED","INVITED"].map((status,i)=>({id:"person-"+i,name:"Testperson "+(i+1),role:null,status,imageUrl:null})));
        const [screen,setScreen]=useState("workspace");
        return <><IconPaint/>{screen==="workspace"?
          <main className="space-y-5">
            <button type="button" onClick={()=>{timer.startMode();timer.enterFocusPresentation();setScreen("focus");}}>Sitzungsmodus öffnen</button>
            <MeetingCarryForwardPanel meetingId={meeting.id} canManage onApplied={()=>{}}/>
            <MeetingParticipantsSection meetingId={meeting.id} canManage items={participants} onItemsChange={setParticipants}/>
          </main>:<MeetingSitzungsmodusFocusExperience clubName="Testverein · STAGE" meeting={meeting} meetingSlug={meeting.slug} meetingTitle={meeting.title} fmtCfg={{locale:"de-CH",timezone:"Europe/Zurich"}} participantCount={4} agendaItems={items} decisions={[]} actions={[]} canManage onMarkAgendaDiscussed={()=>{}}/>}</>;
      }
      createRoot(document.getElementById("root")).render(<MeetingAgendaTimerProvider scope={scope} canManage agendaItems={items} displayOrder={displayOrder}><Fixture/></MeetingAgendaTimerProvider>);
    `},
  });
  const browser = await chromium.launch({executablePath:exe});
  try {
    const page = await browser.newPage({locale:"de-CH",reducedMotion:"reduce"});
    const errors:string[]=[];
    page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)}); page.setDefaultTimeout(5000);
    await page.route("**/*", async route=>{
      const url=new URL(route.request().url());
      if(url.pathname==="/fixture") return route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><body><div id="root"></div></body></html>'});
      if(url.pathname.endsWith("/carry-forward")) return route.fulfill({json:{items:[]}});
      if(url.pathname.includes("/participants/") && route.request().method()==="PATCH"){
        const data=route.request().postDataJSON(); return route.fulfill({json:{participant:{id:"person-3",name:"Testperson 4",status:data.status,role:null,imageUrl:null}}});
      }
      errors.push(url.pathname); return route.abort();
    });
    await page.goto("http://fixture.local/fixture");
    const globals=readFileSync(resolve("app/globals.css"),"utf8").replace(/^@import.*;/gm,"").replace(/^@source.*;/gm,"");
    await page.addStyleTag({content:css+"\n"+globals+"\n"+readFileSync(resolve("app/status-colors.css"),"utf8")+"\n"+readFileSync(resolve("app/icon-paint.css"),"utf8")+"\n:root{--foreground:#18304a;--surface:#fff;--surface-2:#f1f5f9;--sce-primary:#9d4d1b;--sce-color-accent-primary:#9d4d1b;--sce-color-accent-hover:#82330e;--border:#dce1e6;--text-2:#52647a;--muted:#52647a;--background:#fff}body{background:#fff!important;background-image:none!important;padding:12px;color:var(--foreground)}#root>main{max-width:1180px;margin:auto}"});
    await page.addScriptTag({content:"globalThis.process={env:{NODE_ENV:\"production\"}};\n"+bundle.outputFiles[0]!.text});
    await page.getByRole("button",{name:"Offene Themen übernehmen"}).click();
    const carry=page.getByRole("button",{name:"Übernehmen",exact:true});
    await carry.waitFor();
    expect(await carry.isDisabled()).toBe(true);
    expect(await carry.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe("rgb(241, 245, 249)");
    const selects=page.getByRole("combobox");
    expect(await selects.count()).toBe(4);
    expect(await selects.evaluateAll(els=>els.map(el=>el.getAttribute("data-sce-status-tone")))).toEqual(["success","danger","waiting","open"]);
    expect(new Set(await selects.evaluateAll(els=>els.map(el=>getComputedStyle(el).backgroundColor))).size).toBe(4);
    for(const width of [320,390,768,1440,3440]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),String(width)).toBeLessThanOrEqual(width+1);
      expect((await selects.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole("button",{name:"Sitzungsmodus öffnen"}).click();
    const start=page.getByTestId("meeting-sitzungsmodus-primary-start");
    await start.waitFor();
    expect(await start.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe("rgb(157, 77, 27)");
    expect(await page.getByTestId("meeting-sitzungsmodus-countdown").textContent()).toBe("05:00");
    expect(await page.getByTestId("meeting-sitzungsmodus-context-line").textContent()).toContain("0/4 besprochen");
    for(const width of [320,390,768,1440,3440]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),String(width)).toBeLessThanOrEqual(width+1);
      expect((await start.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize({width:390,height:844});
    await page.getByTestId("meeting-sitzungsmodus-agenda-disclosure").click();
    await page.getByRole("button",{name:/Traktandum 2/}).click();
    expect(await page.getByTestId("meeting-sitzungsmodus-countdown").textContent()).toBe("10:00");
    await start.click();
    const pause=page.getByTestId("meeting-sitzungsmodus-pause"); await pause.waitFor();
    await pause.click(); await page.getByTestId("meeting-sitzungsmodus-resume").waitFor();
    expect(errors).toEqual([]);
  } finally { await browser.close(); }
}, 45000);
