// @vitest-environment node
import {compile} from 'tailwindcss';
import {existsSync,readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {it,expect} from 'vitest';
const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));


// Real workspace and contact controls. Keep unrelated subforms, router and
// transport in memory. Any network request outside the fixture fails the test.
browserTest("protects unsaved contacts, validates acknowledgements and prevents blind duplicate submissions",async()=>{
  const component="components/admin/sponsoring/SponsorOrganisationWorkspace.tsx";
  const css=await compile(["theme","preflight","utilities"].map(k=>readFileSync("node_modules/tailwindcss/"+k+".css","utf8")).join("\n"));
  const style=css.build([component,"components/admin/sponsoring/SponsorBillingFields.tsx","components/admin/sponsoring/SponsorCompanyFields.tsx","components/ui/SwitchToggle.tsx","components/ui/Button.tsx"].map(x=>readFileSync(x,"utf8")).join(" ").split(/[\s"'<>\x60]+/));
  const bundle=await build({bundle:true,write:false,platform:"browser",jsx:"automatic",alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{resolveDir:resolve("."),loader:"tsx",contents:`
      import {createRoot} from "react-dom/client";
      import {SponsorOrganisationWorkspace as Workspace} from "@/components/admin/sponsoring/SponsorOrganisationWorkspace";
      const contacts=["Ada","Bea"].map((firstName,i)=>({firstName,lastName:"Test",id:"c"+i,
        email:"contact"+i+"@example.invalid",phone:null,isPrimary:i===0,isActive:true}));
      const organisation={id:"synthetic",name:"Test",status:"ACTIVE",notes:"",categoryId:null,category:null,contacts};
      window.calls=[];window.refreshes=0;
      const timer=window.setTimeout;
      window.setTimeout=(fn,ms,...args)=>ms===15000?(window.expire=fn,-1):timer(fn,ms,...args);
      window.fetch=(path,init)=>new Promise((resolve,reject)=>{
        init.signal?.addEventListener("abort",()=>reject(new Error("timeout")),{once:true});
        window.calls.push({path,method:init.method,body:JSON.parse(init.body)});
        window.reply=(status,json)=>status===0?reject(new Error("offline")):resolve(new Response(JSON.stringify(json),{status}));
      });
      const root=createRoot(document.getElementById("root"));
      window.renderRole=(canManage,revision='rev1',name='Test')=>root.render(<Workspace revision={revision} organisation={{...organisation,name}} canManage={canManage} categories={[]} contracts={[]}/>);
      window.renderRole(true);
    `},
    plugins:[{name:"synthetic",setup(b){
      b.onResolve({filter:/^(next\/navigation|@\/components\/(ui\/page|shared\/PersonAvatar|admin\/sponsoring\/(SponsorContractsSection|SponsorLogoUpload))|\.\/SponsorLabelsField)$/},()=>({path:"stub",namespace:"fixture"}));
      b.onLoad({filter:/.*/,namespace:"fixture"},()=>({loader:"jsx",resolveDir:resolve("."),contents:`
        export const useRouter=()=>({refresh(){window.refreshes++}});
        export function SectionCard({children}){return <section>{children}</section>}
        export const PersonAvatar=()=>null,SponsorLogoUpload=PersonAvatar,SponsorContractsSection=PersonAvatar,
          SponsorLabelPills=PersonAvatar,SponsorLabelsField=PersonAvatar;
      `}));
    }}]});
  const browser=await chromium.launch({executablePath});
  try{
    const page=await browser.newPage({viewport:{width:320,height:900},reducedMotion:"reduce"});
    page.setDefaultTimeout(5000);
    const errors:string[]=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>{errors.push(route.request().url());return route.abort()});
    await page.setContent('<!doctype html><html lang="de"><body><main id="root"></main></body></html>');
    await page.addStyleTag({content:style+"\nbody{padding:12px;color:#18304a}#root{max-width:1180px;margin:auto}"});
    await page.addScriptTag({content:bundle.outputFiles[0]!.text});
    const edit=page.getByRole("button",{name:/Bearbeiten: Kontakt Ada/});
    const other=page.getByRole("button",{name:/Bearbeiten: Kontakt Bea/});
    const editor=page.getByRole("group",{name:"Kontakt bearbeiten"});
    const first=editor.getByLabel("Vorname");
    const save=editor.getByRole("button",{name:"Speichern"});
    const warn=()=>page.evaluate(()=>!window.dispatchEvent(new Event("beforeunload",{cancelable:true})));
    const master=page.locator("#sponsor-masterdata");
    const summary=master.locator("summary").first();
    const sponsor=master.locator('[name="sponsor-name"]');
    const submit=master.getByRole("button",{name:"Speichern",exact:true});
    await summary.press("Enter");
    expect(await submit.isDisabled()).toBe(true);
    await sponsor.fill("Ungespeichert");
    await summary.press("Enter");
    expect(await warn()).toBe(true);
    await summary.getByText("Nicht gespeichert").waitFor();
    await summary.press("Enter");
    expect(await sponsor.inputValue()).toBe("Ungespeichert");
    await submit.press("Enter");
    expect(await sponsor.isDisabled()).toBe(true);
    await page.evaluate('window.reply(200,{id:"other-sponsor"})');
    await master.getByText(/Speicherung nicht bestätigt/).waitFor();
    expect(await page.evaluate("window.refreshes")).toBe(0);
    expect(await sponsor.inputValue()).toBe("Ungespeichert");
    await page.evaluate('window.renderRole(true,"rev2","Anderer Stand")');
    await master.getByText(/Die Stammdaten haben sich geändert/).waitFor();
    expect(await sponsor.inputValue()).toBe("Ungespeichert");
    expect(await submit.isDisabled()).toBe(true);
    await master.getByText("Aktuellen Stand laden").press("Enter");
    await master.getByText("Weiter bearbeiten").press("Enter");
    expect(await sponsor.inputValue()).toBe("Ungespeichert");
    await master.getByText("Aktuellen Stand laden").press("Enter");
    await master.getByText("Entwurf verwerfen").press("Enter");
    expect(await sponsor.inputValue()).toBe("Anderer Stand");
    expect(await warn()).toBe(false);
    await sponsor.fill("Neuer Name");
    await submit.press("Enter");
    await page.evaluate("window.expire()");
    await master.getByText(/Speicherung nicht bestätigt/).waitFor();
    await page.evaluate('window.reply(200,{id:"synthetic"})');
    expect(await page.evaluate("window.refreshes")).toBe(0);
    expect(await sponsor.inputValue()).toBe("Neuer Name");
    await submit.press("Enter");
    await page.evaluate("window.reply(0)");
    await master.getByText(/Speicherung nicht bestätigt/).waitFor();
    expect(await sponsor.inputValue()).toBe("Neuer Name");
    await submit.press("Enter");
    expect(await page.evaluate("window.calls.map(c=>c.body)")).toEqual([
      {expectedRevision:"rev1",name:"Ungespeichert"},
      {expectedRevision:"rev2",name:"Neuer Name"},
      {expectedRevision:"rev2",name:"Neuer Name"},
      {expectedRevision:"rev2",name:"Neuer Name"},
    ]);
    await page.evaluate('window.reply(200,{id:"synthetic"})');
    await page.waitForFunction(()=>!document.querySelector("#sponsor-masterdata")?.hasAttribute("open"));
    expect(await warn()).toBe(false);
    await page.evaluate('window.renderRole(true,"rev3","Neuer Name");window.calls=[];window.refreshes=0;');
    await page.waitForFunction(()=>document.querySelector<HTMLInputElement>('[name="sponsor-name"]')?.value==="Neuer Name");
    await summary.press("Enter");
    const email=master.getByLabel("Rechnungs-E-Mail");
    await email.fill("billing@example.invalid");
    const linked=master.getByRole("switch",{name:/Identisch mit Firmenadresse/});
    await linked.press("Space");
    await master.getByLabel("Strasse und Hausnummer").fill("Testweg 1");
    await master.getByLabel("PLZ",{exact:true}).fill("4123");
    await master.getByLabel("Ort",{exact:true}).fill("Allschwil");
    await master.getByLabel("Land",{exact:true}).fill("CH");
    await summary.press("Enter");
    await page.evaluate('window.renderRole(true,"rev3","Neuer Name")');
    await summary.press("Enter");
    expect(await email.inputValue()).toBe("billing@example.invalid");
    expect(await linked.getAttribute("aria-checked")).toBe("true");
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});
      expect(await master.evaluate(el=>el.scrollWidth-el.clientWidth),"master "+width).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({width:320,height:900});
    await submit.press("Enter");
    expect(await page.evaluate("window.calls[0].body")).toEqual({
      expectedRevision:"rev3",companyStreet:"Testweg 1",companyPostalCode:"4123",companyCity:"Allschwil",
      companyCountry:"CH",invoiceEmail:"billing@example.invalid",invoiceAddressSameAsCompany:true,
    });
    await page.evaluate('window.reply(200,{id:"synthetic"})');
    await page.waitForFunction(()=>!document.querySelector("#sponsor-masterdata")?.hasAttribute("open"));
    await page.evaluate('window.calls=[];window.refreshes=0;');
    await edit.press("Enter");
    await first.waitFor();
    await page.waitForFunction(()=>document.activeElement?.tagName==="INPUT");
    expect(await warn()).toBe(false);
    await first.fill("Carla");
    expect(await warn()).toBe(true);
    expect(await other.isDisabled()).toBe(true);
    expect(await editor.getByRole("button",{name:/verwerfen/}).evaluate(el=>el.getBoundingClientRect().right<=innerWidth)).toBe(true);
    await save.press("Enter");
    expect(await first.isDisabled()).toBe(true);
    expect(await editor.getByRole("button",{name:/verwerfen/}).isDisabled()).toBe(true);
    await page.evaluate("window.reply(0)");
    await page.getByText(/Speichern nicht bestätigt/).waitFor();
    expect(await first.inputValue()).toBe("Carla");
    for(const width of [320,390,768,1180,1600,2560,3440,5120]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth),"width "+width).toBeLessThanOrEqual(width+1);
    }
    await page.setViewportSize({width:320,height:900});
    await save.press("Enter");
    await page.evaluate('window.reply(200,{id:"c1"})');
    await page.getByText(/Speichern nicht bestätigt/).waitFor();
    expect(await first.inputValue()).toBe("Carla");
    await save.press("Enter");
    await page.evaluate('window.reply(200,{id:"c0"})');
    await editor.waitFor({state:"detached"});
    await page.waitForFunction(()=>document.activeElement?.getAttribute("aria-label")?.includes("Ada"));
    expect(await warn()).toBe(false);
    await other.press("Enter");
    await first.fill("Zoe");
    await editor.getByRole("button",{name:/verwerfen/}).press("Enter");
    await editor.waitFor({state:"detached"});
    expect(await warn()).toBe(false);
    await page.getByText("Neuer Kontakt",{exact:true}).press("Enter");
    const add=page.locator("#neuer-kontakt");
    const name=add.getByLabel("Vorname");
    await name.fill("Dana");
    await add.getByLabel("Nachname").fill("Test");
    const create=add.getByRole("button",{name:"Kontakt hinzufügen"});
    await create.press("Enter");
    expect(await name.isDisabled()).toBe(true);
    await page.evaluate("window.reply(200,{})");
    await page.getByText(/Erstellung nicht bestätigt/).waitFor();
    expect(await name.inputValue()).toBe("Dana");
    expect(await create.isDisabled()).toBe(true);
    await add.getByText("Liste geprüft").press("Enter");
    expect(await create.isEnabled()).toBe(true);
    expect(await page.evaluate("window.calls.length")).toBe(4);
    await create.press("Enter");
    await page.evaluate('window.reply(201,{id:"created"})');
    await page.waitForFunction(()=>window.document.querySelector<HTMLInputElement>("#neuer-kontakt input")?.value==="");
    expect(await warn()).toBe(false);
    expect(await page.evaluate("window.calls.map(c=>c.method)")).toEqual(["PATCH","PATCH","PATCH","POST","POST"]);
    await name.fill("Test");
    await add.getByText("Entwurf verwerfen").press("Enter");
    expect(await name.inputValue()).toBe("");
    expect(await warn()).toBe(false);
    await page.evaluate("window.renderRole(false)");
    await edit.waitFor({state:"detached"});
    expect(await add.count()).toBe(0);
    expect(errors).toEqual([]);
  }finally{await browser.close()}
},60000);
