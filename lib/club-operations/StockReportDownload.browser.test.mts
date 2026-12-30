// @vitest-environment node
import { compile } from "tailwindcss";
import { build } from "esbuild";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(!existsSync(executablePath));

browserTest("CR055 real Chromium: responsive export, confirmed download, error and retry", async () => {
  const compiler = await compile(["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n"));
  const source = readFileSync("lib/club-operations/StockReportDownload.tsx", "utf8");
  const css = compiler.build(source.split(/[\s"'<>\x60]+/));
  const bundle = await build({
    bundle: true, write: false, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: { loader: "tsx", resolveDir: process.cwd(), contents: `
      import {createRoot} from "react-dom/client";
      import {StockReportDownload} from "./lib/club-operations/StockReportDownload";
      window.requests = 0;
      async function exportAction() {
        window.requests++;
        const result = await new Promise(resolve => window.completeExport = resolve);
        if (result === "error") return {ok:false,reason:"limit"};
        return {ok:true,csv:"Artikel;Menge\\r\\nTestball;2\\r\\n",filename:"SCE-Materialbestand-2026-12-29.csv",count:1};
      }
      createRoot(document.getElementById("root")).render(<StockReportDownload exportAction={exportAction}/>);
    ` },
  });
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ locale: "de-CH", reducedMotion: "reduce", acceptDownloads: true });
    await page.route("**/*", route => route.abort());
    await page.setContent('<!doctype html><html lang="de"><body><main id="root" style="max-width:1180px;margin:auto;padding:16px"></main></body></html>');
    await page.addStyleTag({ content: css + "\n.fca-button-secondary{border:1px solid #52647a;padding:8px;border-radius:12px}button:focus-visible{outline:2px solid #A3501A}body{font-family:Arial,sans-serif}" });
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
    const button = page.getByRole("button", { name: "Gesamtbestand exportieren (CSV)" });
    await button.waitFor();
    for (const width of [320, 390, 430, 768, 1280, 1440, 1920, 3440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await page.setViewportSize({ width: 390, height: 850 });
    await page.keyboard.press("Tab");
    expect(await button.evaluate(el => el === document.activeElement && el.matches(":focus-visible"))).toBe(true);
    await page.keyboard.press("Enter");
    const pending = page.getByRole("button", { name: "Export wird erstellt…" });
    await pending.waitFor();
    expect(await pending.isDisabled()).toBe(true);
    expect(await pending.getAttribute("aria-busy")).toBe("true");
    await page.evaluate(() => {
      const control = document.querySelector("button")!;
      control.click();
      (window as unknown as { completeExport: (v: string) => void }).completeExport("error");
    });
    await page.getByRole("alert").waitFor();
    expect(await page.getByRole("alert").textContent()).toContain("keine Teilzahlen");
    expect(await page.evaluate(() => (window as unknown as { requests: number }).requests)).toBe(1);
    await button.click();
    await pending.waitFor();
    const downloadPromise = page.waitForEvent("download");
    await page.evaluate(() => (window as unknown as { completeExport: (v: string) => void }).completeExport("ok"));
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("SCE-Materialbestand-2026-12-29.csv");
    expect(readFileSync((await download.path())!, "utf8")).toContain("Testball;2");
    expect(await page.getByRole("status").textContent()).toContain("1 Artikel");
    expect(await button.isEnabled()).toBe(true);
  } finally {
    await browser.close();
  }
}, 35000);
