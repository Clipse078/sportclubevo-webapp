// SCE first-six release lab. Uses only the existing disposable authenticated
// CI fixture. Same built baseline/candidate, dataset, browser and runner;
// alternating fresh processes and contexts, with no routable external network.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { resolve } from "node:path";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as adminEmail } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

type Journey = "memberships" | "tariffs" | "teams";
type Mode = "baseline" | "candidate";
type Device = { name: string; width: number; height: number; mobile: boolean };
type Samples = Record<string, number[]>;
type Vitals = { lcp: number; cls: number; events: number[]; longTasks: number[] };
type PerfWindow = Window & { __firstSixVitals?: Vitals; __firstSixLcpObserver?: PerformanceObserver };
type MetricSummary = { n: number; median: number; p75: number; p95: number; max: number };
type Evidence = { samples: Samples; errors: string[]; summary?: Record<string, MetricSummary> };

const journey = process.env.SCE_FIRST_SIX_JOURNEY as Journey;
const password = process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
const candidateDir = process.cwd();
const baselineDir = resolve(process.env.SCE_FIRST_SIX_BASELINE_DIR || ".sce-perf-baseline");
const baselineSha = process.env.SCE_FIRST_SIX_BASELINE_SHA;
const candidateSha = process.env.SCE_FIRST_SIX_CANDIDATE_SHA;
const base = "http://127.0.0.1:3000";
const output = ".tmp/first-six-performance";
const devices: Device[] = [
  { name: "desktop", width: 1440, height: 900, mobile: false },
  { name: "constrained-phone", width: 390, height: 844, mobile: true },
  { name: "ultrawide", width: 3440, height: 1000, mobile: false },
];
assert(["memberships", "tariffs", "teams"].includes(journey));
assert(password && baselineSha && candidateSha && /^[a-f0-9]{40}$/.test(baselineSha) && /^[a-f0-9]{40}$/.test(candidateSha));
assert(process.env.CI === "true" && process.env.APP_ENV === "local");
assertVerificationMutationAuthorized();
const url = assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL, url);
assert.equal(process.env.DIRECT_URL, url);
const pool = new Pool({ connectionString: url });
// Read only aggregates from the separate maintenance database of the same
// guarded disposable service. This observer's queries have a different dbid.
const statsUrl = new URL(url);
assert.equal(statsUrl.hostname,"127.0.0.1");
const statsDatabase=statsUrl.pathname.slice(1);
assert.equal(statsDatabase,"sce_ds2_07g_verification");
statsUrl.pathname="/postgres";
const statsPool=new Pool({connectionString:statsUrl.toString(),max:1,connectionTimeoutMillis:5000});
type SqlStats={calls:string;rows:string;execMs:number;dealloc:string;reset:string};
async function sqlStats():Promise<SqlStats>{
  const result=await statsPool.query<SqlStats>(`
    SELECT COALESCE(sum(calls),0)::text AS calls,
      COALESCE(sum(rows),0)::text AS rows,
      COALESCE(sum(total_exec_time),0)::float8 AS "execMs",
      (SELECT dealloc::text FROM pg_stat_statements_info) AS dealloc,
      (SELECT stats_reset::text FROM pg_stat_statements_info) AS reset
    FROM pg_stat_statements
    WHERE dbid=(SELECT oid FROM pg_database WHERE datname=$1)
      AND userid=(SELECT oid FROM pg_roles WHERE rolname=current_user)
      AND toplevel`,[statsDatabase]);
  assert.equal(result.rowCount,1);
  return result.rows[0];
}
async function recordSql(samples:Samples,prefix:string,before:SqlStats){
  const after=await sqlStats();
  assert.equal(after.dealloc,before.dealloc,"Statement statistics evicted during sample");
  assert.equal(after.reset,before.reset,"Statement statistics reset during sample");
  record(samples,prefix+"-db-statements",Number(BigInt(after.calls)-BigInt(before.calls)));
  record(samples,prefix+"-db-rows",Number(BigInt(after.rows)-BigInt(before.rows)));
  record(samples,prefix+"-db-exec-ms",after.execMs-before.execMs);
}
const db = new PrismaClient({ adapter: new PrismaPg(pool) });
const categoryIds: string[] = [];
const key = "first-six-" + journey;
const teamSeason = "team-qa-current";
const firstUnit = "First Six Benchmark Unit 01";
const account = journey === "tariffs" ? "membership-qa-reader@example.test" : adminEmail;
const path = journey === "memberships" ? "/dashboard/org-units?view=mitgliedschaftstypen"
  : journey === "tariffs" ? "/dashboard/finance?work=fees" : "/dashboard/teams/register";
let auth: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;
const record = (samples: Samples, metric: string, value: number) => {
  assert(Number.isFinite(value) && value >= 0, "Invalid sample: " + metric);
  (samples[metric] ??= []).push(value);
};
const fmt = new Intl.NumberFormat("de-CH");

