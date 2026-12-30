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
        context.onResolve({ filter: /^\.\/Workspace(DocumentRow|ListViewOptions)$/ }, args => ({ path: args.path, namespace: "fixture" }));
        context.onLoad({ filter: /.*/, namespace: "fixture" }, args => ({
          loader: "tsx", resolveDir: process.cwd(),
          contents: args.path.endsWith("DocumentRow")
            ? 'export function WorkspaceDocumentRow({document}){return <tr><td></td><td style={{overflowWrap:"anywhere"}}>{document.name}</td><td></td><td></td><td></td><td></td></tr>;}'
            : 'export function WorkspaceListViewOptions(){return null;}',
        }));
      },
    }],
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import {createRoot} from "react-dom/client";
      import {NextIntlClientProvider} from "next-intl";
      import {WorkspaceDocumentTable} from "./components/admin/workspace/WorkspaceDocumentTable";
      import messages from "./messages/de.json";
      const files = [
        {id:"a",name:"Protokoll 10",updatedAt:"2026-12-20",currentVersion:{filename:"Übersicht.pdf",mimeType:"application/pdf"}},
        {id:"b",name:"Protokoll 2",updatedAt:"2026-12-29",currentVersion:{filename:"Bild.png",mimeType:"image/png"}},
        {id:"c",name:"Entwurf",updatedAt:"2026-12-24",currentVersion:null}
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
  } finally {
    await browser.close();
  }
}, 35000);
