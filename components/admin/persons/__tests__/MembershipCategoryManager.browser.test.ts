// @vitest-environment node
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const exe = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const run = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(exe));
run("tenant membership category management: create, edit custom colour, archive, restore, read-only", async () => {
  const dir = resolve("components/admin/persons");
  const bundle = await build({ bundle:true, write:false, metafile:true, platform:"browser", jsx:"automatic", alias:{"@":resolve(".")},
    define:{"process.env.NODE_ENV":'"production"'},
    stdin:{resolveDir:dir,loader:"tsx",contents:`
      import {createRoot} from "react-dom/client";
      import {IconPaint} from "@/components/design-system/icons/IconPaint";
      import MembershipCategoryManager from "./MembershipCategoryManager";
      const initialCategories=[
        {id:"c1",name:"Kinderfussball",colorHex:"#165C36",legacyType:"ACTIVE_MEMBER",archivedAt:null,updatedAt:"2026-12-27T16:00:00.000Z"},
        {id:"c2",name:"Passivmitglied",colorHex:"#486695",legacyType:"PASSIVE_MEMBER",archivedAt:null,updatedAt:"2026-12-27T16:00:00.000Z"},
        {id:"c3",name:"Ehrenmitglied",colorHex:"#E3C778",legacyType:"HONORARY_MEMBER",archivedAt:null,updatedAt:"2026-12-27T16:00:00.000Z"},
      ];
      createRoot(document.getElementById("root")).render(<><IconPaint/><main style={{maxWidth:1120,margin:"auto"}}><MembershipCategoryManager initialCategories={location.search.includes("empty")?[]:initialCategories} canManage={!location.search.includes("readonly")}/></main></>);
    `}});
  const base = ["theme","preflight","utilities"].map(x=>readFileSync(resolve("node_modules/tailwindcss",x+".css"),"utf8")).join("\n");
  const compiler = await compile(base);
  const code = Object.keys(bundle.metafile.inputs).filter(x=>/^(components|lib)\//.test(x)).map(x=>readFileSync(resolve(x),"utf8")).join(" ");
  const utilities = compiler.build(code.split(/[\s"'<>\x60]+/));
  const global = readFileSync("app/globals.css","utf8").replace(/^@import.*;/gm,"").replace(/^@source.*;/gm,"");
  const browser = await chromium.launch({executablePath:exe});
  try {
    const page = await browser.newPage({locale:"de-CH", reducedMotion:"reduce"});
    const errors: string[] = [];
    const mutations: Record<string,unknown>[] = [];
    let current={id:"c4",name:"Basketball U10",colorHex:"#123456",legacyType:"ACTIVE_MEMBER",archivedAt:null as string|null,updatedAt:"2026-12-27T16:00:00.000Z"};
    await page.route("**/*", async route=>{
      const path=new URL(route.request().url()).pathname;
      if(path==="/fixture") return route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="de"><body data-sce-theme="white"><div id="root"></div></body></html>'});
      if(path==="/api/membership-categories"){
        const data=route.request().postDataJSON();mutations.push(data);
        if(data.action==="initialize") return route.fulfill({status:201,json:{categories:data.categories.map((row:Record<string,unknown>,i:number)=>({...row,id:"starter-"+i,archivedAt:null,updatedAt:"2026-12-28T00:00:00.000Z"}))}});
        current={...current,...(data.name?{name:data.name,colorHex:data.colorHex}:{}),...(data.action==="archive"?{archivedAt:"2026-12-27T16:01:00.000Z"}:data.action==="restore"?{archivedAt:null}:{}),updatedAt:"2026-12-27T16:01:00.000Z"};
        return route.fulfill({json:{category:current}});
      }
      errors.push(path);return route.abort();
    });
    page.on("pageerror",e=>errors.push(e.message));
    async function load(path:string){
      await page.goto("http://fixture.local/fixture"+path);
      await page.addStyleTag({content:utilities+"\n"+global+"\n"+["app/icon-paint.css","app/status-colors.css","app/warm-layout.css"].map(x=>readFileSync(x,"utf8")).join("\n")+"\nbody{background:#fff!important;background-image:none!important;padding:12px;color:var(--foreground)}"});
      await page.addScriptTag({content:bundle.outputFiles[0]!.text});
      await page.getByText(path.includes("empty")?"0 aktive Mitgliedschaftstypen":"3 aktive Mitgliedschaftstypen", {exact:true}).waitFor();
    }
    await load("");
    await page.getByRole("button",{name:"Typ hinzufügen"}).click();
    await page.getByLabel("Bezeichnung").fill("Basketball U10");
    await page.getByLabel("Grundtyp").selectOption("ACTIVE_MEMBER");
    await page.getByLabel("Hex-Farbwert").fill("#123456");
    for(const width of [320,390,768,1440,3440]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect((await page.getByRole("button",{name:"Speichern",exact:true}).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if(width===390||width===1440){mkdirSync("test-results/sce-membership-catalogue",{recursive:true});await page.screenshot({path:`test-results/sce-membership-catalogue/create-${width}.png`});}
    }
    await page.getByRole("button",{name:"Speichern",exact:true}).click();
    await page.getByText("4 aktive Mitgliedschaftstypen").waitFor();
    expect(mutations[0]).toMatchObject({name:"Basketball U10",colorHex:"#123456",legacyType:"ACTIVE_MEMBER"});
    await page.getByRole("button",{name:"Basketball U10 bearbeiten"}).click();
    expect(await page.getByLabel("Grundtyp").isDisabled()).toBe(true);
    await page.getByLabel("Hex-Farbwert").fill("#e3c778");
    await page.getByRole("button",{name:"Speichern",exact:true}).click();
    await page.getByText("Gespeichert.").waitFor();
    expect(mutations[1]).toMatchObject({action:"edit",colorHex:"#e3c778",id:"c4"});
    await page.getByRole("button",{name:"Basketball U10 archivieren"}).click();
    expect(mutations.length).toBe(2);
    await page.getByRole("button",{name:"Jetzt archivieren"}).click();
    await page.getByText("3 aktive Mitgliedschaftstypen").waitFor();
    expect(await page.getByText("Basketball U10",{exact:true}).count()).toBe(0);
    await page.getByRole("switch",{name:"Archivierte anzeigen"}).click();
    await page.getByRole("button",{name:"Basketball U10 wiederherstellen"}).click();
    expect(mutations.length).toBe(3);
    await page.getByRole("button",{name:"Jetzt wiederherstellen"}).click();
    await page.getByText("4 aktive Mitgliedschaftstypen").waitFor();
    await load("?readonly");
    expect(await page.getByRole("button",{name:"Typ hinzufügen"}).count()).toBe(0);
    expect(await page.getByRole("button",{name:/bearbeiten|archivieren/}).count()).toBe(0);
    expect(mutations.length).toBe(4);
    await load("?empty");
    await page.getByRole("button",{name:"Mit Vorschlägen starten"}).press("Enter");
    expect(mutations.length).toBe(4);
    await page.getByLabel("Bezeichnung 1").fill("Basketball Jugend");
    await page.getByLabel("Farbe 1").fill("#123abc");
    await page.getByRole("button",{name:"Typ 4 aus Entwurf entfernen"}).click();
    for(const width of [320,390,768,1180,1440,3440,5120]){
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect((await page.getByRole("button",{name:"3 Typen erstellen"}).boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if(width===390||width===1440) await page.screenshot({path:`test-results/sce-membership-catalogue/starter-${width}.png`,fullPage:true});
    }
    expect(mutations.length).toBe(4);
    await page.getByRole("button",{name:"3 Typen erstellen"}).press("Enter");
    await page.getByText("Mitgliedschaftstypen erstellt.").waitFor();
    expect(mutations.length).toBe(5);
    expect(mutations[4]).toMatchObject({action:"initialize",categories:[{name:"Basketball Jugend",colorHex:"#123ABC"},{name:"Passivmitglied"},{name:"Ehrenmitglied"}]});
    await load("?empty&readonly");
    expect(await page.getByRole("button",{name:"Mit Vorschlägen starten"}).count()).toBe(0);
    expect(errors).toEqual([]);
  } finally {await browser.close();}
},60_000);
