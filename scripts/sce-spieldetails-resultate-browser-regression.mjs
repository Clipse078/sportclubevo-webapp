/**
 * SFV Spieldetails — authenticated Matchcenter + Team Resultate (real dashboard routes).
 *
 * Requires local disposable TEST_DATABASE_URL, AUTH_SECRET (or NEXTAUTH_SECRET), and production build.
 *
 * Run:
 *   SCE_SPIELDETAILS_BROWSER_REGRESSION=1 npm run spieldetails:resultate-browser-regression
 */
import { execSync, spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";
import {
  assertAuthenticatedWhiteEditionShell,
  captureFullViewportShellEvidence,
} from "./sce-white-edition-rendered-shell-assert.mjs";

const PORT = Number.parseInt(process.env.SCE_SPIELDETAILS_BROWSER_PORT ?? "3120", 10);
const BASE_URL =
  process.env.SCE_SPIELDETAILS_BROWSER_BASE_URL?.trim() || `http://127.0.0.1:${PORT}`;
const TEST_DB = process.env.TEST_DATABASE_URL?.trim();
const USE_EXTERNAL_SERVER = process.env.SCE_SPIELDETAILS_BROWSER_EXTERNAL_SERVER === "1";
const ARTIFACT_DIR = "/opt/cursor/artifacts";
const BROWSER_ARGS = ["--disable-dev-shm-usage", "--no-sandbox"];
const CORE_REGRESSION = process.env.SCE_SPIELDETAILS_BROWSER_CORE_REGRESSION !== "0";
const TRACE_PATH = `${ARTIFACT_DIR}/sce-spieldetails-resultate-browser-trace.zip`;
const FAILURE_DIAG_PATH = `${ARTIFACT_DIR}/sce-spieldetails-resultate-browser-failure.json`;

/** @type {import('playwright').BrowserContext | null} */
let activeContext = null;
/** @type {import('playwright').Page | null} */
let activePage = null;
let lastApiStatus = null;

function loadSpieldetailsMockPayloads() {
  const stdout = execSync(
    `npx tsx -e "import { buildSfvSpieldetailsFullMockPayload, buildSfvSpieldetailsPartialMockPayload, buildSfvSpieldetailsPartialEventsTimeoutMockPayload, buildSfvSpieldetailsEmptyMockPayload, buildSfvSpieldetailsUnavailableMockPayload } from './lib/matchcenter/__fixtures__/sfv-spieldetails-mock-payloads.ts'; console.log(JSON.stringify({ full: buildSfvSpieldetailsFullMockPayload(), partial: buildSfvSpieldetailsPartialMockPayload(), partialEventsTimeout: buildSfvSpieldetailsPartialEventsTimeoutMockPayload(), empty: buildSfvSpieldetailsEmptyMockPayload(), unavailable: buildSfvSpieldetailsUnavailableMockPayload() }));"`,
    { encoding: "utf8", cwd: process.cwd(), maxBuffer: 10 * 1024 * 1024 },
  );
  const line = stdout
    .trim()
    .split("\n")
    .filter((l) => l.startsWith("{"))
    .pop();
  return JSON.parse(line);
}

function parseFixtureStdout(stdout) {
  const line = stdout
    .trim()
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("{"))
    .pop();
  if (!line) throw new Error("Fixture did not print JSON on stdout");
  return JSON.parse(line);
}

function assertLocalTestDb(url) {
  if (!url) throw new Error("TEST_DATABASE_URL required (local disposable only)");
  const parsed = new URL(url);
  const host = parsed.hostname.toLowerCase();
  if (host !== "localhost" && host !== "127.0.0.1") {
    throw new Error("Refusing browser regression on non-local TEST_DATABASE_URL");
  }
}

async function assertActiveFixtureTenant(page, fixture) {
  const sessionRes = await page.request.get(`${BASE_URL}/api/auth/session`);
  if (!sessionRes.ok()) {
    throw new Error(`Session probe failed HTTP ${sessionRes.status()}`);
  }
  const session = await sessionRes.json();
  const activeTenantId = session?.user?.activeTenantId ?? null;
  if (activeTenantId !== fixture.tenantId) {
    throw new Error(
      `Session activeTenantId ${activeTenantId ?? "null"} does not match fixture tenant ${fixture.tenantId}`,
    );
  }
}

