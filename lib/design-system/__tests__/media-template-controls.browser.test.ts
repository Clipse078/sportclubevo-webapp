// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { build } from "esbuild";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath));

browserTest("media chooser and template close are keyboard accessible without uploading or publishing", async () => {
  const paths = ["components/admin/media/MediaDropZone.tsx", "components/admin/page-builder/PageTemplatesPicker.tsx"];
  const compiler = await compile(["theme", "preflight", "utilities"].map(part => readFileSync("node_modules/tailwindcss/" + part + ".css", "utf8")).join("\n"));
  const css = compiler.build(paths.map(path => readFileSync(path, "utf8")).join(" ").split(/[\s"'<>\x60]+/));
  const bundle = await build({
    bundle: true, write: false, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import { useState } from "react";
      import { createRoot } from "react-dom/client";
      import MediaDropZone from "./components/admin/media/MediaDropZone";
      import PageTemplatesPicker from "./components/admin/page-builder/PageTemplatesPicker";
      window.fetch = async (url, options={}) => {
        if(url === "/api/website-pages/templates" && !options.method) return new Response(JSON.stringify({templates:[]}), {headers:{"Content-Type":"application/json"}});
        window.unexpectedCalls.push(String(url));
        throw new Error("Unexpected I/O");
      };
      window.unexpectedCalls=[];
      function Fixture(){
        const [templates,setTemplates] = useState(false);
        return <><MediaDropZone onUploaded={()=>window.unexpectedCalls.push("uploaded")}/>
          <button onClick={()=>setTemplates(true)}>Vorlagen öffnen</button>
          <PageTemplatesPicker open={templates} pageId="synthetic" onClose={()=>setTemplates(false)} onApplied={()=>window.unexpectedCalls.push("applied")}/>
        </>;
      }
      createRoot(document.getElementById("root")).render(<Fixture/>);
    ` },
  });
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
    await page.route("**/*", route => route.abort());
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({ content: css + "\n.sce-icon-button{width:32px;height:32px;display:flex;align-items:center;justify-content:center} .fca-button-primary{display:inline-flex;align-items:center;justify-content:center;gap:8px} body{padding:12px}" });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const choose = page.getByRole("button", { name: "Dateien auswählen" });
    await choose.waitFor();
    await page.keyboard.press("Tab");
    expect(await choose.evaluate(el => document.activeElement === el)).toBe(true);
    for (const key of ["Enter", "Space"]) {
      const chooserPromise = page.waitForEvent("filechooser");
      await choose.press(key);
      const chooser = await chooserPromise;
      expect(chooser.isMultiple()).toBe(true);
      await chooser.setFiles([]);
    }
    // Disallowed synthetic file is rejected by the actual client validator.
    await page.locator('input[type="file"]').setInputFiles({ name: "synthetic.exe", mimeType: "application/x-msdownload", buffer: Buffer.from("not executable") });
    const dismiss = page.getByRole("button", { name: "Upload-Eintrag synthetic.exe ausblenden" });
    await dismiss.waitFor();
    expect((await dismiss.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await dismiss.press("Enter");
    await dismiss.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "Vorlagen öffnen" }).press("Enter");
    const close = page.getByRole("button", { name: "Vorlagenauswahl schliessen" });
    await close.waitFor();
    expect((await close.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect((await close.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await close.press("Enter");
    await close.waitFor({ state: "detached" });
    expect(await page.evaluate("window.unexpectedCalls")).toEqual([]);
  } finally { await browser.close(); }
}, 30_000);