async function seed() {
  if (journey === "memberships" || journey === "tariffs") {
    if (journey === "memberships") {
      const category = await db.membershipCategory.create({ data: { tenantId, name: "First Six Benchmark Members", normalizedName: "first six benchmark members", colorHex: "#335588", legacyType: "ACTIVE_MEMBER" } });
      categoryIds.push(category.id);
    } else {
      for (const name of ["Typ A", "Typ B", "Typ C"]) {
        const row = await db.membershipCategory.findFirstOrThrow({ where: { tenantId, name } });
        categoryIds.push(row.id);
      }
    }
    const persons = Array.from({ length: 1000 }, (_, i) => ({ id: key + "-person-" + i, tenantId, firstName: "Synthetic", lastName: "Benchmark " + i, isActive: true }));
    await db.person.createMany({ data: persons });
    await db.personMembership.createMany({ data: persons.flatMap(({ id }, i) => {
      const row = { tenantId, personId: id, membershipType: "ACTIVE_MEMBER" as const, status: "ACTIVE" as const, startsAt: new Date("2026-07-01") };
      return journey === "memberships"
        ? [{ ...row, ...(i % 5 === 0 ? {} : { categoryId: categoryIds[0] }) }]
        : [{ ...row, categoryId: categoryIds[0] }, { ...row, categoryId: categoryIds[1] }];
    }) });
  } else {
    const units = Array.from({ length: 20 }, (_, i) => ({ id: key + "-unit-" + i, tenantId, key: key + "-unit-" + i, name: "First Six Benchmark Unit " + String(i + 1).padStart(2, "0") }));
    await db.orgUnit.createMany({ data: units });
    const teams = Array.from({ length: 50 }, (_, i) => ({ id: key + "-team-" + i, tenantId, slug: key + "-team-" + i, name: "First Six Benchmark Team " + i, category: "AKTIVE" as const, ageGroup: "Aktive", websiteVisible: false, infoboardVisible: false }));
    await db.team.createMany({ data: teams });
    await db.teamSeason.createMany({ data: teams.map(({ id, name }) => ({ id: id + "-season", teamId: id, seasonId: teamSeason, displayName: name, status: "ACTIVE" as const, websiteVisible: false, infoboardVisible: false })) });
    await db.teamSeasonOrgUnit.createMany({ data: teams.map(({ id }, i) => ({ tenantId, teamSeasonId: id + "-season", orgUnitId: units[i % units.length].id, isPrimary: true })) });
  }
  return {
    syntheticPersons: await db.person.count({ where: { tenantId } }),
    memberships: await db.personMembership.count({ where: { tenantId } }),
    categories: await db.membershipCategory.count({ where: { tenantId } }),
    teams: await db.team.count({ where: { tenantId } }),
    organisationUnits: await db.orgUnit.count({ where: { tenantId } }),
  };
}
function portReady() {
  return new Promise<boolean>(done => {
    const socket = createConnection({ host: "127.0.0.1", port: 3000 });
    const finish = (ready: boolean) => { socket.destroy(); done(ready); };
    socket.setTimeout(250, () => finish(false));
    socket.once("error", () => finish(false));
    socket.once("connect", () => finish(true));
  });
}
async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>(done => {
    const timer = setTimeout(() => { child.kill("SIGKILL"); done(); }, 3000);
    child.once("exit", () => { clearTimeout(timer); done(); });
    child.kill("SIGTERM");
  });
}
async function withServer<T>(mode: Mode, task: (startupMs: number) => Promise<T>, profile?:string): Promise<T> {
  assert(!await portReady(), "Benchmark port already occupied");
  const cwd = mode === "baseline" ? baselineDir : candidateDir;
  const start = performance.now();
  const profileFlags=profile?["--cpu-prof","--cpu-prof-dir="+resolve(output),"--cpu-prof-name="+profile,"--import",resolve("scripts/stage/first-six-cold-module-profile.mjs")]:[];
  const child = spawn(process.execPath, [...profileFlags,resolve(cwd, "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", "3000"], { cwd, stdio: "ignore", env: profile?{...process.env,SCE_FIRST_SIX_MODULE_PROFILE:resolve(output,profile+".modules.json")}:process.env });
  let failure: Error | undefined;
  child.once("error", error => { failure = error; });
  try {
    const deadline = Date.now() + 30000;
    while (!await portReady()) {
      if (failure) throw failure;
      assert(child.exitCode === null && Date.now() < deadline, "Server startup failed: " + mode);
      await new Promise(done => setTimeout(done, 100));
    }
    return await task(performance.now() - start);
  } finally { await stop(child); }
}
async function authenticate(browser: Browser) {
  await withServer("candidate", async () => {
    const context = await browser.newContext();
    try {
      const csrf = await context.request.get(base + "/api/auth/csrf"); assert(csrf.ok());
      const login = await context.request.post(base + "/api/auth/callback/credentials", { form: { csrfToken: (await csrf.json()).csrfToken, email: account, password: password!, json: "true" } });
      assert(login.ok());
      const session = await context.request.get(base + "/api/auth/session"); assert(session.ok());
      const user = (await session.json()).user;
      assert.equal(user.email, account); assert.equal(user.activeTenantId, tenantId);
      auth = await context.storageState();
    } finally { await context.close(); }
  });
}
async function open(browser: Browser, device: Device) {
  assert(auth);
  const context = await browser.newContext({ storageState: auth, locale: "de-CH", timezoneId: "Europe/Zurich", viewport: { width: device.width, height: device.height }, hasTouch: device.mobile, isMobile: device.mobile, deviceScaleFactor: device.mobile ? 2 : 1 });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.addInitScript(() => {
    const metrics: Vitals = { lcp: 0, cls: 0, events: [], longTasks: [] };
    (window as PerfWindow).__firstSixVitals = metrics;
    for (const type of ["largest-contentful-paint", "layout-shift", "event", "longtask"]) {
      try {
        const observer = new PerformanceObserver(list => {
          for (const entry of list.getEntries()) {
            if (type === "largest-contentful-paint") metrics.lcp = entry.startTime;
            if (type === "layout-shift") {
              const shift = entry as PerformanceEntry & { hadRecentInput: boolean; value: number };
              if (!shift.hadRecentInput) metrics.cls += shift.value;
            }
            if (type === "event" && (entry as PerformanceEntry & { interactionId?: number }).interactionId) metrics.events.push(entry.duration);
            if (type === "longtask") metrics.longTasks.push(entry.duration);
          }
        });
        observer.observe({ type, buffered: true, ...(type === "event" ? { durationThreshold: 16 } : {}) });
        if (type === "largest-contentful-paint") (window as PerfWindow).__firstSixLcpObserver = observer;
      } catch { /* unavailable measurements are not scored */ }
    }
  });
  if (device.mobile) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 60, downloadThroughput: 200000, uploadThroughput: 93750, connectionType: "cellular4g" });
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
  return { context, page };
}
function target(page: Page) {
  if (journey === "memberships") return page.getByRole("searchbox", { name: "Mitgliedschaftstyp suchen" });
  if (journey === "tariffs") return page.locator("details > summary").filter({ hasText: /^Mitgliedschaftstypen und Tarife prüfen$/ });
  return page.getByRole("heading", { name:"Team registrieren",exact:true });
}
async function ready(page: Page, mode: Mode) {
  await target(page).waitFor({ state: "visible" });
  if(journey==="teams") {
    // Heading paint alone is not a usable registration form.
    const select=page.getByLabel("Saison *",{exact:true});
    await select.waitFor({state:"visible"});
    await select.locator('option[value="team-qa-current"]').waitFor({state:"attached"});
    if(mode==="candidate")await page.locator("form[data-sce-team-registration-hydrated=true]").waitFor();
  }
  assert.equal(new URL(page.url()).pathname, new URL(base + path).pathname);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Horizontal page overflow: " + journey);
}
async function navMetrics(page: Page, samples: Samples, prefix: string) {
  await page.waitForTimeout(600);
  // Observe a genuine buffered paint if the browser has not reported one yet.
  // Absent samples remain missing/HOLD; never synthesize a timing.
  await page.waitForFunction(() => ((window as PerfWindow).__firstSixVitals?.lcp ?? 0) > 0, undefined, { timeout: 3500, polling: 100 }).catch(() => undefined);
  const observed = await page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    const vitals = (window as PerfWindow).__firstSixVitals;
    for (const entry of (window as PerfWindow).__firstSixLcpObserver?.takeRecords() ?? []) if (vitals) vitals.lcp = entry.startTime;
    return { vitals, visible: document.visibilityState === "visible", fcp: performance.getEntriesByName("first-contentful-paint","paint")[0]?.startTime ?? 0, ttfb: nav.responseStart - nav.requestStart,
      requests: 1 + resources.length, transfer: nav.transferSize + resources.reduce((sum, entry) => sum + entry.transferSize, 0),
      documentBytes: nav.transferSize, responseEnd: nav.responseEnd, navigationTtfb: nav.responseStart,
      domReady: nav.domContentLoadedEventEnd, decodedDocumentBytes: nav.decodedBodySize,
      cacheHits: resources.filter(entry => entry.transferSize === 0 && entry.decodedBodySize > 0).length,
      jsBytes: resources.filter(entry => entry.initiatorType === "script" || /\.js(\?|$)/.test(entry.name)).reduce((sum, entry) => sum + entry.transferSize, 0) };
  });
  if (observed.vitals?.lcp) record(samples, prefix + "-lcp", observed.vitals.lcp);
  else {
    record(samples,prefix+"-lcp-missing",1);
    if(!observed.visible)record(samples,prefix+"-lcp-missing-hidden",1);
    if(observed.fcp)record(samples,prefix+"-lcp-missing-fcp",observed.fcp);
  }
  if (observed.vitals) record(samples, prefix + "-cls", observed.vitals.cls);
  for (const [metric, value] of Object.entries({ ttfb: observed.ttfb, requests: observed.requests, transfer: observed.transfer, cacheHits: observed.cacheHits, jsBytes: observed.jsBytes, documentBytes: observed.documentBytes, responseEnd: observed.responseEnd, navigationTtfb: observed.navigationTtfb, domReady: observed.domReady, decodedDocumentBytes: observed.decodedDocumentBytes })) record(samples, prefix + "-" + metric, value);
}
async function visit(page: Page, mode: Mode, samples: Samples, prefix: string, reload = false) {
  const before=await sqlStats();
  await page.bringToFront();
  const start = performance.now();
  if (reload) await page.reload({ waitUntil: "domcontentloaded" }); else await page.goto(base + path, { waitUntil: "domcontentloaded" });
  await ready(page, mode);
  record(samples, prefix + "-usable", performance.now() - start);
  await recordSql(samples,prefix,before);
  await navMetrics(page, samples, prefix);
}
async function press(locator: Locator, device: Device) {
  if (device.mobile) await locator.tap(); else await locator.click();
}
async function interaction(page: Page, mode: Mode, device: Device, samples: Samples) {
  if (journey === "memberships") {
    const search = target(page);
    let start = performance.now(); await search.fill("First Six Benchmark Members");
    await page.getByRole("button", { name: "First Six Benchmark Members bearbeiten" }).waitFor();
    record(samples, "search-usable", performance.now() - start);
    await search.clear();
    const review = page.getByRole("region", { name: "Mitgliedschaftsbestand prüfen" });
    start = performance.now();
    const [response] = await Promise.all([
      page.waitForResponse(response => response.url().includes("/api/membership-categories?review=legacy") && response.request().method() === "GET", { timeout: 15000 }),
      press(review.getByRole("button", { name: "Bestand prüfen" }), device),
    ]);
    assert(response.ok());
    record(samples, "review-api", performance.now() - start);
    const payload = await response.json();
    assert(payload.review.rows.reduce((sum: number, row: { current: number }) => sum + row.current, 0) >= 1000, "Missing representative legacy rows");
    await review.getByRole("status").filter({ hasText: "Aktive Mitgliedschaften am" }).waitFor();
    record(samples, "review-usable", performance.now() - start);
    // CR043 aggregate filtering is now available in the newly deployed STAGE
    // baseline as well as the extended candidate. Require comparable evidence.
    const filter = review.getByRole("button", { name: /Ohne Typ ·/ });
    start = performance.now(); await press(filter, device);
    await review.getByRole("button", { name: /Ohne Typ ·/, pressed: true }).waitFor();
    record(samples, "review-filter-usable", performance.now() - start);
    if (mode === "candidate") assert.equal(await review.getByRole("checkbox").count(), 0);
  } else if (journey === "tariffs") {
    const summary = target(page); const panel = summary.locator("..");
    await summary.scrollIntoViewIfNeeded();
    let start = performance.now();
    if (device.mobile) await summary.tap(); else { await summary.focus(); await summary.press("Enter"); }
    await panel.getByLabel("Stichtag", { exact: true }).waitFor();
    record(samples, "disclosure-usable", performance.now() - start);
    await panel.getByLabel("Stichtag", { exact: true }).fill("2026-12-30");
    await panel.getByRole("combobox").nth(0).selectOption(categoryIds[0]);
    await panel.getByRole("combobox").nth(1).selectOption("Beitrag A");
    await press(panel.getByRole("button", { name: "Zuordnung hinzufügen" }), device);
    await panel.getByRole("combobox").nth(2).selectOption(categoryIds[1]);
    await panel.getByRole("combobox").nth(3).selectOption("Beitrag B");
    start = performance.now();
    await press(panel.getByRole("button", { name: "Vorschau berechnen" }), device);
    const result = panel.getByRole("region", { name: "Tarifvorschau" });
    await result.getByText(/Person(?:en)? in der Auswahl/).waitFor();
    const resultText = await result.getByText(/Person(?:en)? in der Auswahl/).textContent();
    assert(resultText?.includes(fmt.format(1001)) || resultText?.includes("1001"), "Expected 1001 distinct synthetic persons, not 2000 memberships");
    record(samples, "preview-usable", performance.now() - start);
    if (mode === "candidate") assert.equal(await panel.getByRole("checkbox").count(), 0);
  } else {
    const startApi = performance.now();
    const api = await page.request.get(base + "/api/teams/register-eligible-data"); assert(api.ok());
    record(samples, "eligibility-api", performance.now() - startApi);
    const selector = page.getByLabel("Saison *",{exact:true}); await selector.waitFor();
    await selector.selectOption("team-qa-future");
    let start = performance.now();
    await selector.selectOption(teamSeason);
    const choice=page.getByLabel("Organisationseinheit hinzufügen",{exact:true});
    const option=choice.locator('option[value="'+key+'-unit-0"]');
    await choice.waitFor({state:"visible"});
    await option.waitFor({state:"attached"});
    const unitId=await option.getAttribute("value");assert(unitId);assert((await option.textContent())?.startsWith(firstUnit));
    record(samples,"season-usable",performance.now()-start);
    start=performance.now();await choice.selectOption(unitId);
    const selected=page.getByRole("listitem").filter({hasText:firstUnit});
    await selected.waitFor({state:"visible"});assert.match(await selected.innerText(),/Hauptorganisationseinheit/);
    assert.equal(await option.count(),0);
    record(samples,"organisation-selection",performance.now()-start);
    if(mode==="candidate")assert.equal(await page.getByRole("checkbox").count(),0);
    const status=page.getByRole("switch",{name:"Team-Saison aktivieren",exact:true});
    const website=page.getByRole("switch",{name:"Website sichtbar",exact:true});
    start=performance.now();await press(status,device);await press(website,device);
    const confirm=page.getByRole(mode==="candidate"?"switch":"button",{name:"Vorschau bestätigen",exact:true});
    await confirm.waitFor({state:"visible"});
    assert(await website.isChecked());assert(await confirm.isEnabled());
    record(samples,"publication-review-usable",performance.now()-start);

  }
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Post-interaction horizontal overflow");
  // Event Timing is a laboratory interaction proxy, never field INP.
  const vitals = await page.evaluate(() => (window as PerfWindow).__firstSixVitals);
  for (const value of vitals?.events ?? []) record(samples, "event-timing-proxy", value);
  for (const value of vitals?.longTasks ?? []) record(samples, "page-long-task", value);
}
async function scroll(page: Page, samples: Samples) {
  const observations = await page.evaluate<{ frames: number[]; distance: number; longTasks: number[] }>(String.raw`(async () => {
    const frames=[];const tasks=[];const distance=Math.max(0,document.documentElement.scrollHeight-innerHeight);
    if(!distance)return {frames,distance,longTasks:tasks};
    let observer;try{observer=new PerformanceObserver(list=>tasks.push(...list.getEntries().map(e=>e.duration)));observer.observe({type:"longtask"});}catch{}
    // rAF timestamps use the frame timeline, which can precede performance.now()
    // for the first callback. Measure every real consecutive frame interval.
    await new Promise(done=>{let prev=null,end=null;function step(now){if(prev!==null)frames.push(now-prev);else end=now+5000;prev=now;window.scrollTo(0,(Math.sin(now/450)+1)/2*distance);if(now<end)requestAnimationFrame(step);else done();}requestAnimationFrame(step);});
    window.scrollTo(0,0);observer?.disconnect();return {frames,distance,longTasks:tasks};
  })()`);
  for (const ms of observations.frames) record(samples, "scroll-frame", ms);
  for (const ms of observations.longTasks) record(samples, "scroll-long-task", ms);
  record(samples, "scroll-distance", observations.distance);
}
const summarize = (values: number[]): MetricSummary => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)];
  return { n: sorted.length, median: at(.5), p75: at(.75), p95: at(.95), max: sorted[sorted.length - 1] };
};
async function runRound(browser: Browser, device: Device, mode: Mode, round: number, evidence: Evidence) {
  await withServer(mode, async startupMs => {
    record(evidence.samples, "server-process-ready", startupMs);
    const cold = await open(browser, device);
    try { await visit(cold.page, mode, evidence.samples, "cold-server"); } finally { await cold.context.close(); }
    const warm = await open(browser, device);
    try {
      await visit(warm.page, mode, evidence.samples, "cold-browser");
      for (let sample = 0; sample < 6; sample++) {
        await visit(warm.page, mode, evidence.samples, "warm", true);
        try {
          const before=await sqlStats();
          await interaction(warm.page, mode, device, evidence.samples);
          await recordSql(evidence.samples,"interaction",before);
        }
        catch (error) {
          evidence.errors.push("round " + round + " sample " + sample + ": " + String(error));
          await warm.page.screenshot({ path: output + "/" + journey + "-" + mode + "-" + device.name + "-failure.png", fullPage: true }).catch(() => {});
          if (mode === "candidate") throw error;
          // Preserve failed baseline observations instead of inventing timings.
        }
        if (sample === 5 && round === 4) await scroll(warm.page, evidence.samples);
      }
      await warm.page.screenshot({ path: output + "/" + journey + "-" + mode + "-" + device.name + ".png", fullPage: true });
    } finally { await warm.context.close(); }
  });
}
const commonBudgets: Record<string, { budget: number; percentile: "p75" | "p95"; minimum: number }> = {
  "cold-server-lcp": { budget: 2500, percentile: "p75", minimum: 5 },
  "cold-browser-lcp": { budget: 2500, percentile: "p75", minimum: 5 },
  "warm-lcp": { budget: 1000, percentile: "p75", minimum: 30 },
  "cold-server-usable": { budget: 2000, percentile: "p95", minimum: 5 },
  "cold-browser-usable": { budget: 2000, percentile: "p95", minimum: 5 },
  "cold-server-cls": { budget: .05, percentile: "p75", minimum: 5 },
  "cold-browser-cls": { budget: .05, percentile: "p75", minimum: 5 },
  "warm-usable": { budget: 2000, percentile: "p95", minimum: 30 },
  "warm-ttfb": { budget: 300, percentile: "p75", minimum: 30 },
  "warm-cls": { budget: .05, percentile: "p75", minimum: 30 },
};
const actions = journey === "memberships" ? ["search-usable", "review-api", "review-usable", "review-filter-usable"]
  : journey === "tariffs" ? ["disclosure-usable", "preview-usable"] : ["eligibility-api", "season-usable", "organisation-selection", "publication-review-usable"];