async function login(page, email, password) {
  const csrfResponse = await page.request.get(`${BASE_URL}/api/auth/csrf`);
  if (!csrfResponse.ok()) throw new Error(`CSRF load failed HTTP ${csrfResponse.status()}`);
  const { csrfToken } = await csrfResponse.json();
  const loginResponse = await page.request.post(`${BASE_URL}/api/auth/callback/credentials`, {
    form: { csrfToken, email, password, json: "true", callbackUrl: `${BASE_URL}/dashboard` },
  });
  if (!loginResponse.ok()) {
    throw new Error(`Login failed HTTP ${loginResponse.status()}`);
  }
  const payload = await loginResponse.json().catch(() => null);
  if (payload?.error) throw new Error(`Login rejected: ${payload.error}`);
  await page.goto(`${BASE_URL}/dashboard`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  if (page.url().includes("/login")) {
    throw new Error("Session cookie not established after credentials login");
  }
}

function startProductionServer(env) {
  return spawn("npm", ["run", "start", "--", "-H", "127.0.0.1", "-p", String(PORT)], {
    cwd: process.cwd(),
    env: { ...process.env, ...env, PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function releasePort(port) {
  try {
    execSync(`lsof -ti :${port} | xargs -r kill -9 2>/dev/null || true`, { stdio: "ignore" });
    execSync(`fuser -k ${port}/tcp 2>/dev/null || true`, { stdio: "ignore" });
  } catch {
    //
  }
}

async function waitForServer(timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/login`, { redirect: "manual" });
      if (res.status < 500) return;
    } catch {
      //
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server not ready at ${BASE_URL}`);
}

async function waitForDesignatedMatchcenterResultRow(page, eventId, resultateMonthParam) {
  const matchcenterUrl = `${BASE_URL}/dashboard/matchcenter?tab=RESULTATE&month=${encodeURIComponent(resultateMonthParam)}`;
  const link = page.getByTestId(`matchcenter-result-spieldetails-link-${eventId}`);
  const deadline = Date.now() + 180_000;
  let attempt = 0;
  while (Date.now() < deadline) {
    if ((await link.count()) > 0) {
      await link.first().scrollIntoViewIfNeeded({ timeout: 30_000 }).catch(() => {});
      return;
    }
    attempt += 1;
    await page.goto(matchcenterUrl, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await ensureMatchcenterResultateTab(page, resultateMonthParam);
    await page.waitForTimeout(Math.min(1500 + attempt * 500, 5000));
  }
  const linkIds = await page
    .locator('[data-testid^="matchcenter-result-spieldetails-link-"]')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-testid")));
  const rowIds = await page
    .locator('[data-testid^="matchcenter-result-row-"]')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-testid")));
  await page.screenshot({ path: `${ARTIFACT_DIR}/spieldetails-matchcenter-resultate-missing-link.png`, fullPage: true });
  throw new Error(
    `Designated matchcenter Spieldetails link for ${eventId} not found after reload attempts (rows=${rowIds.join(",") || "none"}, links=${linkIds.join(",") || "none"})`,
  );
}

async function ensureMatchcenterResultateTab(page, resultateMonthParam) {
  const monthParam = encodeURIComponent(resultateMonthParam);
  const targetUrl = `${BASE_URL}/dashboard/matchcenter?tab=RESULTATE&month=${monthParam}`;
  if (!page.url().includes("tab=RESULTATE") || !page.url().includes(`month=${monthParam}`)) {
    await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 120_000 });
  }
  await page.getByTestId("matchcenter-tab-resultate").waitFor({ state: "attached", timeout: 60_000 });
  await page.getByTestId("matchcenter-kpi-resultate").waitFor({ state: "attached", timeout: 90_000 });
}

async function mockSpieldetailsApi(page, payload, options = {}) {
  await page.unroute("**/api/matchcenter/**/sfv-spieldetails**").catch(() => {});
  await page.route("**/api/matchcenter/**/sfv-spieldetails**", async (route) => {
    const url = route.request().url();
    const eventsOnly = url.includes("sections=events");
  const delayMs = eventsOnly ? (options.eventsRetryDelayMs ?? 0) : (options.fullLoadDelayMs ?? 0);
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    let responsePayload = payload;
    if (eventsOnly && typeof options.eventsRetryPayload === "function") {
      responsePayload = options.eventsRetryPayload();
    } else if (eventsOnly && options.eventsRetryPayload) {
      responsePayload = options.eventsRetryPayload;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ payload: responsePayload }),
    });
  });
}

async function assertNoHorizontalOverflow(page, testId) {
  const hasOverflow = await page.getByTestId(testId).evaluate((node) => {
    return node.scrollWidth > node.clientWidth + 1;
  });
  if (hasOverflow) {
    throw new Error(`Horizontal overflow detected on [data-testid="${testId}"]`);
  }
}

const SPIELDETAILS_PAGE_PANEL = "sfv-spieldetails-page-panel";

