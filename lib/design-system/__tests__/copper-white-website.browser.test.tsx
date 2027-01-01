import { existsSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { InboardCard } from "@/components/infoboard/v2/InboardCard";
import { resolve } from "node:path";
import TeamStandingsView from "@/components/admin/teams/standings/TeamStandingsView";
import { CmsStatCard } from "@/components/admin/cms/CmsStatCard";
import { CmsSectionCard } from "@/components/admin/cms/CmsSectionCard";
import { PublishingItemTable } from "@/components/admin/publishing/PublishingCenter";
import { ReviewQueueClient, APPROVAL_STATUS_LABELS } from "@/components/admin/homepage/ReviewQueueClient";
import type { PublishableItem } from "@/lib/publishing/editorial-types";
import DesignSystemPage from "@/app/(admin)/dashboard/website/design-system/page";
import { bundleStyles } from "./copper-white-fixture-css";

const selectedClub = vi.hoisted(() => ({ id:"b" }));
vi.mock("@/lib/permissions/require-any-permission", () => ({
  requireAnyPermission: async () => ({user:{
    activeTenantId:selectedClub.id, availableTenants:[{id:"a",key:"club-a"},{id:"b",key:"club-b"}],
  }}),
}));
vi.mock("@/lib/website/design-system-queries", () => ({
  getResolvedDesignSystem: async () => ({}), getRawDesignSystem: async () => null,
}));
vi.mock("@/components/admin/design-system/DesignSystemManager", () => ({default:() => null}));
vi.mock("@/components/admin/cms/WebsiteWorkspaceTabs", () => ({WebsiteWorkspaceTabs:() => null}));
vi.mock("next/navigation", () => ({useRouter:() => ({refresh:vi.fn()}), usePathname:() => "/dashboard/website/design-system"}));

const executablePath = [chromium.executablePath(), "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);

it("uses the current club key for both the design link and its description, omitting both without a matching club", async () => {
  try {
    selectedClub.id = "b";
    const active = renderToStaticMarkup(await DesignSystemPage());
    expect(active).toContain('href="/api/public/club-b/website/design-system"');
    expect(active).toContain("GET /api/public/club-b/website/design-system");
    expect(active).not.toContain("club-a");
    selectedClub.id = "unresolved";
    const unknown = renderToStaticMarkup(await DesignSystemPage());
    expect(unknown).not.toContain("/api/public/");
  } finally {
    selectedClub.id = "b";
  }
});

it.skipIf(!executablePath)("keeps website counts, long labels and locked features legible at six widths", async () => {
  const css = await bundleStyles();
  const html = renderToStaticMarkup(
    <main className="sce-warm-layout mx-auto max-w-5xl space-y-5 p-4" lang="de" data-sce-theme="white">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3">
        {["Seiten", "News", "Freigaben"].map((label, index) => (
          <CmsStatCard key={label} label={label} value={[128,32,4][index]!} alert={index === 2}
            href={"#metric-" + index} icon={<span aria-hidden>{index+1}</span>}
            iconColor="var(--sce-primary)" iconBg="var(--surface-2)"
            subLabel={index === 2 ? "Warten auf Freigabe" : "Im Vereinsauftritt"} />
        ))}
      </div>
      <CmsSectionCard accessibleFeatureKeys={new Set(["pages"])} section={{
        key:"content", label:"Inhalte", description:"Seiten und Beiträge der Vereinswebsite",
        features:[
          {key:"pages", label:"Seiten bearbeiten", description:"Öffentliche Seiten und Entwürfe", status:"available", href:"#pages"},
          {key:"review", label:"Veröffentlichungseinstellungen", description:"Redaktionelle Prüfung", status:"available", href:"#locked"},
        ],
      }} />
    </main>,
  );
  const browser = await chromium.launch({executablePath});
  try {
    const page = await browser.newPage({serviceWorkers:"block"});
    await page.route("**/*", route => route.abort());
    await page.setContent("<!doctype html>" + html);
    await page.addStyleTag({content:css});
    expect(await page.locator('a[href="#locked"]').count()).toBe(0);
    expect(await page.getByText("Kein Zugriff").isVisible()).toBe(true);
    expect(await page.getByRole("link").count()).toBe(4);
    expect(await page.getByText("Verfügbar", {exact:true}).count()).toBe(1);
    for (const width of [320,390,768,1024,1440,2560]) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
      expect(await page.locator("p, a, li, h3").evaluateAll(nodes =>
        nodes.every(node => node.scrollWidth <= node.clientWidth+2))).toBe(true);
      expect(await page.getByRole("link").evaluateAll(nodes =>
        nodes.every(node => node.getBoundingClientRect().height >= 44))).toBe(true);
      if ([390,1440].includes(width) && process.env.GITHUB_HEAD_REF === "design/copper-white-overnight") {
        mkdirSync("test-results/copper-white", {recursive:true});
        await page.screenshot({path:"test-results/copper-white/website-" + width + ".png", fullPage:true});
      }
    }
  } finally {
    await browser.close();
  }
}, 60000);

it.skipIf(!executablePath)("shows dates, long titles and only the permitted editorial controls on phone and desktop", async () => {
  const css = await bundleStyles();
  const date = "2026-12-21T08:00:00.000Z";
  const sample: PublishableItem = {
    id:"one", type:"news", title:"Juniorenturnier im Januar", slug:"turnierbericht".repeat(5), status:"IN_REVIEW",
    authorDisplay:"Alex Beispiel", updatedAt:date, publishedAt:null, scheduledAt:date, editHref:"#news",
  };
  const handleAction = vi.fn();
  const props = {
    items:[sample, {...sample, id:"two", type:"page" as const, title:"Vereinsprogramm".repeat(4), editHref:"#page"}],
    context:{approvedDataOnly:true,canManageNews:true,canManagePages:false},
    actionPending:null, handleAction,
  };
  const html = renderToStaticMarkup(
    <main className="sce-warm-layout mx-auto max-w-6xl space-y-4 p-4" lang="de" data-sce-theme="white">
      <section aria-label="Redaktion"><PublishingItemTable {...props} readOnly={false} /></section>
      <section aria-label="Ansicht"><PublishingItemTable {...props} readOnly /></section>
      <ReviewQueueClient approvalStatusLabels={APPROVAL_STATUS_LABELS} recentlyApproved={[]} queue={[{
        id:"one", tenantId:"synthetic", label:"Turnierankündigung", type:"news", sortOrder:1,
        isEnabled:true, config:{}, publishStatus:"DRAFT", approvalStatus:"IN_REVIEW", publishedAt:null,
        unpublishedAt:null, lastPublishedAt:null, scheduledPublishAt:null, reviewerUserId:null,
        reviewRequestedAt:date, reviewedAt:null, approvedAt:null, rejectedAt:null, approvalNote:null,
        approvedByUserId:null, rejectedByUserId:null, createdAt:date, updatedAt:date,
      }]} />
    </main>,
  );
  const browser = await chromium.launch({executablePath});
  try {
    const page = await browser.newPage({serviceWorkers:"block"});
    await page.route("**/*", route => route.abort());
    await page.setContent("<!doctype html>" + html);
    await page.addStyleTag({content:css});
    const editor = page.getByRole("region", {name:"Redaktion"});
    const reader = page.getByRole("region", {name:"Ansicht"});
    expect(await reader.getByRole("button").count()).toBe(0);
    expect(await editor.locator("tbody tr").last().getByRole("button").count()).toBe(0);
    expect(await editor.getByRole("button", {name:"Genehmigen & veröffentlichen · Juniorenturnier im Januar"}).count()).toBe(1);
    expect(await page.getByRole("button", {name:"Freigeben · Turnierankündigung"}).count()).toBe(1);
    for (const width of [320,390,768,1024,1440,2560]) {
      await page.setViewportSize({width,height:900});
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), "editorial width " + width).toBeLessThanOrEqual(width+1);
      expect(await editor.locator("tbody tr").first().evaluate(el => getComputedStyle(el).display))
        .toBe(width < 1024 ? "flex" : "table-row");
      expect(await editor.getByText(/Alex Beispiel/).first().isVisible()).toBe(true);
      const clipped = await page.locator("tbody td, tbody a, tbody p, tbody button").evaluateAll(nodes =>
        nodes.filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 2).map(el => el.tagName + el.textContent?.slice(0,20)));
      expect.soft(clipped, "publishing at " + width).toEqual([]);
      if ([320,1440].includes(width) && process.env.GITHUB_HEAD_REF === "design/copper-white-overnight") {
        mkdirSync("test-results/copper-white", {recursive:true});
        await page.screenshot({path:"test-results/copper-white/publishing-" + width + ".png", fullPage:true});
      }
    }
    expect(handleAction).not.toHaveBeenCalled();
  } finally {
    await browser.close();
  }
}, 60000);

