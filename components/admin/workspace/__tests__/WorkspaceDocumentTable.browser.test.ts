// @vitest-environment node
import { build } from "esbuild";
import { compile } from "tailwindcss";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();

it.skipIf(!existsSync(executablePath))("CR069 Chromium: current-folder search, filter, sort and empty recovery fit phone and desktop", async () => {
  const source = readFileSync("components/admin/workspace/WorkspaceDocumentTable.tsx", "utf8");
  const compiler = await compile(["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n"));
  const css = compiler.build(source.split(/[\s"'<>\x60]+/));
  const bundle = await build({
    bundle: true, write: false, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "isolate-discovery-controls",
      setup(context) {
        context.onResolve({ filter: /^\.\/Workspace(DocumentRow|ListViewOptions|BatchMoveDialog)$/ }, args => ({ path: args.path, namespace: "fixture" }));
        context.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({
          loader: "tsx", resolveDir: process.cwd(),
          contents: args.path.endsWith("DocumentRow")
            ? 'export function WorkspaceDocumentRow({document,bulkSelected,bulkDisabled,onToggleBulk,columns}){return <tr><td>{bulkSelected!==undefined?<button aria-label={"Datei auswählen: "+document.name} role="switch" aria-checked={bulkSelected} disabled={bulkDisabled} onClick={()=>onToggleBulk(document.id)} style={{minWidth:44,minHeight:44}}>Toggle</button>:null}</td><td style={{overflowWrap:"anywhere"}}>{document.name}</td>{columns.modified?<td></td>:null}{columns.size?<td></td>:null}{columns.version?<td></td>:null}{columns.uploadedBy?<td></td>:null}<td></td></tr>;}'
            : args.path.endsWith('BatchMoveDialog') ? 'export function WorkspaceBatchMoveDialog(){return null;}' : 'export function WorkspaceListViewOptions(){return null;}',
        }));
      },
    }],
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import {createRoot} from "react-dom/client";
      import {NextIntlClientProvider} from "next-intl";
      import {WorkspaceDocumentTable} from "./components/admin/workspace/WorkspaceDocumentTable";
      import messages from "./messages/de.json";
      const files = [
        {id:"a",status:"ACTIVE",name:"Protokoll 10",updatedAt:"2026-12-20",currentVersion:{filename:"Übersicht.pdf",mimeType:"application/pdf"}},
        {id:"b",status:"ACTIVE",name:"Protokoll 2",updatedAt:"2026-12-29",currentVersion:{filename:"Bild.png",mimeType:"image/png"}},
        {id:"c",status:"ACTIVE",name:"Entwurf",updatedAt:"2026-12-24",currentVersion:null}
      ];
      createRoot(document.getElementById("root")).render(<NextIntlClientProvider locale="de-CH" messages={messages} timeZone="Europe/Zurich"><WorkspaceDocumentTable documents={files}/></NextIntlClientProvider>);
    ` },
  });
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ locale: "de-CH" });
    await page.route("**/*", route => route.abort());
    await page.setContent('<!doctype html><html lang="de"><body><main id="root" style="max-width:1180px;margin:auto;padding:8px"></main></body></html>');
    await page.addStyleTag({ content: css + "\nbody{font-family:Arial,sans-serif}" });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const search = page.getByRole("searchbox", { name: "Dateien in diesem Ordner suchen" });
    const type = page.getByRole("combobox", { name: "Dateityp" });
    const sort = page.getByRole("combobox", { name: "Dateien sortieren" });
    await search.waitFor();
    for (const width of [320, 390, 430, 768, 1440, 3440]) {
      await page.setViewportSize({ width, height: 800 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      const tier=width>=1280?4:width>=1024?3:width>=768?2:width>=640?1:0;
      const table=page.locator('[role="grid"][data-workspace-column-tier="'+tier+'"]');
      await table.waitFor();
      const counts=await table.evaluate(el=>({headers:el.querySelectorAll("thead th").length,rows:Array.from(el.querySelectorAll("tbody tr")).map(row=>row.querySelectorAll("td").length)}));
      expect(counts.rows.every(count=>count===counts.headers)).toBe(true);
      if(width<640)expect(counts.headers).toBe(3);
      if(width>=1280)expect(counts.headers).toBe(6);
      for (const control of [search, type, sort]) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    }
    await page.setViewportSize({ width: 390, height: 800 });
    await search.fill("ubersicht");
    await page.getByText("1 von 3 Dokumenten", { exact: true }).waitFor();
    expect(await page.getByText("Protokoll 10", { exact: true }).isVisible()).toBe(true);
    expect(await page.getByText("Protokoll 2", { exact: true }).count()).toBe(0);
    await type.selectOption("image");
    await page.getByText("Keine passenden Dateien in diesem Ordner.").waitFor();
    await page.getByRole("button", { name: "Filter zurücksetzen" }).click();
    await sort.selectOption("name");
    expect(await page.locator("tbody tr td:nth-child(2)").allTextContents()).toEqual(["Entwurf", "Protokoll 2", "Protokoll 10"]);
    await page.getByRole("button",{name:"Mehrfachauswahl",exact:true}).click();
    await page.getByRole("switch",{name:"Datei auswählen: Protokoll 2",exact:true}).click();
    await page.getByRole("switch",{name:"Datei auswählen: Protokoll 10",exact:true}).click();
    await page.getByText("2 Dateien ausgewählt",{exact:true}).waitFor();
    for(const width of [320,390,768,1440]){
      await page.setViewportSize({width,height:800});
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect((await page.getByRole("button",{name:"Links kopieren",exact:true}).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await search.fill("ubersicht");
    expect(await page.getByRole("button",{name:"Links kopieren",exact:true}).isDisabled()).toBe(true);
    expect(await page.getByRole("switch",{name:"Datei auswählen: Protokoll 10",exact:true}).getAttribute("aria-checked")).toBe("false");
  } finally {
    await browser.close();
  }
}, 35000);