async function readSpieldetailsDomState(page) {
  return page.evaluate(() => {
    const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
    const panel = byTestId("sfv-spieldetails-page-panel");
    const surface = byTestId("sfv-spieldetails-page");
    return {
      panelAttached: Boolean(panel),
      errorAttached: Boolean(byTestId("sfv-spieldetails-page-error")),
      accessDeniedAttached: Boolean(byTestId("sfv-spieldetails-access-denied")),
      loadingAttached: Boolean(byTestId("sfv-spieldetails-page-loading")),
      surfaceText: surface?.textContent?.trim().slice(0, 800) ?? null,
      documentTitle: document.title,
    };
  });
}

async function waitForSpieldetailsClientReady(page, timeoutMs = 90_000) {
  await page.getByTestId(SPIELDETAILS_PAGE_PANEL).waitFor({ state: "attached", timeout: timeoutMs });
  const denied = page.getByTestId("sfv-spieldetails-access-denied");
  if ((await denied.count()) > 0) {
    const visible = await denied.isVisible().catch(() => false);
    if (visible) {
      throw new Error("Spieldetails access-denied surface rendered");
    }
  }
  await page.waitForFunction(
    () => {
      const surface = document.querySelector('[data-testid="sfv-spieldetails-page"]');
      if (!surface) return false;
      const text = surface.textContent ?? "";
      if (text.includes("Spieldetails werden geladen")) return false;
      return text.trim().length > 0;
    },
    { timeout: timeoutMs },
  );
}

async function captureRegressionFailure(page, error, extra = {}) {
  const payload = {
    message: error?.message ?? String(error),
    finalUrl: page?.url?.() ?? null,
    apiStatus: lastApiStatus,
    dom: page ? await readSpieldetailsDomState(page).catch(() => null) : null,
    traceZip: TRACE_PATH,
    ...extra,
  };
  writeFileSync(FAILURE_DIAG_PATH, JSON.stringify(payload, null, 2));
  if (activeContext) {
    await activeContext.tracing.stop({ path: TRACE_PATH }).catch(() => {});
  }
  return payload;
}

async function assertResultRowHasNoConsumeDetailLink(page, fixture) {
  const link = page.getByTestId(`matchcenter-result-spieldetails-link-${fixture.eventId}`);
  await link.waitFor({ state: "attached", timeout: 90_000 });
  const card = page.getByTestId(`matchcenter-result-sce-match-${fixture.eventId}`);
  if ((await card.count()) === 0) return;
  const anchors = card.locator("a");
  if ((await anchors.count()) > 0) {
    throw new Error("Resultate SceMatchCard must not link to /dashboard/activity/event (consume 404 risk)");
  }
}

async function followLocalResultateLinkOnMatchcenter(page, eventId) {
  const row = page.getByTestId(`matchcenter-result-row-${eventId}`);
  await row.scrollIntoViewIfNeeded({ timeout: 60_000 });
  await row.waitFor({ state: "visible", timeout: 60_000 });
  const mode = await row.locator("[data-sfv-resultate-details-mode]").getAttribute("data-sfv-resultate-details-mode");
  if (mode !== "local-record") {
    throw new Error(`Expected local-record on matchcenter row ${eventId}, got ${mode ?? "null"}`);
  }
  const localLink = row.getByTestId(`matchcenter-result-spieldetails-link-${eventId}`);
  await localLink.waitFor({ state: "visible", timeout: 30_000 });
  const label = (await localLink.textContent())?.trim() ?? "";
  if (!label.includes("Resultat anzeigen")) {
    throw new Error(`Expected Resultat anzeigen for local-record row ${eventId}, got "${label}"`);
  }
  await localLink.click({ timeout: 30_000 });
  await page.waitForURL(/\/dashboard\/matchcenter\/[^/]+(\?|$)/, { timeout: 30_000 });
  if (page.url().includes("/spieldetails")) {
    throw new Error("Local-record navigation must not open /spieldetails");
  }
  await page.getByTestId("matchcenter-record-resultate-back").waitFor({ state: "visible", timeout: 15_000 });
  await page.getByTestId("matchcenter-record-resultate-back").click();
  await page.waitForURL(/tab=RESULTATE/, { timeout: 30_000 });
}