const BOARD = {
  id: "board-1",
  tenantId: "synthetic",
  name: "LangerNameLangerNameLangerNameLangerNameLangerNameLangerName",
  slug: "synthetic-display-slug-0123456789",
  status: "DRAFT" as const,
  templateType: "TAGESUEBERSICHT",
  displayTheme: "DARK",
  headerSubtitleEnabled: true,
  headerSubtitleText: null,
  headerShowTime: true,
  headerShowDate: true,
  headerShowWeather: false,
  announcementEnabled: false,
  announcementText: null,
  announcementBgColor: null,
  announcementTextColor: null,
  layoutJson: null,
  anlageplanBackgroundUrl: null,
  anlageplanJson: null,
  sortOrder: 0,
  createdAt: new Date("2026-08-01"),
  updatedAt: new Date("2026-08-01"),
};

// Mount the real designer so ResizeObserver, CSS modules and edit/preview switches run.
async function designerBundle() {
  const { build } = await import("vite");
  const entry = resolve("synthetic-display.tsx");
  const result = await build({
    configFile:false, envFile:false, publicDir:false, logLevel:"error",
    resolve:{alias:{"@":resolve(".")}},
    esbuild:{jsx:"automatic",jsxDev:false},
    // No Node runtime or host paths are exposed to the synthetic browser.
    define:{
      __dirname:JSON.stringify("/synthetic"),
      __filename:JSON.stringify("/synthetic/display.js"),
      "process.env":JSON.stringify({NODE_ENV:"development"}),
      "process.env.NODE_ENV":JSON.stringify("development"),
    },
    plugins:[{
      name:"synthetic-display",
      resolveId(id) { if (id === entry) return entry; },
      load(id) {
        if (id === entry) return `
          import {createRoot} from "react-dom/client";
          import {useState} from "react";
          import {DisplayStudio} from "@/components/infoboard/studio/DisplayStudio";
          import surface from "@/components/infoboard/screen1/DisplayDesign.module.css";
          import {artwork,defaultDesign} from "@/lib/infoboard/display-design";
          function StudioDemo(){
            const [value,set]=useState();
            const logoUrl="data:image/svg+xml,"+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#064bb1"/><rect width="20" height="64" fill="#de1122"/></svg>');
            return <><DisplayStudio light={false} brand={{logoUrl}} value={value} onChange={set}/>
              {["dark","light"].map(mode=><div key={mode} className={surface.active} data-theme={mode}
                style={{"--board-art":artwork(value??defaultDesign,mode==="light"),"--footer-art":artwork(value??defaultDesign,mode==="light",true)}}>
                <header><div data-venue-ambient-layer="header">old</div>Club</header>
                <main><div data-testid="event-row">Training</div></main>
                <footer data-testid="announcement-bar">Message</footer>
              </div>)}</>;
          }
          const sample=document.getElementById("studio-demo");
          if(sample)createRoot(sample).render(<StudioDemo/>);
          import {InboardDesignerClient} from "@/components/infoboard/v2/designer/InboardDesignerClient";
          const root = document.getElementById("display-root");
          createRoot(root).render(<InboardDesignerClient board={${JSON.stringify(BOARD)}}
            tenantName="Beispielverein" onBoardChange={() => {throw Error("Unexpected save")}} />);
        `;
      },
    }],
    build:{
      write:false, cssCodeSplit:false,
      rollupOptions:{input:entry,output:{format:"iife",inlineDynamicImports:true}},
    },
  });
  const output = Array.isArray(result) ? result[0] : result;
  if (!("output" in output)) throw Error("No display output");
  const style = output.output.find(file => file.fileName.endsWith(".css"));
  const script = output.output.find(file => file.type === "chunk" && file.isEntry);
  if (style?.type !== "asset" || script?.type !== "chunk") throw Error("Missing display assets");
  return {css:typeof style.source === "string" ? style.source : new TextDecoder().decode(style.source), js:script.code};
}