function evaluate(results: Record<string, Record<Mode, Evidence>>) {
  const checks: unknown[] = []; const holds: string[] = [];
  for (const [device, modes] of Object.entries(results)) {
    const rules = { ...commonBudgets };
    for (const metric of actions) rules[metric] = { budget: metric.endsWith("-api") ? 1000 : metric === "search-usable" ? 500 : 1000, percentile: metric === "search-usable" ? "p95" : "p75", minimum: 30 };
    for (const [metric, rule] of Object.entries(rules)) {
      const c = modes.candidate.summary?.[metric]; const b = modes.baseline.summary?.[metric];
      if (!c || c.n < rule.minimum) { holds.push(device + " " + metric + ": missing candidate samples"); continue; }
      const value = c[rule.percentile], ratio = value / rule.budget;
      const score = ratio <= .8 ? 10 : ratio <= .9 ? 9.5 : ratio <= 1 ? 9 : ratio <= 1.1 ? 8 : 7;
      const delta = b && b.n >= rule.minimum && b[rule.percentile] > 0 ? (value / b[rule.percentile] - 1) * 100 : null;
      checks.push({ device, metric, ...rule, baseline: b ?? null, candidate: c, score, deltaPercent: delta });
      if (score < 9.5) holds.push(device + " " + metric + ": " + score + "/10");
      if (delta !== null && delta > 10) holds.push(device + " " + metric + ": >10% comparable baseline regression; investigate");
      if ((!b || b.n < rule.minimum)) holds.push(device + " " + metric + ": baseline incomplete");
    }
    // Counts are real aggregate top-level statements in the isolated database
    // during each ready/action window, including normal app side requests.
    // No invented absolute threshold: missing or >10% relative count increases
    // remain HOLD for review; concurrency and query-level attribution are separate.
    for(const [prefix,minimum] of [["cold-server",5],["cold-browser",5],["warm",30],["interaction",30]] as const){
      const metric=prefix+"-db-statements";
      const c=modes.candidate.summary?.[metric],b=modes.baseline.summary?.[metric];
      if(!c||!b||c.n<minimum||b.n<minimum){holds.push(device+" "+metric+": missing comparable SQL counts");continue;}
      const delta=b.p75>0?(c.p75/b.p75-1)*100:null;
      checks.push({device,metric,percentile:"p75",candidate:c,baseline:b,deltaPercent:delta});
      if((delta!==null&&delta>10)||(b.p75===0&&c.p75>0))holds.push(device+" "+metric+": >10% comparative statement-count increase; investigate");
    }
    const scrollFrames = modes.candidate.summary?.["scroll-frame"];
    const scrollDistance = modes.candidate.summary?.["scroll-distance"]?.max ?? 0;
    if (scrollDistance > 0) {
      if (!scrollFrames || scrollFrames.n < 100) holds.push(device + ": missing 5-second populated scroll frame sample");
      else {
        checks.push({ device, metric: "scroll-frame", budget: 20, percentile: "p95", candidate: scrollFrames, baseline: modes.baseline.summary?.["scroll-frame"] ?? null });
        if (scrollFrames.p95 > 18 || scrollFrames.max > 100) holds.push(device + ": scrolling frame budget below 9.5 or >100 ms stall");
      }
      if ((modes.candidate.summary?.["scroll-long-task"]?.max ?? 0) > 50) holds.push(device + ": >50 ms main-thread task during scroll");
    }
    const proxy = modes.candidate.summary?.["event-timing-proxy"];
    if (proxy) {
      checks.push({ device, metric: "event-timing-proxy", budget: 200, percentile: "p75", candidate: proxy, baseline: modes.baseline.summary?.["event-timing-proxy"] ?? null });
      if (proxy.p75 > 180) holds.push(device + ": event timing proxy below 9.5");
    }
    for (const mode of ["baseline", "candidate"] as const) if (modes[mode].errors.length) holds.push(device + " " + mode + ": " + modes[mode].errors.length + " failed observations");
  }
  return { checks, holds, unverified: ["field INP/CWV, independent visual feedback-to-paint timing and hosted cold starts", "physical device/compositor and accessibility review", "query-level attribution and server concurrency under physical load", "30 comparable ordinary write confirmations", "real target screenshot comparison and independent UI/UX/workflow/overall ratings", "320px narrow and customer-theme review"] };
}
/** The build's client-reference manifest associates a JS resource with client
 * boundary modules that reference it. This is not a per-module byte estimate.
 * Read the generated manifest as JSON (never execute its JavaScript wrapper).
 * Report only normalized repository/package paths, never host paths or data. */