async function followLocalResultateLinkOnTeam(page, eventId) {
  const shell = page.getByTestId(`team-result-shell-${eventId}`);
  await shell.scrollIntoViewIfNeeded({ timeout: 60_000 });
  const mode = await shell.locator("[data-sfv-resultate-details-mode]").getAttribute("data-sfv-resultate-details-mode");
  if (mode !== "local-record") {
    throw new Error(`Expected local-record on team row ${eventId}, got ${mode ?? "null"}`);
  }
  const localLink = shell.getByTestId(`team-result-spieldetails-link-${eventId}`);
  const label = (await localLink.textContent())?.trim() ?? "";
  if (!label.includes("Resultat anzeigen")) {
    throw new Error(`Expected Resultat anzeigen for local-record team row ${eventId}, got "${label}"`);
  }
  await localLink.click({ timeout: 30_000 });
  await page.waitForURL(/\/dashboard\/matchcenter\/[^/]+(\?|$)/, { timeout: 30_000 });
  await page.getByTestId("matchcenter-record-resultate-back").click();
}

async function describeMissingResultateLink(page, eventId, surface) {
  const rowSelector =
    surface === "team"
      ? `[data-testid="team-result-shell-${eventId}"]`
      : `[data-testid="matchcenter-result-row-${eventId}"]`;
  const rowCount = await page.locator(rowSelector).count();
  const linkPrefix =
    surface === "team" ? "team-result-spieldetails-link-" : "matchcenter-result-spieldetails-link-";
  const linkIds = await page.locator(`[data-testid^="${linkPrefix}"]`).evaluateAll((nodes) =>
    nodes.map((node) => node.getAttribute("data-testid")),
  );
  return { rowCount, linkIds, rowSelector };
}

async function assertDesignatedSpieldetailsLinkVisible(page, { eventId, surface, linkTestId, rowTestId }) {
  const link = page.getByTestId(linkTestId);
  try {
    await link.waitFor({ state: "visible", timeout: 90_000 });
  } catch (error) {
    const detail = await describeMissingResultateLink(page, eventId, surface);
    throw new Error(
      `Designated Resultate link missing for event ${eventId} on ${surface} (rowCount=${detail.rowCount}, links=${detail.linkIds.join(",")})`,
      { cause: error },
    );
  }
  const mode = await link
    .locator("xpath=ancestor::*[@data-sfv-resultate-details-mode][1]")
    .getAttribute("data-sfv-resultate-details-mode");
  if (mode !== "sfv-spieldetails") {
    throw new Error(`Expected sfv-spieldetails mode for event ${eventId} on ${surface}, got ${mode ?? "null"}`);
  }
  const label = (await link.textContent())?.trim() ?? "";
  if (!label.includes("Spieldetails öffnen")) {
    throw new Error(`Expected Spieldetails öffnen for ${linkTestId}, got "${label}"`);
  }
  return link;
}

async function clickSpieldetailsLinkToDedicatedPage(
  page,
  { eventId, surface, linkTestId, rowTestId, screenshotPath },
) {
  const link = await assertDesignatedSpieldetailsLinkVisible(page, {
    eventId,
    surface,
    linkTestId,
    rowTestId,
  });
  await link.scrollIntoViewIfNeeded();
  const href = await link.getAttribute("href");
  if (!href?.includes("/spieldetails")) {
    throw new Error(`Expected /spieldetails href on ${linkTestId}, got ${href ?? "null"}`);
  }
  const apiResponsePromise = page
    .waitForResponse((r) => r.url().includes("/sfv-spieldetails") && r.request().method() === "GET", {
      timeout: 90_000,
    })
    .catch(() => null);
  await Promise.all([
    page.waitForURL(/\/dashboard\/matchcenter\/[^/]+\/spieldetails/, { timeout: 90_000 }),
    link.click({ timeout: 45_000 }),
  ]);
  const apiResponse = await apiResponsePromise;
  lastApiStatus = apiResponse?.status() ?? null;
  await waitForSpieldetailsClientReady(page);
  await page.locator('[data-testid="sfv-spieldetails-page-header-score"]').waitFor({
    state: "attached",
    timeout: 30_000,
  });
  if (screenshotPath) {
    await page.screenshot({ path: screenshotPath, fullPage: true });
  }
  return { finalUrl: page.url(), apiStatus: lastApiStatus, navigation: "link-click" };
}

