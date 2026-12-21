import {existsSync, mkdirSync, readFileSync} from "node:fs";
import {chromium} from "playwright";
import {renderToStaticMarkup} from "react-dom/server";
import {expect, it, vi} from "vitest";
import TaskList from "@/components/admin/aufgaben/VerwaltungUnifiedActionList";
import DevelopmentDesk from "@/components/admin/club-development/DevelopmentDesk";
import Users from "@/components/admin/users/UsersSearchableList";
import Account from "@/app/(admin)/dashboard/account/AccountPageClient";
import {TrainingMoveQueue} from "@/components/admin/training/TrainingMoves";
import {bundleStyles} from "./copper-white-fixture-css";

vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()}),usePathname:()=>"/dashboard/account",useSearchParams:()=>new URLSearchParams()}));
vi.mock("@/components/admin/club-development/DevelopmentDesk.module.css",()=>({
  default:{desk:"desk",links:"links",tools:"tools",panel:"panel",head:"head",detail:"detail",content:"content"}
}));
vi.mock("@/components/admin/training/TrainingMoves.module.css",()=>({
  default:{box:"box",toolbar:"toolbar"}
}));

const executablePath=[chromium.executablePath(),"/usr/bin/google-chrome","/usr/bin/chromium"].find(existsSync);
it.skipIf(!executablePath)("keeps long tasks readable and account, planning and development controls reachable", async()=>{
  const css=await bundleStyles();
  const tasks=<TaskList rows={[
    {kind:"AUFGABE",id:"one",href:"#one",title:"Trainingszeiten mit allen Juniorenteams und der Platzverwaltung für die Rückrunde abstimmen",statusLabel:"Offen",metaPrimary:"Alex Muster",metaSecondary:"22.12.2026",sortKey:1},
    {kind:"ANFORDERUNG",id:"two",href:"#two",title:"Hallenbelegung bestätigen",statusLabel:"Ausstehend",metaPrimary:"Trainerteam",metaSecondary:null,sortKey:2},
  ]} />;
  const views=[
    {name:"development",style:"club-development/DevelopmentDesk",body:<DevelopmentDesk initial="aufgaben" sections={[
      {id:"ziele",detail:"",content:null},{id:"strategie",detail:"",content:null},
      {id:"vorhaben",detail:"",content:null},{id:"aufgaben",detail:"2 Einträge",content:tasks},
      {id:"umsetzungsphasen",detail:"",content:null}
    ]}/>},
    {name:"account",body:<Account user={{id:"sample",firstName:"Alex",lastName:"Muster",email:"alex@example.invalid"}} linkedPerson={null} tenantName="Beispielverein" notificationPreferences={[]} communicationPreferences={[]}/>},
    {name:"admin",body:<Users currentUserId="sample" initialUsers={[
      {id:"sample",name:"Alex Muster",email:"alex@example.invalid",roles:["Administration"],isActive:true},
      {id:"other",name:"Kim Beispiel",email:"kim@example.invalid",roles:[],isActive:false}
    ]}/>},
    {name:"requests",style:"training/TrainingMoves",body:<TrainingMoveQueue expanded/>},
  ];
  const browser=await chromium.launch({executablePath});
  try{
    const page=await browser.newPage({serviceWorkers:"block"});
    await page.route("**/*",route=>route.abort());
    for(const view of views){
      const markup=renderToStaticMarkup(<main lang="de" data-sce-theme="white" className="sce-warm-layout" style={{maxWidth:1180,margin:"auto",padding:16}}>{view.body}</main>);
      await page.setContent("<!doctype html>"+markup);
      await page.addStyleTag({content:css});
      if(view.style)await page.addStyleTag({content:readFileSync("components/admin/"+view.style+".module.css","utf8")});
      for(const width of [320,390,768,1024,1440,2560]){
        await page.setViewportSize({width,height:900});
        expect.soft(await page.evaluate(()=>document.documentElement.scrollWidth),view.name+" "+width).toBeLessThanOrEqual(width);
        if(view.name==="development"){
          const link=page.locator('a[href="#one"]');
          expect(await link.isVisible()).toBe(true);
          expect(await link.evaluate(el=>getComputedStyle(el).textOverflow)).not.toBe("ellipsis");
          await link.focus();
          expect(await link.evaluate(el=>el===document.activeElement)).toBe(true);
        }
        if(view.name==="account"){
          const controls=page.locator("nav button[aria-controls]");
          expect(await controls.count()).toBe(3);
          expect(await controls.evaluateAll(nodes=>nodes.every(el=>el.clientHeight>=44 &&
            document.getElementById(el.getAttribute("aria-controls")!)?.hidden===(el.getAttribute("aria-pressed")!=="true")))).toBe(true);
        }
        if(view.name==="requests")expect(await page.getByRole("button",{name:"Aktualisieren"}).isVisible()).toBe(true);
        if(view.name==="admin")expect(await page.getByLabel("Benutzer suchen").isVisible()).toBe(true);
        if(view.name!=="requests" && [390,1440].includes(width) && process.env.GITHUB_HEAD_REF==="design/copper-white-overnight"){
          mkdirSync("test-results/copper-white",{recursive:true});
          await page.screenshot({path:"test-results/copper-white/modules-"+view.name+"-"+width+".png",fullPage:true});
        }
      }
    }
  }finally{await browser.close()}
},60000);