it.skipIf(!executablePath)("fits a draft display and the designer without opening a real kiosk", async () => {
  const css = await bundleStyles();
  const designer = await designerBundle();
  const action = vi.fn();
  const html = renderToStaticMarkup(
    <main className="sce-warm-layout mx-auto max-w-7xl space-y-5 p-4" lang="de" data-sce-theme="white">
      <div className="max-w-sm">
        <InboardCard board={BOARD} onDuplicate={action} onToggleStatus={action} />
      </div>
      <div id="display-root" />
    </main>,
  );
  const browser = await chromium.launch({executablePath});
  try {
    const page = await browser.newPage({serviceWorkers:"block"});
    await page.route("**/*", route => route.abort());
    // next/image resolves root-relative branding against window.location.href.
    // Supply an intercepted document origin. All subrequests remain blocked.
    const fixtureURL = "https://designer.invalid/";
    await page.route(fixtureURL, route => route.fulfill({
      contentType:"text/html", body:"<!doctype html>" + html,
    }), {times:1});
    await page.goto(fixtureURL);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push((error.stack || error.message).slice(0,520)));
    await page.addStyleTag({content:css + "\n" + designer.css});
    await page.addScriptTag({content:designer.js});
    await page.getByTestId("mode-btn-preview").waitFor({timeout:5000}).catch(() => {
      throw Error(errors.join(", ") || "Designer did not mount");
    });
    const preview = page.getByTestId("infoboard-live-preview");
    expect((await preview.innerText()).toLowerCase()).toContain("beispielverein");
    await page.getByTestId("mode-btn-preview").click();
    expect(await page.getByTestId("mode-btn-preview").getAttribute("aria-pressed")).toBe("true");
    expect(await page.locator("iframe").count()).toBe(0);
    expect(await page.getByTestId("inboard-inactive-preview").isVisible()).toBe(true);
    for (const width of [320,390,768,1024,1440,2560]) {
      await page.setViewportSize({width,height:900});
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), "display width " + width)
        .toBeLessThanOrEqual(width+1);
      const palette = await page.getByTestId("widget-palette").boundingBox();
      const canvas = await page.getByTestId("inboard-preview-area").boundingBox();
      const settings = await page.getByTestId("widget-settings-panel").boundingBox();
      if (!palette || !canvas || !settings) throw Error("Missing designer region");
      if (width < 1024) expect(canvas.y).toBeGreaterThanOrEqual(palette.y + palette.height - 1);
      else expect(canvas.x).toBeGreaterThanOrEqual(palette.x + palette.width - 1);
      if (width < 1280) expect(settings.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
      else expect(settings.x).toBeGreaterThanOrEqual(canvas.x + canvas.width - 1);
      expect(canvas.width).toBeGreaterThan(250);
      await page.waitForFunction(() => {
        const frame = document.querySelector('[data-testid="infoboard-live-preview"]');
        const inner = frame?.firstElementChild?.getBoundingClientRect();
        if (!frame || !inner) return false;
        const screen = frame.querySelector('[data-testid="infoboard-screen1-root"]')?.getBoundingClientRect();
        return !!screen && Math.abs(frame.clientWidth - inner.width) <= 2 && Math.abs(frame.clientHeight - inner.height) <= 2
          && Math.abs(screen.width - inner.width) <= 2 && Math.abs(screen.height - inner.height) <= 2;
      }, undefined, {timeout:3000});
      expect(await page.locator("article h3, article code").evaluateAll(nodes =>
        nodes.every(node => node.scrollWidth <= node.clientWidth + 2))).toBe(true);
      if ([320,1440].includes(width) && process.env.GITHUB_HEAD_REF === "design/copper-white-overnight") {
        mkdirSync("test-results/copper-white", {recursive:true});
        await page.screenshot({path:"test-results/copper-white/inboard-" + width + ".png", fullPage:true});
      }
    }
    await page.getByTestId("mode-btn-edit").click();
    expect(await page.getByTestId("mode-btn-edit").getAttribute("aria-pressed")).toBe("true");
    expect(errors).toEqual([]);
    expect(action).not.toHaveBeenCalled();
  } finally {
    await browser.close();
  }
}, 60000);

