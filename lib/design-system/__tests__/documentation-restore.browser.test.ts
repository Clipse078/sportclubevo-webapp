// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium, type BrowserContext, type Page } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const binary = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(binary),
);

async function buildFixture() {
  const bundle = await build({
    write: false,
    bundle: true,
    platform: "browser",
    jsx: "automatic",
    alias: { "@": resolve(".") },
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{
      name: "restore-navigation-fixture",
      setup(builder) {
        builder.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "router", namespace: "fixture" }));
        builder.onLoad({ filter: /^router$/, namespace: "fixture" }, () => ({
          contents: "export const useRouter=()=>({push:href=>window.pushed=href,refresh:()=>window.refreshed=true});",
        }));
      },
    }],
    stdin: {
      resolveDir: resolve("."),
      loader: "jsx",
      contents: `
        import {createRoot} from "react-dom/client";
        import {TenantDocumentationArchivRestoreButton as Restore} from "@/components/admin/tenant-documentation/TenantDocumentationArchivRestoreButton";
        import {TENANT_DOCUMENTATION_LIST_PANEL_CLASS} from "@/lib/tenant-documentation/tenant-documentation-visual-styles";
        window.calls=[];
        window.fetch=(url,config)=>new Promise((resolve,reject)=>{
          window.calls.push({url,method:config.method,body:JSON.parse(config.body)});
          window.finish=(response)=>resolve(new Response(JSON.stringify(response), {status:200}));
          window.fail=()=>reject(new TypeError("Network unavailable"));
        });
        createRoot(document.getElementById("root")).render(
          <ul className={TENANT_DOCUMENTATION_LIST_PANEL_CLASS}>
            <li className="flex min-w-0 flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
              <p className="min-w-0">Archiviertes Beispiel "{"X".repeat(108)}"</p>
              <Restore pageId="archived" source="archive" pageTitle="Archiviertes Beispiel"/>
            </li>
            <li className="flex min-w-0 flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
              <p className="min-w-0">Gelöschtes Beispiel "{"X".repeat(90)}"</p>
              <Restore pageId="trashed" source="trash" pageTitle="Gelöschtes Beispiel"/>
            </li>
          </ul>
        );
      `,
    },
  });
  const classes = [
    readFileSync("components/admin/tenant-documentation/TenantDocumentationArchivRestoreButton.tsx", "utf8"),
    readFileSync("lib/tenant-documentation/tenant-documentation-visual-styles.ts", "utf8"),
    "flex min-w-0 flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between",
  ].join(" ");
  const compiler = await compile(["theme", "preflight", "utilities"]
    .map((part) => readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n"));
  const css = compiler.build(classes.split(/[\s"'\x60]+/)) +
    ":root{--sce-primary:#a3501a;--border:#e2e5e9;--sce-color-border-standard:#e2e5e9}body{padding:12px}";
  return { css, script: bundle.outputFiles[0]!.text };
}

async function openFixture(context: BrowserContext, page: Page, fixture: Awaited<ReturnType<typeof buildFixture>>) {
  const url = "https://documentation-fixture.invalid/";
  await context.route("**/*", (route) => route.request().url() === url && route.request().isNavigationRequest()
    ? route.fulfill({
        contentType: "text/html",
        body: '<!doctype html><html lang="de"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div></html>',
      })
    : route.abort());
  await page.goto(url);
  await page.addStyleTag({ content: fixture.css });
  await page.addScriptTag({ content: fixture.script });
}

browserTest("documentation restore uses an explicit source and recovers from network failure", async () => {
  const browser = await chromium.launch({ executablePath: binary, headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 320, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openFixture(context, page, await buildFixture());

    const archive = page.getByRole("button", { name: "Wiederherstellen · Archiviertes Beispiel" });
    const trash = page.getByRole("button", { name: "Wiederherstellen · Gelöschtes Beispiel" });
    await archive.waitFor();
    expect((await archive.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    for (const width of [320, 390, 768, 1180, 1600, 2560, 3440, 5120]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({ width: 768, height: 900 });
    await page.evaluate(() => { document.body.style.zoom = "2"; });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

    await trash.focus();
    await page.keyboard.press("Enter");
    const busy = page.getByRole("button", { name: "Wird wiederhergestellt… · Gelöschtes Beispiel" });
    expect(await busy.isDisabled()).toBe(true);
    await page.keyboard.press("Enter");
    expect(await page.evaluate("window.calls")).toEqual([{
      url: "/api/tenant-documentation/pages/trashed/restore", method: "POST", body: { source: "trash" },
    }]);
    await page.evaluate("window.fail()");
    expect(await page.getByRole("alert").innerText()).toContain("Bitte aktualisiere die Liste");
    expect(await trash.isEnabled()).toBe(true);
    await trash.click();
    await page.evaluate('window.finish({href:"/dashboard/dokumentation/p/trashed"})');
    expect(await page.getByRole("button", { name: "Wiederhergestellt · Gelöschtes Beispiel" }).isDisabled()).toBe(true);
    expect(await page.evaluate("window.pushed")).toBe("/dashboard/dokumentation/p/trashed");
    await archive.click();
    expect(await page.evaluate("window.calls.at(-1).body")).toEqual({ source: "archive" });
    await page.evaluate('window.finish({href:"https://wrong-fixture.invalid/"})');
    await page.waitForFunction("window.refreshed === true");
    expect(await page.evaluate("window.pushed")).toBe("/dashboard/dokumentation/p/trashed");
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 40_000);

it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance")("documentation restore at native 200% Chromium zoom", async () => {
  const extension = mkdtempSync(resolve(tmpdir(), "documentation-restore-zoom-"));
  try {
    writeFileSync(resolve(extension, "manifest.json"), JSON.stringify({
      manifest_version: 3, name: "Documentation fixture zoom", version: "1.0",
      background: { service_worker: "zoom.js" },
    }));
    writeFileSync(resolve(extension, "zoom.js"), "chrome.runtime.onInstalled.addListener(() => {});");
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium", headless: true, viewport: null, reducedMotion: "reduce",
      ignoreDefaultArgs: ["--disable-extensions"],
      args: ["--window-size=1280,960", "--disable-extensions-except=" + extension, "--load-extension=" + extension],
    });
    try {
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker", { timeout: 8000 });
      const page = context.pages()[0] ?? await context.newPage();
      await openFixture(context, page, await buildFixture());
      const restore = page.getByRole("button", { name: "Wiederherstellen · Gelöschtes Beispiel" });
      await restore.waitFor();
      await page.bringToFront();
      const before = await page.evaluate(() => ({ width: innerWidth, dpr: devicePixelRatio }));
      expect(await worker.evaluate(
        "(async()=>{const [tab]=await chrome.tabs.query({active:true});await chrome.tabs.setZoom(tab.id,2);return chrome.tabs.getZoom(tab.id)})()",
      )).toBeCloseTo(2, 2);
      await page.waitForFunction(
        ({ width, dpr }) => Math.abs(2 * innerWidth - width) <= 2 && Math.abs(devicePixelRatio - 2 * dpr) < 0.03,
        before,
      );
      await restore.press("Enter");
      expect(await page.getByRole("button", { name: "Wird wiederhergestellt… · Gelöschtes Beispiel" }).isDisabled()).toBe(true);
      await page.evaluate("window.fail()");
      // Wait for React to commit the rejected request state rather than
      // sampling immediately after the browser resolves window.fail().
      const alert = page.getByRole("alert");
      await alert.waitFor({ state: "visible" });
      expect(await alert.innerText()).toContain("Bitte aktualisiere die Liste");
      expect(await restore.isEnabled()).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    } finally {
      await context.close();
    }
  } finally {
    rmSync(extension, { recursive: true, force: true });
  }
}, 60_000);
