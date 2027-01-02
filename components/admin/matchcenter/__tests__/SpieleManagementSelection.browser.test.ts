// @vitest-environment node
import { compile } from "tailwindcss";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright";
import { expect, it } from "vitest";

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(
  process.env.GITHUB_WORKFLOW !== "SCE Design System governance" && !existsSync(executablePath),
);
const folder = resolve("components/admin/matchcenter");

browserTest("visible match selection expires on filter and access changes, without a hidden write", async () => {
  // Actual list and row, presentation/Next/toast seams only. No real server, mail or records.
  const mocks: Record<string, string> = {
    "next/navigation": "export const useRouter = () => ({ refresh() {} })",
    "@/hooks/use-toast": "export const useToast = () => ({ toast: {success() {}, danger() {}} })",
    "@/lib/matchcenter/management-view": "export const formatSpieleDayGroupHeadingLong = () => 'Mittwoch, 23. Dezember'; export const resolveSpieleStatusPresentation = () => ({label: 'Bereit'})",
    "@/lib/matchcenter/operational-state": "export const assessMatchOperationalState = () => ({status:'READY',actions:[]})",
    "@/lib/matchcenter/match-lifecycle": "export const isMatchLive = () => false",
    "@/lib/matchcenter/wochenplaner-deep-links": "export const buildMatchWochenplanerHref = () => '/fixture'",
    "@/lib/sporting-activity-presentation/canonical": "export const resolveSceMatchPresentation = ({match}) => ({fixture:{home:{displayName:match.home},away:{displayName:match.away}}}); export const sceMatchCardOperationalDetailsPanelId = id => 'ops-' + id",
    "@/components/sporting-activity/SceMatchCard": "export const buildFixtureAccessibleLabel = m => m.fixture.home.displayName + ' gegen ' + m.fixture.away.displayName; export const SceMatchCard = ({model}) => <div>{buildFixtureAccessibleLabel(model)}</div>",
    "@/components/sporting-activity/SceMatchCardCollapsibleOperationalDetails": "export const SceMatchCardCollapsibleOperationalDetails = ({summary}) => summary; export const SceMatchCardReadinessToggle = ({children}) => children",
    "@/components/sporting-activity/SceProgrammeActivityCardShell": "export const SceProgrammeActivityCardShell = ({children,className,testId}) => <article className={className} data-testid={testId}>{children}</article>",
    "./SpieleMatchRowContextMenu": "export default () => null",
    "./SpieleManagementMatchPreparationPanel": "export default () => null",
  };
  const bundle = await build({
    alias: { "@": resolve(".") }, write: false, bundle: true, platform: "browser", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    stdin: {
      loader: "tsx", resolveDir: folder,
      contents: `
        import { useState } from "react";
        import { createRoot } from "react-dom/client";
        import Upcoming from "./SpieleManagementUpcomingList";
        const long = "Junioren " + "Lang ".repeat(12);
        const row = id => ({ match: {id, startAt:"2026-12-23T12:00:00Z", home:long+id, away:"Gegner "+id, homeAway:"AWAY", operational:{},visibility:{}}, assessment:{status:"READY",actions:[]} });
        window.requests = [];
        window.fetch = async (url, options) => {
          if (url !== "/api/matchcenter/bulk-wochenplan-visibility") throw new Error("unexpected request");
          window.requests.push(JSON.parse(options.body));
          return await new Promise(resolve => {window.finish = () => resolve({ok:true,json:async()=>({updated:1})})});
        };
        function Fixture() {
          const [filter, setFilter] = useState("AB");
          const [manage, setManage] = useState(true);
          const rows = filter.split("").map(row);
          const groups = rows.length ? [{monthParam:"2026-12",label:"Dezember",dayGroups:[{dayKey:"2026-12-23",rows}]}] : [];
          return <main>
            <label>Testfilter <select aria-label="Testfilter" value={filter} onChange={e=>setFilter(e.target.value)}>
              <option>AB</option><option>BC</option><option value="">Leer</option>
            </select></label>
            <button onClick={()=>setManage(v=>!v)}>Testrolle {manage ? "Leser" : "Manager"}</button>
            <Upcoming monthGroups={groups} locale="de-CH" timezone="Europe/Zurich" canManage={manage} />
          </main>;
        }
        createRoot(document.getElementById("root")).render(<Fixture />);
      `,
    },
    plugins: [{
      name: "selection-fixture",
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, args =>
          Object.hasOwn(mocks, args.path) ? {path: args.path, namespace: "fixture"} : undefined);
        builder.onLoad({ filter: /.*/, namespace: "fixture" }, args =>
          ({contents: mocks[args.path], loader: "tsx", resolveDir: folder}));
      },
    }],
  });
  const base = ["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part + ".css"), "utf8")).join("\n");
  const compiler = await compile(base);
  const sources = ["SpieleManagementUpcomingList.tsx", "SpieleManagementMatchRow.tsx"].map(name =>
    readFileSync(resolve(folder, name), "utf8")).concat(readFileSync("components/ui/SwitchToggle.tsx", "utf8")).join(" ");
  const globals=readFileSync("app/globals.css","utf8");
  const sharedSwitch=globals.slice(globals.indexOf('/* Canonical shared switch;'));
  expect(sharedSwitch).toContain('data-sce-switch-track');
  const css = compiler.build(sources.split(/[\s"'<>\x60]+/));
  const browser = await chromium.launch({executablePath});
  try {
    const page = await browser.newPage({locale: "de-CH", hasTouch: true, reducedMotion: "reduce"});
    page.setDefaultTimeout(5000);
    const failures: string[] = [];
    page.on("pageerror", error => failures.push(error.message));
    await page.route("**/*", route => {failures.push(route.request().url()); return route.abort();});
    await page.setContent('<!doctype html><html lang="de"><body><div id="root"></div></body></html>');
    await page.addStyleTag({content: css + sharedSwitch + " body {padding:12px; --sce-color-text-muted:#52647a;--sce-color-accent-primary:#a3501a; --border:#e2e5e9;--surface:#fff;--surface-2:#f1f5f9;--text-2:#18304a;--muted:#52647a;--sce-primary:#a3501a;color:#18304a;} main{max-width:1160px;margin:auto;} .fca-button-secondary{padding:6px 10px;border:1px solid #e2e5e9;border-radius:12px}"} );
    await page.addScriptTag({content: bundle.outputFiles[0]!.text});
    await page.getByTestId("matchcenter-bulk-toggle").press("Enter");
    await page.getByTestId("matchcenter-bulk-select-all").press("Enter");
    expect(await page.getByRole("checkbox").count()).toBe(0);
    expect(await page.getByTestId("spiele-select-A").getAttribute("role")).toBe("switch");
    expect(await page.getByRole("switch").count()).toBe(2);
    for (const width of [320,390,768,1180,1600,2560,3440,5120]) {
      await page.setViewportSize({width,height:900});
      const sizes = await page.evaluate(() => ({
        fits: document.documentElement.scrollWidth <= innerWidth,
        targetHeights: Array.from(document.querySelectorAll("[data-testid^=matchcenter-bulk-] button,button[data-testid^=matchcenter-bulk-],button[data-testid^=spiele-select-]")).map(el=>el.getBoundingClientRect().height),
        tracks: Array.from(document.querySelectorAll('[data-testid^=spiele-select-] [data-sce-switch-track]')).map(el=>[el.getBoundingClientRect().width,el.getBoundingClientRect().height]),
      }));
      expect(sizes.fits, String(width)).toBe(true);
      expect(sizes.targetHeights.every(h=>h>=44), String(width)).toBe(true);
      expect(sizes.tracks, String(width)).toEqual([[40,22],[40,22]]);
    }
    await page.setViewportSize({width:768,height:900});
    await page.evaluate(()=>{document.body.style.zoom="2"});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.evaluate(()=>{document.body.style.zoom="1"});
    await page.setViewportSize({width:320,height:900});
    await page.getByLabel("Testfilter").selectOption("BC");
    await page.getByText("1 von 2 in dieser Ansicht ausgewählt").waitFor();
    expect(await page.getByTestId("spiele-select-B").isChecked()).toBe(true);
    expect(await page.getByTestId("spiele-select-C").isChecked()).toBe(false);
    await page.getByLabel("Testfilter").selectOption("AB");
    expect(await page.getByTestId("spiele-select-A").isChecked()).toBe(false);
    expect(await page.getByTestId("spiele-select-B").isChecked()).toBe(true);
    await page.getByLabel("Testfilter").selectOption("BC");
    // Read-only transition drops the draft; restoring manage must not rearm it.
    await page.getByRole("button",{name:"Testrolle Leser"}).click();
    expect(await page.getByRole("checkbox").count()).toBe(0);
    expect(await page.getByRole("switch").count()).toBe(0);
    expect(await page.getByTestId("matchcenter-bulk-toggle").count()).toBe(0);
    await page.getByRole("button",{name:"Testrolle Manager"}).click();
    await page.getByTestId("matchcenter-bulk-toggle").press("Enter");
    expect(await page.getByRole("checkbox").count()).toBe(0);
    expect(await page.getByRole("switch",{checked:true}).count()).toBe(0);
    // Empty scope offers no select-all or batch action.
    await page.getByLabel("Testfilter").selectOption("");
    expect(await page.getByTestId("matchcenter-bulk-select-all").isDisabled()).toBe(true);
    expect(await page.getByTestId("matchcenter-bulk-enable").count()).toBe(0);
    await page.getByLabel("Testfilter").selectOption("AB");
    await page.getByTestId("matchcenter-bulk-select-all").press("Enter");
    await page.getByLabel("Testfilter").selectOption("BC");
    await page.getByTestId("matchcenter-bulk-enable").press("Enter");
    expect(await page.getByTestId("spiele-select-B").isDisabled()).toBe(true);
    expect(await page.getByTestId("spiele-select-C").isDisabled()).toBe(true);
    expect(await page.getByTestId("matchcenter-bulk-disable").isDisabled()).toBe(true);
    expect(await page.evaluate(()=> (window as unknown as {requests: unknown[]}).requests)).toEqual([{eventIds:["B"],wochenplanVisible:true}]);
    await page.evaluate(()=> (window as unknown as {finish:()=>void}).finish());
    await page.getByTestId("matchcenter-bulk-toggle").waitFor();
    expect(failures).toEqual([]);
  } finally { await browser.close(); }
}, 30000);
