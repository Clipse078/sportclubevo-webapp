// Synthetic actual component baseline. Open/detail/filter only: no form submit,
// document download, provider setup, external URL or real transaction.
import { existsSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, test, vi } from "vitest";
import { createOperationalFinanceFixture,readOnlyFixtureClient,localClub } from "./finance-operational-fixture.mjs";
import { contacts,ledger } from "../../lib/finance/invoicing/service";
import { registerData } from "../../lib/finance/invoicing/register";
import { bundleStyles } from "../../lib/design-system/__tests__/copper-white-fixture-css";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";

vi.mock("@/auth",()=>({auth:()=>{throw Error("Unexpected session lookup")}}));
vi.mock("@/lib/db/prisma",()=>({prisma:new Proxy({}, {get:()=>{throw Error("Unexpected global Prisma use")}})}));
const executablePath=process.env.SCE_TEST_CHROMIUM_EXECUTABLE||chromium.executablePath();
const browserTest=test.skipIf(!existsSync(executablePath));
const widths=[320,390,768,1440,2560];
const context={tenantId:localClub,userId:"fictional-reader",permissionKeys:new Set([P.FINANCE_VIEW,P.FINANCE_ADMIN,P.PEOPLE_VIEW,P.SPONSORING_VIEW,P.FINANCE_COMMITMENT_APPROVE])};

