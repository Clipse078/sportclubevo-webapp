// @vitest-environment node
import { existsSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";
import { bundleStyles } from "./copper-white-fixture-css";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest("shared recipient selectors and requirement chips use accessible Sunrise artwork at mobile and desktop widths", async () => {
  const style = await bundleStyles();
  const bundle = await build({
    bundle: true, write: false, platform: "browser", jsx: "automatic",
    define: { "process.env": '{"NODE_ENV":"production"}' },
    plugins: [{
      name: "synthetic-preview-only",
      setup(plugin) {
        plugin.onResolve({ filter: /^@\/app\/\(admin\)\/dashboard\/aufgaben\/requirement-actions$/ }, () => ({ path: "preview", namespace: "fixture" }));
        plugin.onLoad({ filter: /^preview$/, namespace: "fixture" }, () => ({
          contents: 'export async function previewRequirementDraftAudienceAction(){return {ok:true, preview:{resolvedTotal:1,persons:[]}}}',
        }));
      },
    }],
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import {useState} from "react";
      import {createRoot} from "react-dom/client";
      import {IconPaint} from "./components/design-system/icons/IconPaint";
      import {SceListSelectorPanel} from "./components/sce/list-selector/SceListSelectorPanel";
      import RequirementAudienceBuilder from "./components/admin/aufgaben/RequirementAudienceBuilder";
      import {emptyRequirementAudienceSelection} from "./lib/requirements/requirement-audience-selection";
      const types=["ORG_UNIT","TEAM","ROLE","TARGET_GROUP","EXTERNAL_CONTACT"];
      const labels=["Fiktive Organisation für eine sehr lange Bezeichnung","Fiktives Juniorenteam","Fiktive Rolle","Fiktive Zielgruppe","Fiktiver externer Kontakt"];
      const groups=types.map((type,index)=>({type,heading:labels[index],items:[{id:String(index),type,label:labels[index]}]}));
      const fetchResults=async()=>({groups});
      const initial={...emptyRequirementAudienceSelection(),orgUnitIds:["0"],teamIds:["1"],roleIds:["2"],targetGroupIds:["3"]};
      const knownLabels={teams:{"1":labels[1]},orgUnits:{"0":labels[0]},roles:{"2":labels[2]},targetGroups:{"3":labels[3]}};
      function Fixture(){
        const [value,setValue]=useState(initial);
        const [picked,setPicked]=useState("");
        return <div data-sce-theme="white" className="sce-warm-layout"><IconPaint/>
          <main className="mx-auto max-w-3xl px-3 py-4 space-y-8">
            <SceListSelectorPanel host="embedded" open onOpenChange={()=>{}} title="Fiktive Auswahl" enabledTypes={types} mode="multiple" fetchResults={fetchResults} onConfirm={picks=>setPicked(picks.map(p=>p.type+":"+p.id).join(","))}/>
            <output data-testid="picked">{picked}</output>
            <RequirementAudienceBuilder value={value} onChange={setValue} knownLabels={knownLabels}/>
          </main>
        </div>;
      }
      createRoot(document.getElementById("root")).render(<Fixture/>);
    ` },
  });
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage({ viewport: {width:320,height:900}, serviceWorkers: "block" });
    const errors: string[] = [];
    const requests: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => { requests.push(route.request().url()); return route.abort(); });
    await page.setContent('<!doctype html><html lang="de"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div></body></html>');
    await page.addStyleTag({content: style});
    await page.addScriptTag({content: bundle.outputFiles[0]!.text});
    const org = page.getByTestId("sce-list-selector-option-ORG_UNIT-0");
    const team = page.getByTestId("sce-list-selector-option-TEAM-1");
    await org.waitFor({timeout:8000}).catch(async error => { throw new Error(String(error)+" page errors: "+errors.join("; ")+" body: "+(await page.locator("body").innerText()).slice(0,1000)); });
    await page.getByTestId("requirement-audience-preview").waitFor();
    const artwork = org.locator('[data-sce-product-domain-icon="org-unit"]');
    const chip = page.getByTestId("requirement-recipient-chip-ORG_UNIT:0");
    const remove = page.getByRole("button", {name:"Fiktive Organisation für eine sehr lange Bezeichnung entfernen"});
    for (const [type,id,semantic] of [["ORG_UNIT","0","org-unit"],["TEAM","1","team"],["ROLE","2","roles-access"],["TARGET_GROUP","3","target-group"],["EXTERNAL_CONTACT","4","contact"]]) {
      const icon = page.getByTestId(`sce-list-selector-option-${type}-${id}`).locator(`[data-sce-product-domain-icon="${semantic}"]`);
      expect(await icon.getAttribute("aria-hidden")).toBe("true");
      expect(await icon.locator("svg").count()).toBe(1);
    }
    for (const forcedColors of ["none","active"] as const) {
      await page.emulateMedia({forcedColors});
      for (const width of [320,390,768,1440,2560]) {
        await page.setViewportSize({width,height:900});
        expect.soft(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${width} ${forcedColors} viewport`).toBe(true);
        const box = await remove.boundingBox();
        expect.soft(box?.width,`${width} remove width`).toBeGreaterThanOrEqual(28);
        expect.soft(box?.height,`${width} remove height`).toBeGreaterThanOrEqual(28);
        expect.soft(await artwork.locator("svg").evaluate(el=>el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(20);
        const stroke = await artwork.locator("svg").evaluate(el=>Array.from(el.querySelectorAll("path,line,rect,circle,polyline,polygon")).map(el=>getComputedStyle(el).stroke).join(" "));
        expect.soft(stroke.includes("sce-copper-"), `${width} ${forcedColors} paint`).toBe(forcedColors==="none");
        expect.soft(await chip.locator('[data-sce-product-domain-icon="org-unit"]').count()).toBe(1);
      }
    }
    await page.emulateMedia({forcedColors:"none"});
    await page.setViewportSize({width:390,height:900});
    await team.press("Enter");
    await page.getByTestId("sce-list-selector-confirm").press("Enter");
    expect(await page.getByTestId("picked").textContent()).toBe("TEAM:1");
    await remove.press("Enter");
    await chip.waitFor({state:"detached"});
    expect(errors).toEqual([]);
    expect(requests).toEqual([]);
  } finally { await browser.close(); }
}, 45_000);