it.skipIf(!executablePath)("keeps the standings record, exact points and long names available through tablet widths", async () => {
  const css = await bundleStyles();
  const row = {
    position:1, teamName:"Sportgemeinschaft".repeat(4), shortName:null, logoUrl:null, isCurrentTeam:true,
    played:4, won:2, drawn:1, lost:1, goalsFor:12, goalsAgainst:7, goalDifference:5, points:6, penaltyPoints:1,
  };
  const html = renderToStaticMarkup(
    <main lang="de" data-sce-theme="white" className="sce-warm-layout mx-auto max-w-5xl p-4">
      <TeamStandingsView hasProviderMapping standings={{
        competition:{name:"Junioren A",source:"STANDINGS"},
        rows:[row,{...row,position:2,teamName:"FC Beispiel",isCurrentTeam:false,points:0,penaltyPoints:null,
          won:0,drawn:0,lost:4,goalsFor:0,goalsAgainst:12,goalDifference:-12}],
      }} />
    </main>,
  );
  const browser = await chromium.launch({executablePath});
  try {
    const page = await browser.newPage({serviceWorkers:"block"});
    await page.route("**/*", route => route.abort());
    await page.setContent("<!doctype html>" + html);
    await page.addStyleTag({content:css});
    expect(await page.getByTestId("team-standings-points-2").innerText()).toBe("0");
    expect(await page.getByTestId("team-standings-penalty-1").innerText()).toContain("1 Strafpkt.");
    for (const width of [320,390,768,1024,1440,2560]) {
      await page.setViewportSize({width,height:900});
      expect(await page.getByTestId("team-standings-mobile-meta-1").isVisible()).toBe(width < 1024);
      expect(await page.locator('th[title="Siege"]').isVisible()).toBe(width >= 1024);
      expect(await page.getByTestId("team-standings-team-1").evaluate(el => el.scrollWidth <= el.clientWidth+1)).toBe(true);
      expect(await page.getByRole("region", {name:"Rangliste nach Team"}).evaluate(el => el.scrollWidth <= el.clientWidth+1)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width+1);
    }
  } finally {
    await browser.close();
  }
}, 60000);

