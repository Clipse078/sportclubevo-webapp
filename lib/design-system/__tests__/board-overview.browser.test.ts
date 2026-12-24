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
const url = "https://board-overview-fixture.invalid/";
const html = '<!doctype html><html lang="de"><meta name="viewport" content="width=device-width,initial-scale=1"><body><main id="root"></main></body></html>';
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
      name: "board-overview-fixtures",
      setup(builder) {
        builder.onResolve({ filter: /\/(IntentLink|ProductDomainSceIcon)$/ }, (args) => ({
          path: args.path, namespace: "fixture",
        }));
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
          loader: "jsx",
          resolveDir: resolve("."),
          contents: args.path.endsWith("IntentLink")
            ? "export default function Link(props){return <a {...props}/>}"
            : 'export function ProductDomainSceIcon(){return <svg aria-hidden="true" width="16" height="16"/>}',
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
        import Dashboard from "@/components/admin/vereinsleitung/VereinsleitungDashboard";
        const root = createRoot(document.getElementById("root"));
        const long = "Vereinsentwicklungsverantwortungsbereich".repeat(5);
        const old = new Date("2026-09-01T10:00:00Z").toISOString();
        const targets = [{id:"t1",title:"Ziel "+long,category:"GOVERNANCE",metrics:[{direction:"INCREASE",currentValue:3,targetValue:4}]}];
        const meetings = [{id:"m1",slug:"meeting-fixture",title:"Sitzung "+long,meetingDate:new Date("2027-01-03T10:00:00Z"),status:"PLANNED",attendeeCount:27}];
        const initiatives = [{id:"i1",slug:"initiative-fixture",title:"Vorhaben "+long,owner:"Beispielname ".repeat(6),status:"IN_PROGRESS",progress:23}];
        const pendingApprovals = [{module:"meeting",id:"m1",title:"Freigabe "+long,href:"/vereinsleitung/meetings/meeting-fixture",updatedAt:old}];
        const overdueActions = [{id:"a1",title:"Massnahme "+long,meetingTitle:"Sitzung "+long,meetingSlug:"meeting-fixture",dueDate:old}];
        const staleTargets = [{id:"t1",title:"Aktualisierung "+long,category:"GOVERNANCE",updatedAt:old,progress:20}];
        window.showBoardOverview = (mode="full") => {
          const full=mode==="full", targetAccess=full||mode==="targets";
          flushSync(()=>root.render(<Dashboard
            access={{targets:targetAccess,meetings:full,initiatives:full}}
            targets={mode==="targets"?[]:targets} meetings={meetings} initiatives={initiatives}
            kpis={targetAccess?[{label:"Aktive Ziele",value:full?1:0,note:"Sichtbare Ziele",trend:"neutral",href:"/vereinsleitung/targets"}]:[]}
            governance={{pendingApprovals:full?pendingApprovals:[],staleTargets:mode==="targets"?[]:staleTargets,templateDrafts:[],overdueActions}}
          />));
        };
        window.showBoardOverview();
      `,
    },
  });
  const sources = Object.keys(bundle.metafile.inputs).filter((path) => /^(components|lib)\//.test(path))
    .map((path) => readFileSync(path, "utf8")).join(" ");
  const compiler = await compile(["theme", "preflight", "utilities"].map((part) =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8"),
  ).join("\n"));
  const css = compiler.build(sources.split(/[\s"'\x60]+/)) + `
    :root {
      --foreground:#18304a;--text-2:#52647a;--muted:#52647a;--sce-primary:#a3501a;
      --surface:#fff;--surface-2:#f8fafc;--border:#e2e5e9;--sce-radius-control:12px;
      --sce-radius-panel:18px;--sce-color-border-standard:#e2e5e9;--sce-color-surface-standard:#fff;
      --sce-elevation-panel:0 1px 3px rgb(24 48 74 / 6%);
    }
    body {color:var(--foreground);padding:12px}
  `;
  return { css, script: bundle.outputFiles[0]!.text };
}

async function openFixture(context: BrowserContext, page: Page, fixture: Awaited<ReturnType<typeof buildFixture>>) {
  await context.route("**/*", (route) => route.request().url() === url && route.request().isNavigationRequest()
    ? route.fulfill({ contentType: "text/html", body: html })
    : route.abort());
  await page.goto(url);
  await page.addStyleTag({ content: fixture.css });
  await page.addScriptTag({ content: fixture.script });
  await page.getByRole("heading", { name: "Aktuelle Ziele" }).waitFor();
}

async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

browserTest("board overview shows authorized sections and preserves named, wrapped record links", async () => {
  const fixture = await buildFixture();
  const browser = await chromium.launch({ executablePath: executable, headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 320, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openFixture(context, page, fixture);
    const meetingLink = page.getByRole("link", { name: /^Sitzung Vereinsentwicklungs/ });
    expect((await meetingLink.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await meetingLink.focus();
    expect(await meetingLink.evaluate((node) => document.activeElement === node && node.matches(":focus-visible"))).toBe(true);
    expect(await meetingLink.evaluate((node) => getComputedStyle(node).transitionDuration)).toBe("0s");
    expect(await meetingLink.getAttribute("href")).toBe("/vereinsleitung/meetings/meeting-fixture");
    const approvalTitle = page.getByText(/^Freigabe Vereinsentwicklungs/);
    const overdueTitle = page.getByText(/^Massnahme Vereinsentwicklungs/);
    for (const title of [approvalTitle, overdueTitle]) {
      expect((await title.boundingBox())?.width).toBeGreaterThanOrEqual(200);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    mkdirSync(artifactDirectory, { recursive: true });
    for (const width of [320, 390, 768, 1180, 1600, 2560, 3440, 5120]) {
      await page.setViewportSize({ width, height: 900 });
      await noOverflow(page);
      if (width === 320 || width === 1180) {
        await page.screenshot({ path: `${artifactDirectory}/board-overview-${width}.png` });
      }
    }
    await page.setViewportSize({ width: 768, height: 900 });
    await page.evaluate(() => { document.body.style.zoom = "2"; });
    await noOverflow(page);
    const render = (mode: string) => page.evaluate((view) => (window as typeof window & {
      showBoardOverview: (mode: string) => void;
    }).showBoardOverview(view), mode);
    await render("targets");
    expect(await page.getByRole("heading", { name: "Sitzungen", exact: true }).count()).toBe(0);
    expect(await page.getByRole("heading", { name: "Überfällige Massnahmen" }).count()).toBe(0);
    expect(await page.getByRole("heading", { name: "Vorhaben", exact: true }).count()).toBe(0);
    expect(await page.getByText("Keine sichtbaren Ziele.").isVisible()).toBe(true);
    expect(await page.getByRole("link", { name: "Aktive Ziele 0" }).isVisible()).toBe(true);
    await render("none");
    expect(await page.getByRole("heading", { name: "Aktuelle Ziele" }).count()).toBe(0);
    expect(await page.getByRole("heading", { name: "Stagnierende Ziele" }).count()).toBe(0);
    expect(await page.getByRole("heading", { name: "Vorlagen zur Prüfung" }).isVisible()).toBe(true);
    expect(await page.getByRole("region", { name: "Operative Kennzahlen" }).count()).toBe(0);
    await noOverflow(page);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
}, 60_000);

it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance")("board overview at native 200% Chromium zoom", async () => {
  const path = mkdtempSync(resolve(tmpdir(), "board-overview-zoom-"));
  try {
    writeFileSync(resolve(path, "manifest.json"), JSON.stringify({
      manifest_version: 3, name: "Board overview zoom", version: "1.0",
      background: { service_worker: "zoom.js" },
    }));
    writeFileSync(resolve(path, "zoom.js"), "chrome.runtime.onInstalled.addListener(() => {});");
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium", headless: true, viewport: null, reducedMotion: "reduce",
      ignoreDefaultArgs: ["--disable-extensions"],
      args: ["--window-size=1280,960", "--disable-extensions-except=" + path, "--load-extension=" + path],
    });
    try {
      const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker", { timeout: 8000 });
      const page = context.pages()[0] ?? await context.newPage();
      await openFixture(context, page, await buildFixture());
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
      await noOverflow(page);
      const item = page.getByRole("link", { name: /^Sitzung Vereinsentwicklungs/ });
      await item.focus();
      expect(await item.evaluate((node) => node.matches(":focus-visible"))).toBe(true);
    } finally {
      await context.close();
    }
  } finally {
    rmSync(path, { recursive: true, force: true });
  }
}, 60_000);
