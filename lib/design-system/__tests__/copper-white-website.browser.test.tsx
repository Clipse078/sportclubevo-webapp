import { existsSync, mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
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