it.skipIf(!executablePath)("samples a local crest and fits Display Studio at phone and desktop widths", async()=>{
  const css=await bundleStyles();
  const designer=await designerBundle();
  const browser=await chromium.launch({executablePath});
  try{
    const page=await browser.newPage({serviceWorkers:"block"});
    const url="https://studio.invalid/";
    await page.route("**/*",route=>route.request().url()===url?
      route.fulfill({contentType:"text/html",body:'<!doctype html><div hidden id="display-root"></div><div style="max-width:320px" id="studio-demo"></div>'}):route.abort());
    await page.goto(url);
    await page.addStyleTag({content:css+designer.css});
    await page.addScriptTag({content:designer.js});
    const demo=page.locator("#studio-demo");
    await demo.getByText("Brüel Wave",{exact:true}).click({timeout:5000});
    const surfaceState=()=>demo.locator("[data-theme]").evaluateAll(boards=>boards.map(board=>({
      blend:getComputedStyle(board.querySelector("header")!).backgroundBlendMode,
      size:getComputedStyle(board.querySelector("header")!).backgroundSize,
      header:getComputedStyle(board.querySelector("header")!).backgroundImage,
      footer:getComputedStyle(board.querySelector("footer")!).backgroundImage,
      layer:getComputedStyle(board.querySelector("[data-venue-ambient-layer]")!).display,
      card:getComputedStyle(board.querySelector("[data-testid=event-row]")!).backgroundColor,
      page:getComputedStyle(board).backgroundColor
    })));
    const wave=await surfaceState();
    expect(wave.map(b=>[b.page,b.card,b.layer])).toEqual([
      ["rgb(8, 21, 37)","rgb(16, 34, 56)","none"],
      ["rgb(237, 241, 245)","rgb(255, 255, 255)","none"]
    ]);
    await demo.getByRole("button",{name:"Silk"}).click();
    const stripe=await surfaceState();
    for(let i=0;i<2;i++){
      expect(wave[i].header).toContain("image/svg+xml");
      expect(stripe[i].header).toContain("image/svg+xml");
      expect(stripe[i].header).not.toBe(wave[i].header);
      expect(stripe[i].footer).not.toBe(wave[i].footer);
      expect(stripe[i].card).toBe(wave[i].card);
    }
    await demo.getByRole("button",{name:"Touchline",exact:true}).click();
    const photo=await surfaceState();
    expect(photo[0].blend).toContain("luminosity");
    expect(photo[1].size).toContain("cover");
    expect(photo[0].header).toContain("studio/0.jpg");
    expect(photo[1].footer).toContain("studio/0.jpg");
    await demo.getByText("Farben",{exact:true}).click();
    await demo.getByText("Aus Vereinslogo").click({timeout:5000});
    await demo.getByText(/Vorschlag aus dem Logo/).waitFor({timeout:5000});
    expect(await demo.locator('input[type="color"]').first().inputValue()).toBe("#064bb1");
    await demo.getByText("Designs",{exact:true}).click();
    await demo.getByText(/Weitere Designs/).click();
    await demo.getByRole("searchbox").fill("Tennis");
    expect(await demo.getByRole("button",{name:/Tennis/}).count()).toBe(6);
    for(const width of [320,390,1440]){
      await page.setViewportSize({width,height:850});
      expect(await demo.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
    }
  }finally{await browser.close();}
},60000);
