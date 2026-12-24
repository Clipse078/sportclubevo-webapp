import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EventsPage from "@/app/(admin)/dashboard/events/page";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";

const auth = vi.hoisted(() => ({
  gate: vi.fn(),
  tenant: vi.fn(),
  resolve: vi.fn(),
  events: vi.fn(),
  seasons: vi.fn(),
}));

vi.mock("@/lib/permissions/require-any-permission", () => ({ requireAnyPermission: auth.gate }));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({ getRequestEffectivePermissions: auth.resolve }));
vi.mock("@/lib/tenants/active-tenant", () => ({ requireActiveTenantId: auth.tenant }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { event: { groupBy: auth.events } } }));
vi.mock("@/lib/teams/queries", () => ({
  getAvailableTeamSeasons: auth.seasons,
}));
vi.mock("@/components/admin/planning/PlanningActivitiesPageFrame", () => ({
  PlanningActivitiesPageFrame: ({ primaryAction, children }: { primaryAction?: ReactNode; children: ReactNode }) =>
    <main>{primaryAction}{children}</main>,
}));

vi.mock("@/components/icons/domain-sce-icon-components", () => ({
  TournamentSceIcon: () => null, TrainingSceIcon: () => null,
}));
vi.mock("next/link", () => ({ default: "a" }));