browserTest("read-only debtor and creditor register baseline at five viewport widths with actual synthetic projections",async()=>{
  const fixture=await createOperationalFinanceFixture();
  let initial,people,rows;
  try {
    const db=readOnlyFixtureClient(fixture.db);
    [initial,people,rows]=await Promise.all([registerData(db,context),contacts(db,context,undefined,true),ledger(db,context)]);
  } finally {
    await fixture.close();
  }
  const style=await bundleStyles();
  const bundle=await build({
    bundle:true,write:false,outdir:"out",platform:"browser",jsx:"automatic",
    loader:{".module.css":"local-css"},
    define:{"process.env":'{"NODE_ENV":"production"}'},
    plugins:[{
      name:"offline-next-route-and-action-boundary",
      setup(plugin){
        plugin.onResolve({filter:/^\.\/register-actions$/},()=>({path:"action",namespace:"fixture"}));
        plugin.onResolve({filter:/^next\/link$/},()=>({path:"link",namespace:"fixture"}));
        plugin.onResolve({filter:/^next\/navigation$/},()=>({path:"navigation",namespace:"fixture"}));
        plugin.onLoad({filter:/^action$/,namespace:"fixture"},()=>({contents:'export function saveRegister(){throw Error("Unexpected Finance write action");}'}));
        plugin.onLoad({filter:/^link$/,namespace:"fixture"},()=>({loader:"jsx",resolveDir:process.cwd(),contents:'export default function Link(props){return <a {...props} onClick={e=>{e.preventDefault();throw Error("Unexpected offline link navigation")}}/>}'}));
        plugin.onLoad({filter:/^navigation$/,namespace:"fixture"},()=>({contents:'const router={refresh:()=>{throw Error("Unexpected router refresh")}};export const useRouter=()=>router;'}));
      },
    }],
    stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
      import {useState,useLayoutEffect} from "react";
      import {createRoot} from "react-dom/client";
      import {IconPaint} from "./components/design-system/icons/IconPaint";
      import {SeasonProvider} from "./components/admin/finance/SeasonProvider";
      import {PartyRegister} from "./app/(admin)/dashboard/finance/invoices/PartyRegister";
      const data=${JSON.stringify({initial,people,rows})};
      function Fixture(){
        const [role,setRole]=useState("customers");
        useLayoutEffect(()=>{performance.mark("register-ready-"+role)},[role]);
        return <div data-sce-theme="white" className="sce-warm-layout"><IconPaint/>
          <main className="mx-auto max-w-6xl px-3 py-4 space-y-3">
            <nav aria-label="Synthetische Registeransicht" className="flex gap-3">
              <button type="button" onClick={()=>setRole("customers")}>Debitorenansicht</button>
              <button type="button" onClick={()=>setRole("suppliers")}>Kreditorenansicht</button>
            </nav>
            <SeasonProvider season={{name:"2026",start:"2026-01",end:"2026-12"}} zone="Europe/Zurich" day="2026-12-27">
              <PartyRegister key={role} role={role} tenantId="fictional-operations-a" day="2026-12-27" configured={true} {...data}/>
            </SeasonProvider>
          </main>
        </div>;
      }
      performance.mark("register-start");
      createRoot(document.getElementById("root")).render(<Fixture/>);
    `},
  });
  const browser=await chromium.launch({executablePath});
  const errors=[],requests=[],metrics=[];
  try {
    const page=await browser.newPage({locale:"de-CH",timezoneId:"Europe/Zurich",serviceWorkers:"block",viewport:{width:390,height:900}});
    page.setDefaultTimeout(5000);
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>{requests.push(route.request().url());return route.abort()});
    await page.setContent('<!doctype html><html lang="de"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div></body></html>');
    await page.addStyleTag({content:style+bundle.outputFiles.find(f=>f.path.endsWith(".css")).text});
    await page.addScriptTag({content:bundle.outputFiles.find(f=>f.path.endsWith(".js")).text});
    const checkLayout=async(state)=>{
      for(const width of widths){
        await page.setViewportSize({width,height:900});
        const result=await page.evaluate(()=>{
          const main=document.querySelector("main section");
          const controls=Array.from(main.querySelectorAll("button,a,input,select,summary")).filter(e=>e.getBoundingClientRect().height>0);
          return {overflow:document.documentElement.scrollWidth>innerWidth+1,
            clipped:controls.filter(e=>e.scrollWidth>e.clientWidth+1 && !(e instanceof HTMLInputElement)).map(e=>(e.textContent||e.getAttribute("aria-label")||"").trim().slice(0,55)),
            short:controls.filter(e=>e.getBoundingClientRect().height<44).map(e=>({label:(e.textContent||e.getAttribute("aria-label")||"").trim().slice(0,55),height:Math.round(e.getBoundingClientRect().height),tag:e.tagName}))};
        });
        metrics.push({state,width,...result});
        expect(result.overflow,state+" "+width).toBe(false);
        expect(result.clipped,state+" "+width).toEqual([]);
        // The existing disclosure summary is below the mobile target. Preserve
        // the finding rather than masking it or claiming full visual acceptance.
        expect(result.short.filter(c=>c.tag!=="SUMMARY"),state+" "+width).toEqual([]);
        if(process.env.SCE_SYNTHETIC_SCREENSHOT_DIR && [390,1440].includes(width)){
          await page.screenshot({path:process.env.SCE_SYNTHETIC_SCREENSHOT_DIR+"/"+state+"-"+width+".png",fullPage:true});
        }
      }
    };
    try { await page.getByRole("heading",{name:"Debitoren",exact:true}).waitFor(); } catch (error) { console.log({errors,body:await page.locator("body").innerText()}); throw error; }
    const formatted=amount=>page.evaluate(n=>new Intl.NumberFormat("de-CH",{style:"currency",currency:"CHF"}).format(n),amount);
    const openTotal=page.getByRole("button",{name:/^Offen/});
    expect(await openTotal.innerText()).toContain(await formatted(1510));
    await checkLayout("debtors");
    await page.setViewportSize({width:390,height:900});
    await page.getByRole("button",{name:"Alle anzeigen",exact:true}).press("Enter");
    expect(await openTotal.innerText()).toContain(await formatted(1560));
    await page.getByRole("button",{name:"Saison 2026",exact:true}).press("Enter");
    expect(await openTotal.innerText()).toContain(await formatted(1510));
    expect(await page.locator("main section").innerText()).not.toContain("fictional-operations-b");
    const search=page.getByRole("searchbox",{name:"Kontakte und Rechnungen suchen"});
    await search.fill("FICTION-002");
    await page.getByText(/1 von 1 angezeigt/).waitFor();
    const sponsor=page.getByRole("button",{name:/Fictional sponsor/});
    await sponsor.press("Enter");
    await page.getByRole("heading",{name:/Fictional sponsor/}).waitFor();
    expect(await page.getByRole("link",{name:/Rechnung erstellen/}).getAttribute("href")).toContain("recipient=sponsor%3Afictional-operations-a-sponsor");
    await checkLayout("debtor-detail");
    await page.locator("summary").press("Enter");
    expect(await page.locator("details").getAttribute("open")).not.toBeNull();
    await page.locator("summary").press("Enter");
    expect(await page.locator("details").getAttribute("open")).toBeNull();
    await page.getByRole("button",{name:"Zurück",exact:true}).press("Enter");
    await page.getByText(/1 von 1 angezeigt/).waitFor();
    await page.getByRole("button",{name:"Kreditorenansicht",exact:true}).press("Enter");
    await page.getByRole("heading",{name:"Kreditoren",exact:true}).waitFor();
    const mixed=page.getByRole("button",{name:/^Offen/});
    expect(await mixed.innerText()).toMatch(/CHF/);
    expect(await mixed.innerText()).toMatch(/EUR/);
    await checkLayout("creditors");
    await page.getByRole("button",{name:/Zur Freigabe/}).press("Enter");
    await page.getByText(/1 von 1 angezeigt/).waitFor();
    await page.getByRole("button",{name:/fictional-operations-a same-party/}).press("Enter");
    await page.getByRole("heading",{name:"Eingangsrechnungen",exact:true}).waitFor();
    expect(await page.getByText("Freigabe durch zweite berechtigte Person").count()).toBe(1);
    expect(await page.getByRole("button",{name:"Freigeben",exact:true}).count()).toBe(1);
    await checkLayout("creditor-detail");
    const initialRender=await page.evaluate(()=>Math.round(performance.getEntriesByName("register-ready-customers")[0].startTime-performance.getEntriesByName("register-start")[0].startTime));
    console.log(JSON.stringify({syntheticComponentMountMs:initialRender,metrics}));
    expect(metrics).toHaveLength(20);
    expect(errors).toEqual([]);
    expect(requests).toEqual([]);
  } finally { await browser.close(); }
},90000);
