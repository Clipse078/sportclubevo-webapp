// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium, type BrowserContext, type Page } from "playwright";
import { compile } from "tailwindcss";
import { expect, it } from "vitest";

const executable = process.env.SCE_TEST_CHROMIUM_EXECUTABLE;
const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" &&
    !existsSync(executable || chromium.executablePath()),
);
const url = "https://process-directory-fixture.invalid/";
const html = '<!doctype html><html lang="de"><meta name="viewport" content="width=device-width,initial-scale=1"><body><div id="root"></div></body></html>';
const artifactDirectory = "test-results/sce-list-selection";

async function buildFixture() {
  const bundle = await build({
    write: false,
    bundle: true,
    platform: "browser",
    jsx: "automatic",
    alias: { "@": resolve(".") },
    define: { "process.env.NODE_ENV": '"production"' },
    metafile: true,
    plugins: [{
      name: "directory-fixtures",
      setup(builder) {
        builder.onResolve({ filter: /^next\/(link|image)$|^@\/components\/ui$/ }, (args) => ({
          path: args.path,
          namespace: "fixture",
        }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
          loader: "jsx",
          resolveDir: resolve("."),
          contents: args.path === "next/link"
            ? "export default function Link({prefetch, ...props}) { return <a {...props}/> }"
            : args.path === "next/image"
              ? "export default function Image(props) { return <img {...props}/> }"
              : 'export {Badge} from "@/components/ui/Badge"',
        }));

      },
    }],
    stdin: {
      resolveDir: resolve("."),
      loader: "jsx",
      contents: `
        import React from "react";
        import {flushSync} from "react-dom";
        import {createRoot} from "react-dom/client";
        import Directory from "@/components/admin/club-development/VereinsleitungProzesseList";
        const root = createRoot(document.getElementById("root"));
        const records = Array.from({length: 1000}, (_, index) => ({
          id: "process-" + (index + 1),
          slug: "fixture-" + (index + 1),
          title: "Prozess " + (index + 1) + (index === 0 ? " " + "Ununterbrochen".repeat(15) : ""),
          summary: index % 2 === 0 ? "Synthetische Richtlinie zur Vereinsorganisation." : "",
          status: ["ACTIVE", "DRAFT", "ARCHIVED"][index % 3],
          owner: index % 2 === 0 ? "Andrea Beispiel" : null,
          approvalRequired: index % 3 === 0,
          approvalStatus: "PENDING",
          visibilityScope: ["RESTRICTED", "PRIVATE", "ORGANISATION"][index % 3],
        }));
        let renderCount = 0;
        window.showDirectory = (canManage = false, count = 65) => {
          flushSync(() => root.render(<Directory key={++renderCount} canManage={canManage} processes={records.slice(0,count)} />));
        };
        window.showDirectory();
      `,
    },
  });
  const sources = Object.keys(bundle.metafile.inputs)
    .filter((path) => /^(components|lib)\//.test(path))
    .map((path) => readFileSync(path, "utf8")).join(" ");
  const tailwind = await compile(["theme", "preflight", "utilities"]
    .map((part) => readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n"));
  const styles = tailwind.build(sources.split(/[\s"'\x60]+/)) + `
    :root {
      --foreground:#18304a;--text-2:#52647a;--muted:#52647a;--sce-primary:#a3501a;
      --surface:#fff;--surface-2:#f8fafc;--border:#e2e5e9;
      --sce-color-text-secondary:#52647a;--sce-color-surface-elevated:#fff;
      --sce-color-border-standard:#e2e5e9;--sce-color-accent-primary:#a3501a;
      --sce-activity-match-subtle:#eef4ff;--sce-activity-match:#18304a;
      --sce-color-status-success:#166534;--sce-success-light:color-mix(in srgb,#166534 14%,white);
      --sce-color-status-info:#1d4ed8;--sce-info-light:color-mix(in srgb,#1d4ed8 14%,white);
    }
    body { color: var(--foreground); padding: 12px; }
  `;
  return { styles, script: bundle.outputFiles[0]!.text };
}

async function loadFixture(context: BrowserContext, page: Page, fixture: Awaited<ReturnType<typeof buildFixture>>) {
  await context.route("**/*", (route) => route.request().url() === url && route.request().isNavigationRequest()
    ? route.fulfill({ contentType: "text/html", body: html })
    : route.abort());
  await page.goto(url);
  await page.addStyleTag({ content: fixture.styles });
  await page.addScriptTag({ content: fixture.script });
  await page.getByRole("list", { name: "Prozesse" }).waitFor();
}

async function verifyNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

browserTest("process list preserves filter scope, keyboard focus and reader/manager controls", async () => {
  const fixture = await buildFixture();
  const browser = await chromium.launch({ executablePath: executable, headless: true });
  try {
    const context = await browser.newContext({
      viewport: { width: 320, height: 900 }, locale: "de-CH", reducedMotion: "reduce", hasTouch: true,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await loadFixture(context, page, fixture);
    const render = (canManage: boolean, count: number) => page.evaluate(
      ([manage, size]) => (window as typeof window & {
        showDirectory: (manage: boolean, count: number) => void;
      }).showDirectory(manage, size), [canManage, count] as const,
    );
    const list = page.getByRole("list", { name: "Prozesse" });
    const result = page.getByRole("status");
    const search = page.getByRole("searchbox", { name: "Prozesse durchsuchen" });
    const status = page.getByRole("combobox", { name: "Prozessstatus" });
    const edit = page.getByRole("link", { name: /^Bearbeiten ·/ });
    const next = page.getByRole("button", { name: "Weiter" });
    expect(await list.getByRole("listitem").count()).toBe(20);
    expect(await edit.count()).toBe(0);
    expect(await result.textContent()).toBe("1–20 von 65 Prozessen");
    expect(await list.getByRole("link").first().getAttribute("href")).toBe("/vereinsleitung/prozesse/fixture-1");
    await next.focus();
    await page.keyboard.press("Enter");
    expect(await result.textContent()).toBe("21–40 von 65 Prozessen");
    expect(await result.evaluate((node) => document.activeElement === node)).toBe(true);
    await status.selectOption("ACTIVE");
    expect(await result.textContent()).toBe("1–20 von 22 Prozessen");
    await search.fill("nichts-passendes");
    expect(await result.textContent()).toBe("Keine Prozesse entsprechen den Filtern.");
    expect(await list.count()).toBe(0);
    const reset = page.getByRole("button", { name: "Filter zurücksetzen" });
    await reset.focus();
    await page.keyboard.press("Space");
    expect(await search.evaluate((node) => document.activeElement === node)).toBe(true);
    expect(await result.textContent()).toBe("1–20 von 65 Prozessen");

    await render(true, 65);
    expect(await edit.count()).toBe(20);
    expect(await edit.first().getAttribute("href")).toBe("/vereinsleitung/prozesse/fixture-1/edit");
    expect(await page.getByText("Eingeschränkt", { exact: true }).count()).toBeGreaterThan(0);
    expect(await page.getByText("Ausstehend", { exact: true }).count()).toBeGreaterThan(0);
    expect((await edit.first().boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect((await list.getByRole("link").first().boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(true);
    expect(await search.evaluate((node) => getComputedStyle(node).transitionDuration)).toBe("0s");
    for (const label of ["Aktiv", "Ausstehend", "Privat", "Eingeschränkt", "Archiviert", "Entwurf"]) {
      const ratio = await list.getByText(label, { exact: true }).first().evaluate((node) => {
        const style = getComputedStyle(node);
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const context = canvas.getContext("2d", { willReadFrequently: true })!;
        const luminance = (color: string) => {
          context.clearRect(0, 0, 1, 1);
          context.fillStyle = "white";
          context.fillRect(0, 0, 1, 1);
          context.fillStyle = color;
          context.fillRect(0, 0, 1, 1);
          const channels = Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3)
            .map((value) => value / 255)
            .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
          return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
        };
        const [darker, lighter] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => a - b);
        return (lighter! + 0.05) / (darker! + 0.05);
      });
      expect(ratio, label).toBeGreaterThanOrEqual(4.5);
    }
    mkdirSync(artifactDirectory, { recursive: true });
    for (const width of [320, 390, 768, 1180, 1600, 2560, 3440, 5120]) {
      await page.setViewportSize({ width, height: 900 });
      await verifyNoOverflow(page);
      if (width === 320 || width === 1180) {
        await page.screenshot({ path: `${artifactDirectory}/process-directory-${width}.png` });
      }
    }
    await page.setViewportSize({ width: 390, height: 900 });
    await page.evaluate(() => { document.body.style.zoom = "2"; });
    await verifyNoOverflow(page);
    await page.evaluate(() => { document.body.style.zoom = ""; });

    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60_000);

it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance")("process list at native 200% Chromium zoom", async () => {
  const extension = mkdtempSync(resolve(tmpdir(), "process-directory-zoom-"));
  try {
    writeFileSync(resolve(extension, "manifest.json"), JSON.stringify({
      manifest_version: 3, name: "Directory zoom fixture", version: "1.0",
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
      await loadFixture(context, page, await buildFixture());
      await page.bringToFront();
      const before = await page.evaluate(() => ({ width: innerWidth, dpr: devicePixelRatio }));
      const zoom = await worker.evaluate(
        "(async()=>{const [tab]=await chrome.tabs.query({active:true});await chrome.tabs.setZoom(tab.id,2);return chrome.tabs.getZoom(tab.id)})()",
      );
      expect(zoom).toBeCloseTo(2, 2);
      await page.waitForFunction(
        ({ width, dpr }) => Math.abs(2 * innerWidth - width) <= 2 && Math.abs(devicePixelRatio - 2 * dpr) < 0.03,
        before,
      );
      await verifyNoOverflow(page);
      await page.getByRole("button", { name: "Weiter" }).press("Enter");
      expect(await page.getByRole("status").textContent()).toBe("21–40 von 65 Prozessen");
      await verifyNoOverflow(page);
      mkdirSync(artifactDirectory, { recursive: true });
      const cdp = await context.newCDPSession(page);
      const { data } = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: true });
      writeFileSync(resolve(artifactDirectory, "process-directory-native-zoom.png"), Buffer.from(data, "base64"));
    } finally {
      await context.close();
    }
  } finally {
    rmSync(extension, { recursive: true, force: true });
  }
}, 60_000);