type StaticResource = { path: string; transfer: number; decoded: number };
function clientReferenceInventory(mode: Mode, resources: readonly StaticResource[]) {
  const root = mode === "baseline" ? baselineDir : candidateDir;
  const segment = journey === "memberships" ? "org-units" : journey === "tariffs" ? "finance" : "teams/register";
  const manifestPath = resolve(root, ".next/server/app/(admin)/dashboard", segment, "page_client-reference-manifest.js");
  try {
    const text = readFileSync(manifestPath, "utf8");
    const start = text.indexOf("=", text.indexOf("__RSC_MANIFEST["));
    const assigned = start >= 0 ? text.slice(start + 1) : "";
    const begin=assigned.indexOf("{"); let end=-1,depth=0,quoted=false,escaped=false;
    for(let index=begin;index>=0&&index<assigned.length;index++){
      const ch=assigned[index];
      if(quoted){if(escaped)escaped=false;else if(ch==="\\")escaped=true;else if(ch==='"')quoted=false;continue;}
      if(ch==='"')quoted=true;else if(ch==="{")depth++;else if(ch==="}"&&--depth===0){end=index+1;break;}
    }
    const serialized=begin>=0&&end>begin?assigned.slice(begin,end):"";
    const manifest = JSON.parse(serialized) as { clientModules?: Record<string, { chunks?: string[] }> };
    if (!manifest.clientModules) return { status: "unavailable", reason: "no client module map" };
    const normalized = (key: string) => {
      const path = key.replaceAll("\\", "/");
      const packagePath = path.lastIndexOf("/node_modules/");
      if (packagePath >= 0) return "node_modules/" + path.slice(packagePath + 14).split(" ")[0];
      const project = path.indexOf("[project]/");
      if (project >= 0) return path.slice(project + 10).split(" ")[0];
      if (path.startsWith(root + "/")) return path.slice(root.length + 1).split(" ")[0];
      if (/^(app|components|lib|hooks|i18n)\//.test(path)) return path.split(" ")[0];
      return null;
    };
    const entries = Object.entries(manifest.clientModules);
    return { status: "observed", moduleBoundaries: entries.length, chunks: resources.filter(resource => resource.path.endsWith(".js")).map(resource => {
      const name = resource.path.slice("/_next/".length);
      const modules = entries.filter(([,value]) => value.chunks?.some(chunk => chunk === name || chunk.endsWith("/"+name)))
        .map(([key]) => normalized(key)).filter((key):key is string => key!==null);
      const unique = [...new Set(modules)].sort();
      return { resource: resource.path, referencedClientBoundaries: unique.length, sample: unique.slice(0, 25) };
    }) };
  } catch { return { status: "unavailable", reason: "manifest format or path not recognized" }; }
}
/** Separate diagnostic process, never included in acceptance timings.  The
 * CPU profile has synthetic application code only; return package/frame time
 * totals, delete the raw profile and do not log request or SQL parameters. */
async function coldCpuProfile(browser:Browser,mode:Mode){
  const filename=journey+"-"+mode+".cpuprofile", file=resolve(output,filename), moduleFile=file+".modules.json";
  let staticResources:StaticResource[] = [];
  try {
    await withServer(mode,async()=>{
      const {page,context}=await open(browser,devices[0]);
      try {
        await visit(page,mode,{},"diagnostic");
        // Static asset paths only, without query strings or cookie/response data.
        staticResources=await page.evaluate(()=>performance.getEntriesByType("resource")
          .map(entry=>entry as PerformanceResourceTiming).filter(entry=>new URL(entry.name).origin===location.origin&&new URL(entry.name).pathname.startsWith("/_next/static/"))
          .map(entry=>({path:new URL(entry.name).pathname,transfer:entry.transferSize,decoded:entry.decodedBodySize})).sort((a,b)=>b.transfer-a.transfer).slice(0,20));
      } finally { await context.close(); }
    },filename);
    if(!existsSync(file))return {status:"unavailable"};
    const data=JSON.parse(readFileSync(file,"utf8")) as {nodes:Array<{id:number;callFrame:{url:string;functionName:string}}>;samples?:number[];timeDeltas?:number[]};
    const frames=new Map(data.nodes.map(n=>[n.id,n.callFrame]));
    const totals=new Map<string,number>();
    for(const [i,id] of (data.samples??[]).entries()){
      const frame=frames.get(id);if(!frame)continue;
      const raw=frame.url.replaceAll("\\\\","/");
      const path=raw.includes("/node_modules/")?"node_modules/"+raw.split("/node_modules/").at(-1):
        raw.includes("/.next/")?".next/"+raw.split("/.next/").at(-1):raw.startsWith("node:")?raw:"(runtime)";
      const key=path+" "+frame.functionName;
      totals.set(key,(totals.get(key)??0)+(data.timeDeltas?.[i]??0)/1000);
    }
    const moduleCompilation=existsSync(moduleFile)?JSON.parse(readFileSync(moduleFile,"utf8")):null;
    return {status:"observed",topFrames:[...totals.entries()].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([frame,ms])=>({frame,ms:Math.round(ms)})),moduleCompilation,staticResources,clientReferences:clientReferenceInventory(mode,staticResources)};
  }catch{return {status:"unavailable"};}finally{for(const path of [file,moduleFile])if(existsSync(path))unlinkSync(path);}
}
async function main() {
  mkdirSync(output, { recursive: true });
  const dataset = await seed();
  const browser = await chromium.launch({ headless: true, proxy: { server: "http://127.0.0.1:1", bypass: "127.0.0.1,localhost" }, args: ["--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1"] });
  const results: Record<string, Record<Mode, Evidence>> = {};
  function persist() {
    for (const modes of Object.values(results)) for (const value of Object.values(modes)) value.summary = Object.fromEntries(Object.entries(value.samples).map(([metric, samples]) => [metric, summarize(samples)]));
    const report = { journey, baselineSha, candidateSha, dataset, environment: "same isolated CI PostgreSQL, exact built revisions, headless Chromium " + browser.version() + ", 5 alternating fresh Node servers and fresh authenticated browser contexts, 30 warm reload/action samples per device; normal HTTP cache; no off-loopback browser traffic", mobile: "60ms latency, 1.6 Mbps down/.75 Mbps up, 4x CPU throttling", devices, results, disposition: "HOLD pending all applicable independent acceptance evidence", ...evaluate(results) };
    writeFileSync(output + "/" + journey + ".json", JSON.stringify(report, null, 2));
    return report;
  }
  try {
    await authenticate(browser);
    for (const device of devices) {
      results[device.name] = { baseline: { samples: {}, errors: [] }, candidate: { samples: {}, errors: [] } };
      for (let round = 0; round < 5; round++) {
        const order: Mode[] = round % 2 ? ["candidate", "baseline"] : ["baseline", "candidate"];
        for (const mode of order) {
          const evidence = results[device.name][mode];
          try { await runRound(browser, device, mode, round, evidence); }
          catch (error) { evidence.errors.push("round " + round + ": " + String(error)); if (mode === "candidate") throw error; }
          persist();
        }
      }
    }
    const report = persist();
    const diagnostics = Object.fromEntries(Object.entries(report.results).map(([device,modes]) => [device,
      Object.fromEntries(Object.entries(modes).map(([mode,evidence]) => [mode,
        Object.fromEntries(Object.entries(evidence.summary ?? {}).filter(([metric]) => /^(server-process-ready|cold-(server|browser)-(ttfb|navigationTtfb|transfer|jsBytes|requests|documentBytes|decodedDocumentBytes|responseEnd|domReady|cacheHits)|(cold-server|cold-browser|warm|interaction)-(db-statements|db-rows|db-exec-ms|lcp-missing|lcp-missing-hidden|lcp-missing-fcp))$/.test(metric)))
      ]))
    ]));
    console.log(JSON.stringify({ journey, dataset, checks: report.checks, holds: report.holds, unverified: report.unverified, diagnostics }));
    if(report.holds.some(hold=>hold.includes("cold-server"))) {
      const profiles={baseline:await coldCpuProfile(browser,"baseline"),candidate:await coldCpuProfile(browser,"candidate")};
      writeFileSync(output+"/"+journey+"-cold-cpu.json",JSON.stringify(profiles,null,2));
      console.log("SCE_COLD_CPU "+JSON.stringify(profiles));
    }
    // A lab completion cannot waive missing business, visual or independent
    // quality evidence. Required measured failures block the release CI.
    if (report.holds.length) process.exitCode = 1;
  } finally { persist(); await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { await db.$disconnect(); await pool.end(); await statsPool.end(); });