describe("Events overview action scope", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.gate.mockResolvedValue({ user: { id: "actor", effectiveUserId: "subject" } });
    auth.tenant.mockResolvedValue("A");
    auth.seasons.mockResolvedValue([
      {id:"a",key:"current",isActive:true,name:"Current"},
      {id:"b",key:"other",isActive:false,name:"Other"},
    ]);
    auth.events.mockResolvedValue([
      {type:"MATCH",seasonId:"a",_count:{_all:1}},
      {type:"MATCH",seasonId:"b",_count:{_all:305}},
    ]);
  });

  it.each([
    { tenant: [P.EVENTS_VIEW], platform: [], create: 0, imports: 0 },
    { tenant: [P.EVENTS_VIEW, P.EVENTS_IMPORT], platform: [], create: 0, imports: 1 },
    { tenant: [P.EVENTS_MANAGE], platform: [], create: 4, imports: 1 },
    { tenant: [], platform: [P.EVENTS_MANAGE], create: 4, imports: 1 },
  ])("uses tenant $tenant and platform $platform", async ({ tenant, platform, create, imports }) => {
    auth.resolve.mockResolvedValue({ platform, tenant });
    const html = renderToStaticMarkup(await EventsPage({}));
    expect(auth.gate).toHaveBeenCalledWith([P.EVENTS_VIEW, P.EVENTS_MANAGE]);
    expect(auth.resolve).toHaveBeenCalledWith("subject", "A");
    expect(auth.events).toHaveBeenCalledExactlyOnceWith({
      by:["seasonId","type"],_count:{_all:true},
      where:{tenantId:"A",OR:[{teamId:null},{team:{tenantId:"A"}}],seasonId:{not:null}},
    });
    expect(html.match(/href="[^"]+\/new"/g) ?? []).toHaveLength(create);
    expect(html.match(/href="\/dashboard\/events\/import"/g) ?? []).toHaveLength(imports);
    expect(html.match(/sce-count-badge">1</g) ?? []).toHaveLength(1);
  });

  it("recomputes controls for the selected tenant", async () => {
    auth.resolve.mockImplementation(async (_: string, tenant: string) => ({
      platform: [], tenant: [tenant === "A" ? P.EVENTS_MANAGE : P.EVENTS_VIEW],
    }));
    expect(renderToStaticMarkup(await EventsPage({}))).toContain("/matches/new");
    auth.tenant.mockResolvedValue("B");
    expect(renderToStaticMarkup(await EventsPage({}))).not.toContain("/matches/new");
    expect(auth.events).toHaveBeenLastCalledWith(expect.objectContaining({
      where:{tenantId:"B",OR:[{teamId:null},{team:{tenantId:"B"}}],seasonId:{not:null}},
    }));
  });

  it("keeps prior seasons separate and falls back for an unknown season",async()=>{
    auth.resolve.mockResolvedValue({tenant:[P.EVENTS_VIEW],platform:[]});
    const render=async(season:string)=>renderToStaticMarkup(await EventsPage({searchParams:Promise.resolve({season})}));
    const other=await render("other");
    expect(other).toContain("305 Events");
    expect(other).toContain('sce-count-badge">305<');
    const fallback=await render("unknown");
    expect(fallback).toContain("1 Event");
    expect(fallback).not.toContain("305 Events");
  });

  it("accounts for holidays without incorrectly adding them to the four action cards",async()=>{
    auth.resolve.mockResolvedValue({tenant:[P.EVENTS_VIEW],platform:[]});
    auth.events.mockResolvedValue([
      {type:"TRAINING",seasonId:"a",_count:{_all:9999}},
      {type:"VACATION_PERIOD",seasonId:"a",_count:{_all:2}},
      {type:"MATCH",seasonId:null,_count:{_all:25}},
    ]);
    const html=renderToStaticMarkup(await EventsPage({}));
    expect(html).toContain("10001 Events · davon 2 Ferienzeiträume");
    expect(html).toContain('sce-count-badge">9999<');
    expect(html).not.toContain('sce-count-badge">2<');
  });

  it("shows an empty season selector and zero counts without a season",async()=>{
    auth.resolve.mockResolvedValue({tenant:[P.EVENTS_VIEW],platform:[]});
    auth.seasons.mockResolvedValue([]);
    const html=renderToStaticMarkup(await EventsPage({}));
    expect(html).toContain("Keine Saison verfügbar");
    expect(html.match(/sce-count-badge">0</g)).toHaveLength(4);
  });

  it("does not query events when the route gate rejects access", async () => {
    auth.gate.mockRejectedValueOnce(new Error("denied"));
    await expect(EventsPage({})).rejects.toThrow("denied");
    expect(auth.events).not.toHaveBeenCalled();
    expect(auth.resolve).not.toHaveBeenCalled();
  });
});

const browserTest = it.skipIf(process.env.GITHUB_WORKFLOW !== "SCE Design System governance" &&
  !process.env.SCE_TEST_CHROMIUM_EXECUTABLE);

browserTest("Events overview keeps the active season and authorized controls operable on narrow and wide screens",async()=>{
  const { chromium } = await import("playwright");
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const { compile } = await import("tailwindcss");
  const source = (path:string) => readFileSync(resolve(path),"utf8");
  const compiler = await compile(["theme","preflight","utilities"].map(name=>
    source("node_modules/tailwindcss/"+name+".css")).join("\n"));
  const classes = source("app/(admin)/dashboard/events/page.tsx")+" "+source("components/admin/shared/SeasonContextSelector.tsx");
  const globals = source("app/globals.css");
  const shared = ["fca-pill-year","fca-button-primary","fca-button-secondary","sce-count-badge",
    "sce-detail-section","sce-detail-section-header","sce-detail-section-body"].map(name=>{
    const index = globals.indexOf("."+name+" {");
    expect(index).toBeGreaterThan(-1);
    return globals.slice(index,globals.indexOf("}",index)+1);
  }).join("\n");
  const css = compiler.build(classes.split(/[\s"'\x60]+/))+"\n"+shared+
    "\n:root{--foreground:#18304a;--text-2:#52606f;--muted:#52606f;--surface:#fff;--surface-2:#f8f6f3;--border:#c8d1dc;--sce-primary:#925024}body{color:var(--foreground);padding:16px}";
  const browser=await chromium.launch({executablePath:process.env.SCE_TEST_CHROMIUM_EXECUTABLE||chromium.executablePath(),headless:true});
  try{
    const page=await browser.newPage({locale:"de-CH",viewport:{width:320,height:850},reducedMotion:"reduce"});
    await page.route("**/*",r=>r.abort());
    auth.gate.mockResolvedValue({user:{id:"manager",effectiveUserId:"delegate"}});
    auth.tenant.mockResolvedValue("A");
    auth.seasons.mockResolvedValue([
      {id:"a",key:"current",isActive:true,name:"Saison 26/27"},
      {id:"b",key:"next + test",isActive:false,name:"Saison"+"Lang".repeat(32)},
    ]);
    auth.events.mockResolvedValue([{type:"MATCH",seasonId:"a",_count:{_all:10001}}]);
    for(const manager of [false,true]){
      auth.resolve.mockResolvedValue({tenant:[manager?P.EVENTS_MANAGE:P.EVENTS_VIEW],platform:[]});
      const html=renderToStaticMarkup(await EventsPage({}));
      await page.setContent('<!doctype html><html lang="de" data-sce-theme="white"><body>'+html+"</body></html>");
      await page.addStyleTag({content:css});
      expect(await page.locator("a").count()).toBe(manager?7:2);
      expect(await page.getByRole("link",{name:"Erstellen · Matches"}).count()).toBe(manager?1:0);
      expect(await page.locator('a[aria-current="true"]').innerText()).toBe("Saison 26/27");
      expect(await page.getByTestId("season-option-next + test").getAttribute("href")).toBe("/dashboard/events?season=next%20%2B%20test");
      expect(await page.locator(".sce-count-badge").first().textContent()).toBe("10001");
      const minimum = await page.locator(".sce-detail-section-body span").evaluateAll(badges => {
        // Chromium resolves palette tokens to oklch. Let it convert each
        // computed foreground and background to sRGB before comparing.
        const context=document.createElement("canvas").getContext("2d")!;
        const luminance=(color:string)=>{
          context.clearRect(0,0,1,1);
          context.fillStyle=color;
          context.fillRect(0,0,1,1);
          const pixel=context.getImageData(0,0,1,1).data;
          if(pixel[3]!==255) throw new Error("Expected an opaque source badge");
          const values=Array.from(pixel.slice(0,3),value=>value/255)
            .map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4));
          return values[0]!*.2126+values[1]!*.7152+values[2]!*.0722;
        };
        return badges.reduce((min,el)=>{
          const style=getComputedStyle(el);
          const a=luminance(style.color), b=luminance(style.backgroundColor);
          return Math.min(min,(Math.max(a,b)+.05)/(Math.min(a,b)+.05));
        },badges.length ? 21 : 0);
      });
      expect(minimum).toBeGreaterThanOrEqual(4.5);
      const tile = page.locator(".sce-detail-section-header .shrink-0").first();
      const image = () => tile.evaluate(el => getComputedStyle(el).backgroundImage);
      expect(await image()).toContain("linear-gradient");
      await page.evaluate(() => document.documentElement.dataset.sceTheme = "dark");
      expect(await image()).toBe("none");
      await page.evaluate(() => document.documentElement.dataset.sceTheme = "white");
      for(const width of [320,390,768,1180,1600,2560,3440,5120]){
        await page.setViewportSize({width,height:850});
        expect(await page.evaluate(()=>document.documentElement.scrollWidth),String(width)).toBeLessThanOrEqual(width+1);
        expect(await page.locator("a").evaluateAll(links=>links.every(link=>
          link.getBoundingClientRect().height>=44 && link.scrollWidth<=link.clientWidth+1))).toBe(true);
      }
      await page.setViewportSize({width:768,height:850});
      await page.evaluate(()=>document.body.style.zoom="2");
      expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(769);
      await page.emulateMedia({forcedColors:"active"});
      expect(await image()).toBe("none");
      await page.getByTestId("season-option-current").focus();
      await page.keyboard.press("Tab");
      expect(await page.getByTestId("season-option-next + test").evaluate(el=>
        document.activeElement===el && getComputedStyle(el).outlineStyle!=="none")).toBe(true);
      await page.emulateMedia({forcedColors:"none"});
    }
  }finally{await browser.close()}
},45000);