async function assertDirectSpieldetailsNavigation(page, spieldetailsPagePath, screenshotPath) {
  const apiResponsePromise = page
    .waitForResponse((r) => r.url().includes("/sfv-spieldetails") && r.request().method() === "GET", {
      timeout: 90_000,
    })
    .catch(() => null);
  await page.goto(`${BASE_URL}${spieldetailsPagePath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  if (!/\/dashboard\/matchcenter\/[^/]+\/spieldetails/.test(page.url())) {
    throw new Error(`Direct navigation did not reach dedicated spieldetails page: ${page.url()}`);
  }
  const apiResponse = await apiResponsePromise;
  lastApiStatus = apiResponse?.status() ?? null;
  await waitForSpieldetailsClientReady(page);
  await page.locator('[data-testid="sfv-spieldetails-page-header-score"]').waitFor({
    state: "attached",
    timeout: 30_000,
  });
  if (screenshotPath) {
    await page.screenshot({ path: screenshotPath, fullPage: true });
  }
  return { finalUrl: page.url(), apiStatus: lastApiStatus, navigation: "direct-url" };
}

async function returnFromSpieldetailsPage(page, kind) {
  await page.getByTestId("sfv-spieldetails-page-back").click();
  if (kind === "matchcenter") {
    await page.waitForURL(/\/dashboard\/matchcenter\?.*tab=RESULTATE/, { timeout: 30_000 });
    return;
  }
  await page.waitForURL(/\/dashboard\/teams\/[^/]+\/resultate$/, { timeout: 30_000 });
}

async function exerciseMobileSpieldetailsPage(page, fixture, mockPayload) {
  await page.setViewportSize({ width: 360, height: 800 });
  await mockSpieldetailsApi(page, mockPayload);

  const matchcenterUrl = `${BASE_URL}/dashboard/matchcenter?tab=RESULTATE&month=${encodeURIComponent(fixture.resultateMonthParam)}`;
  await page.goto(matchcenterUrl, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await clickSpieldetailsLinkToDedicatedPage(page, {
    eventId: fixture.eventId,
    surface: "matchcenter",
    rowTestId: `matchcenter-result-row-${fixture.eventId}`,
    linkTestId: `matchcenter-result-spieldetails-link-${fixture.eventId}`,
    screenshotPath: `${ARTIFACT_DIR}/spieldetails-matchcenter-resultate-mobile-360.png`,
  });
  await assertNoHorizontalOverflow(page, SPIELDETAILS_PAGE_PANEL);
  const aufstellungTab = page
    .getByRole("tablist", { name: "Spieldetails Abschnitte" })
    .getByRole("tab", { name: "Aufstellung" });
  await aufstellungTab.evaluate((node) => node.click());
  await assertNoHorizontalOverflow(page, SPIELDETAILS_PAGE_PANEL);

  const teamListPath = `/dashboard/teams/${fixture.teamId}/resultate`;
  await page.goto(`${BASE_URL}${teamListPath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await clickSpieldetailsLinkToDedicatedPage(page, {
    eventId: fixture.eventId,
    surface: "team",
    rowTestId: `team-result-shell-${fixture.eventId}`,
    linkTestId: `team-result-spieldetails-link-${fixture.eventId}`,
    screenshotPath: `${ARTIFACT_DIR}/spieldetails-team-resultate-mobile-360.png`,
  });
  await assertNoHorizontalOverflow(page, SPIELDETAILS_PAGE_PANEL);

  await page.setViewportSize({ width: 1440, height: 900 });
}

async function main() {
  const sha = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();

  if (!process.env.SCE_SPIELDETAILS_BROWSER_REGRESSION?.trim()) {
    console.log(
      JSON.stringify({
        status: "SKIP",
        reason: "Set SCE_SPIELDETAILS_BROWSER_REGRESSION=1 to run authenticated route verification",
        testedSha: sha,
      }),
    );
    return;
  }

  assertLocalTestDb(TEST_DB);
  if (!process.env.AUTH_SECRET?.trim() && !process.env.NEXTAUTH_SECRET?.trim()) {
    throw new Error("AUTH_SECRET or NEXTAUTH_SECRET required for credentials login");
  }

  releasePort(PORT);

  const migrateEnv = {
    ...process.env,
    DATABASE_URL: TEST_DB,
    DIRECT_URL: TEST_DB,
    SCE_DATA_ENVIRONMENT: "LOCAL",
    SCE_OPERATION_AUTHORIZATION: "sce-spieldetails-resultate-browser-regression",
    NEXTAUTH_URL: BASE_URL,
    AUTH_URL: BASE_URL,
  };

  if (process.env.SCE_SPIELDETAILS_BROWSER_SKIP_BUILD !== "1") {
    execSync("npm run build", {
      stdio: "inherit",
      env: { ...migrateEnv, SCE_WHITE_EDITION: "1" },
    });
  }
  if (process.env.SCE_SPIELDETAILS_BROWSER_SKIP_MIGRATE !== "1") {
    execSync("npx prisma migrate deploy", { stdio: "inherit", env: migrateEnv });
  }

  const fixtureStdout = execSync("npx tsx scripts/sce-spieldetails-browser-fixture.ts", {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
    env: {
      ...migrateEnv,
      TEST_DATABASE_URL: TEST_DB,
      SCE_SPIELDETAILS_BROWSER_DETERMINISTIC: "1",
    },
  });
  const fixture = parseFixtureStdout(fixtureStdout);
  const mockPayloads = loadSpieldetailsMockPayloads();

  const serverEnv = {
    ...process.env,
    DATABASE_URL: TEST_DB,
    DIRECT_URL: TEST_DB,
    TEST_DATABASE_URL: TEST_DB,
    SCE_WHITE_EDITION: "1",
    NODE_ENV: "production",
    APP_ENV: "test",
    AUTH_SECRET: process.env.AUTH_SECRET,
    NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET,
    SCE_DATA_ENVIRONMENT: "LOCAL",
    NEXTAUTH_URL: BASE_URL,
    AUTH_URL: BASE_URL,
  };

  let serverChild = null;
  const serverLog = [];
  if (!USE_EXTERNAL_SERVER) {
    serverChild = startProductionServer(serverEnv);
    serverChild.stdout?.on("data", (c) => serverLog.push(String(c)));
    serverChild.stderr?.on("data", (c) => serverLog.push(String(c)));
    await waitForServer();
  }

  const browser = await chromium.launch({ headless: true, args: BROWSER_ARGS });

  try {
    activeContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await activeContext.tracing.start({ screenshots: true, snapshots: true, sources: true });
    const page = await activeContext.newPage();
    activePage = page;
    await login(page, fixture.email, fixture.browserCredential ?? fixture.password);
    await assertActiveFixtureTenant(page, fixture);

    const matchcenterUrl = `${BASE_URL}/dashboard/matchcenter?tab=RESULTATE&month=${encodeURIComponent(fixture.resultateMonthParam)}`;
    await page.goto(matchcenterUrl, { waitUntil: "domcontentloaded", timeout: 180_000 });
    await page.getByTestId("matchcenter-tab-resultate").waitFor({ state: "attached", timeout: 180_000 });
    await ensureMatchcenterResultateTab(page, fixture.resultateMonthParam);
    await mockSpieldetailsApi(page, mockPayloads.full);
    await assertAuthenticatedWhiteEditionShell(page, { label: "matchcenter-resultate" });
    await captureFullViewportShellEvidence(
      page,
      `${ARTIFACT_DIR}/spieldetails-matchcenter-resultate-shell.png`,
    );

    await waitForDesignatedMatchcenterResultRow(page, fixture.eventId, fixture.resultateMonthParam);

    const disclosureSection = page.locator('[data-sce-activity-card-layout="horizontal-full-width"]').first();
    await disclosureSection.waitFor({ state: "visible", timeout: 30_000 });

    const pitchCanvas = page.locator('[data-testid="sce-preview-matchcenter-result-row"]');
    if ((await pitchCanvas.count()) > 0) {
      throw new Error("Unexpected sce-preview pitch canvas on authenticated matchcenter route");
    }

    await assertResultRowHasNoConsumeDetailLink(page, fixture);

    const matchcenterLinkNav = await clickSpieldetailsLinkToDedicatedPage(page, {
      eventId: fixture.eventId,
      surface: "matchcenter",
      rowTestId: `matchcenter-result-row-${fixture.eventId}`,
      linkTestId: `matchcenter-result-spieldetails-link-${fixture.eventId}`,
      screenshotPath: `${ARTIFACT_DIR}/spieldetails-matchcenter-resultate-page-full.png`,
    });
    await returnFromSpieldetailsPage(page, "matchcenter");
    await page.screenshot({
      path: `${ARTIFACT_DIR}/spieldetails-matchcenter-resultate-link.png`,
      fullPage: false,
    });

    await ensureMatchcenterResultateTab(page, fixture.resultateMonthParam);
    const directNav = await assertDirectSpieldetailsNavigation(
      page,
      fixture.spieldetailsPagePath,
      `${ARTIFACT_DIR}/spieldetails-direct-navigation.png`,
    );

    const teamResultateUrl = `${BASE_URL}/dashboard/teams/${fixture.teamId}/resultate`;
    await page.goto(teamResultateUrl, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await assertAuthenticatedWhiteEditionShell(page, { label: "team-resultate" });
    await captureFullViewportShellEvidence(
      page,
      `${ARTIFACT_DIR}/spieldetails-team-resultate-shell.png`,
    );

    await mockSpieldetailsApi(page, mockPayloads.full);
    const teamLinkNav = await clickSpieldetailsLinkToDedicatedPage(page, {
      eventId: fixture.eventId,
      surface: "team",
      rowTestId: `team-result-shell-${fixture.eventId}`,
      linkTestId: `team-result-spieldetails-link-${fixture.eventId}`,
      screenshotPath: `${ARTIFACT_DIR}/spieldetails-team-resultate-page-full.png`,
    });
    await returnFromSpieldetailsPage(page, "team");

    let verlaufRetryTimingMs = null;
    await mockSpieldetailsApi(page, mockPayloads.partialEventsTimeout);
    await page.goto(`${BASE_URL}${fixture.spieldetailsPagePath}`, {
      waitUntil: "domcontentloaded",
      timeout: 120_000,
    });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    const retryTabs = page.getByRole("tablist", { name: "Spieldetails Abschnitte" });
    await retryTabs.getByRole("tab", { name: "Verlauf" }).click();
    await page.waitForSelector('[data-sfv-events-failure="SFV_TIMEOUT"]', { timeout: 15_000 });
    await mockSpieldetailsApi(page, mockPayloads.partialEventsTimeout, {
      eventsRetryDelayMs: 400,
      eventsRetryPayload: () => mockPayloads.full,
    });
    const retryClickAt = Date.now();
    await page.getByRole("button", { name: "Erneut versuchen" }).click();
    await page.waitForSelector('[data-testid="sfv-spieldetails-page-verlauf-retry-loading"]', {
      timeout: 5_000,
    });
    await page.waitForSelector("text=Heim Torschütze", { timeout: 15_000 });
    verlaufRetryTimingMs = Date.now() - retryClickAt;
    const verlaufSelected = await retryTabs.getByRole("tab", { name: "Verlauf" }).getAttribute("aria-selected");
    if (verlaufSelected !== "true") {
      throw new Error("Verlauf tab was not preserved after events retry");
    }
    await retryTabs.getByRole("tab", { name: "Aufstellung" }).click();
    await page.waitForSelector('[data-testid="sfv-spieldetails-page-aufstellung-home-desktop"]', {
      timeout: 15_000,
    });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/spieldetails-verlauf-retry-preserved-lineup.png`,
      fullPage: true,
    });

    if (!CORE_REGRESSION) {
    await mockSpieldetailsApi(page, mockPayloads.partial);
    await page.goto(`${BASE_URL}${fixture.spieldetailsPagePath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector("text=Einige SFV-Daten sind nicht verfügbar", { timeout: 15_000 });
    const partialMainTabs = page.getByRole("tablist", { name: "Spieldetails Abschnitte" });
    await partialMainTabs.getByRole("tab", { name: "Verlauf" }).click();
    await page.waitForSelector('[data-sfv-events-failure="SFV_FORBIDDEN"]', {
      timeout: 15_000,
    });
    await partialMainTabs.getByRole("tab", { name: "Aufstellung" }).click();
    await page.waitForSelector('[data-testid="sfv-spieldetails-page-aufstellung-home-desktop"]', {
      timeout: 15_000,
    });
    await page.waitForSelector('[data-testid="sfv-spieldetails-page-aufstellung-away-desktop"]', {
      timeout: 15_000,
    });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/spieldetails-matchcenter-resultate-partial.png`,
      fullPage: true,
    });

    await mockSpieldetailsApi(page, mockPayloads.empty);
    await page.goto(`${BASE_URL}${fixture.spieldetailsPagePath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector(`[data-testid="sfv-spieldetails-page-verlauf"]`, { timeout: 15_000 });
    await page.waitForSelector("text=Keine Spielereignisse erfasst.", { timeout: 15_000 });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/spieldetails-matchcenter-resultate-empty.png`,
      fullPage: true,
    });

    await page.unroute("**/api/matchcenter/**/sfv-spieldetails").catch(() => {});
    await page.route("**/api/matchcenter/**/sfv-spieldetails", async (route) => {
      await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "SFV down" }) });
    });
    await page.goto(`${BASE_URL}${fixture.spieldetailsPagePath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector(`[data-testid="sfv-spieldetails-page-error"]`, { timeout: 15_000 });
    await page.getByRole("button", { name: "Erneut versuchen" }).click();
    await page.waitForSelector(`[data-testid="sfv-spieldetails-page-error"]`, { timeout: 15_000 });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/spieldetails-matchcenter-resultate-failed.png`,
      fullPage: true,
    });

    if (mockPayloads.unavailable?.loadState !== "unavailable") {
      throw new Error("Fixture must expose loadState=unavailable for total upstream failure");
    }
    await mockSpieldetailsApi(page, mockPayloads.unavailable);
    await page.goto(`${BASE_URL}${fixture.spieldetailsPagePath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector('[data-sfv-primary-failure="SFV_UNAUTHORIZED"]', { timeout: 15_000 });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/spieldetails-sfv-unauthorized-phase.png`,
      fullPage: true,
    });

    await mockSpieldetailsApi(page, mockPayloads.full);
    await page.route("**/api/matchcenter/**/sfv-spieldetails", async (route) => {
      await new Promise((r) => setTimeout(r, 2_500));
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ payload: mockPayloads.full }),
      });
    });
    await page.goto(`${BASE_URL}${fixture.spieldetailsPagePath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector(`[data-testid="sfv-spieldetails-page-header-score"]`, { timeout: 5_000 });
    await page.waitForSelector(`text=Heim Torschütze`, { timeout: 30_000 });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/spieldetails-slow-load.png`,
      fullPage: true,
    });

    await page.goto(
      `${BASE_URL}/dashboard/matchcenter/${fixture.juniorEventId}/spieldetails?from=team-resultate&teamId=${fixture.juniorTeamId}`,
      { waitUntil: "domcontentloaded", timeout: 120_000 },
    );
    await page.waitForSelector('[data-testid="sfv-spieldetails-access-denied"]', { timeout: 15_000 });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/spieldetails-junior-denied.png`,
      fullPage: true,
    });

    await page.goto(
      `${BASE_URL}/dashboard/matchcenter/${fixture.secondTeamEventId}?from=team-resultate&teamId=${fixture.secondTeamId}`,
      { waitUntil: "domcontentloaded", timeout: 120_000 },
    );
    await page.getByTestId("matchcenter-record-resultate-back").waitFor({ state: "visible", timeout: 30_000 });
    await page.getByTestId("matchcenter-record-resultate-back").click();
    await page.waitForURL(new RegExp(`/dashboard/teams/${fixture.secondTeamId}/resultate$`), {
      timeout: 30_000,
    });
    }

    await exerciseMobileSpieldetailsPage(page, fixture, mockPayloads.full);

    if (activeContext) {
      await activeContext.tracing.stop({ path: TRACE_PATH });
    }

    const report = {
      status: "PASS",
      testedSha: sha,
      coreRegressionOnly: CORE_REGRESSION,
      deterministicFixture: true,
      linkNavigations: {
        matchcenter: matchcenterLinkNav,
        team: teamLinkNav,
        directUrl: directNav,
        verlaufRetryTimingMs,
      },
      comparisonBaselineSha: "b6ed01916eedbb88d64d24e95be2d38926391421",
      baseUrl: BASE_URL,
      sceWhiteEdition: "1",
      routes: [
        `/dashboard/matchcenter?tab=RESULTATE&month=${fixture.resultateMonthParam}`,
        `/dashboard/teams/${fixture.teamId}/resultate`,
        fixture.spieldetailsPagePath,
      ],
      navigationModel:
        "Visible click Spieldetails öffnen → dedicated /dashboard/matchcenter/[matchId]/spieldetails (separate direct-URL leg)",
      verificationMode: "authenticated_dashboard_shell",
      previewFixtureRegressionNote:
        "Legacy /sce-preview routes use ScePreviewPitchCanvas (tactical background); not used for acceptance.",
      apiMocked: "GET /api/matchcenter/[matchId]/sfv-spieldetails only (full + partial approved mocks)",
      fixtureDataVerification:
        "Goals/cards classified via eventTypeName heuristics — mock only, not live SFV",
      fixtures: [
        "scripts/sce-spieldetails-browser-fixture.ts (disposable Postgres)",
        "lib/matchcenter/__fixtures__/sfv-spieldetails-mock-payloads.ts",
      ],
      authenticatedScottySession: "disposable credentials login",
      viewports: ["1440x900", "360x800"],
      artifacts: [
        "spieldetails-matchcenter-resultate-shell.png",
        "spieldetails-matchcenter-resultate-link.png",
        "spieldetails-matchcenter-resultate-page-full.png",
        "spieldetails-direct-navigation.png",
        "spieldetails-team-resultate-shell.png",
        "spieldetails-team-resultate-page-full.png",
        "spieldetails-matchcenter-resultate-partial.png",
        "spieldetails-matchcenter-resultate-empty.png",
        "spieldetails-matchcenter-resultate-failed.png",
        "spieldetails-slow-load.png",
        "spieldetails-junior-denied.png",
        "spieldetails-matchcenter-resultate-mobile-360.png",
        "spieldetails-team-resultate-mobile-360.png",
      ],
    };
    writeFileSync(`${ARTIFACT_DIR}/sce-spieldetails-resultate-browser-regression.json`, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
  } finally {
    await browser.close();
    if (serverChild && !serverChild.killed) {
      serverChild.kill("SIGTERM");
    }
  }
}

main().catch(async (error) => {
  const failure = await captureRegressionFailure(activePage, error);
  console.error(
    "[sce-spieldetails-resultate-browser-regression] FAILED:",
    failure.message,
    JSON.stringify(failure, null, 2),
  );
  process.exit(1);
});