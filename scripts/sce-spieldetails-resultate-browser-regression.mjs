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

function loadSpieldetailsMockPayloads() {
  const stdout = execSync(
    `npx tsx -e "import { buildSfvSpieldetailsFullMockPayload, buildSfvSpieldetailsPartialMockPayload, buildSfvSpieldetailsEmptyMockPayload, buildSfvSpieldetailsUnavailableMockPayload } from './lib/matchcenter/__fixtures__/sfv-spieldetails-mock-payloads.ts'; console.log(JSON.stringify({ full: buildSfvSpieldetailsFullMockPayload(), partial: buildSfvSpieldetailsPartialMockPayload(), empty: buildSfvSpieldetailsEmptyMockPayload(), unavailable: buildSfvSpieldetailsUnavailableMockPayload() }));"`,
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
  throw new Error(`Designated matchcenter Spieldetails link for ${eventId} not found after reload attempts`);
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

async function mockSpieldetailsApi(page, payload) {
  await page.unroute("**/api/matchcenter/**/sfv-spieldetails").catch(() => {});
  await page.route("**/api/matchcenter/**/sfv-spieldetails", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ payload }),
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

async function openSpieldetailsPageFromLink(page, { eventId, surface, linkTestId, rowTestId, expectText, screenshotPath }) {
  const link = await assertDesignatedSpieldetailsLinkVisible(page, {
    eventId,
    surface,
    linkTestId,
    rowTestId,
  });
  const href = await link.getAttribute("href");
  if (!href) {
    throw new Error(`Spieldetails link ${linkTestId} has no href`);
  }
  const target = href.startsWith("http") ? href : `${BASE_URL}${href}`;
  await page.goto(target, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.waitForURL(/\/dashboard\/matchcenter\/[^/]+\/spieldetails/, { timeout: 30_000 });
  await page.waitForSelector(`[data-testid="${SPIELDETAILS_PAGE_PANEL}"]`, { timeout: 30_000 });
  await page.locator('[data-testid="sfv-spieldetails-page-header-score"]').waitFor({ state: "attached", timeout: 30_000 });
  await page.getByTestId(SPIELDETAILS_PAGE_PANEL).waitFor({ state: "visible", timeout: 30_000 });
  await page.screenshot({ path: screenshotPath, fullPage: true });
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
  await openSpieldetailsPageFromLink(page, {
    eventId: fixture.eventId,
    surface: "matchcenter",
    rowTestId: `matchcenter-result-row-${fixture.eventId}`,
    linkTestId: `matchcenter-result-spieldetails-link-${fixture.eventId}`,
    expectText: "Startelf",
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
  await openSpieldetailsPageFromLink(page, {
    eventId: fixture.eventId,
    surface: "team",
    rowTestId: `team-result-shell-${fixture.eventId}`,
    linkTestId: `team-result-spieldetails-link-${fixture.eventId}`,
    expectText: "Startelf",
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
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await login(page, fixture.email, fixture.password);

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

    await openSpieldetailsPageFromLink(page, {
      eventId: fixture.eventId,
      surface: "matchcenter",
      rowTestId: `matchcenter-result-row-${fixture.eventId}`,
      linkTestId: `matchcenter-result-spieldetails-link-${fixture.eventId}`,
      expectText: "Startelf",
      screenshotPath: `${ARTIFACT_DIR}/spieldetails-matchcenter-resultate-page-full.png`,
    });
    await returnFromSpieldetailsPage(page, "matchcenter");
    await page.screenshot({
      path: `${ARTIFACT_DIR}/spieldetails-matchcenter-resultate-link.png`,
      fullPage: false,
    });

    await page.goto(`${BASE_URL}${fixture.spieldetailsPagePath}`, {
      waitUntil: "domcontentloaded",
      timeout: 120_000,
    });
    await page.locator('[data-testid="sfv-spieldetails-page-header-score"]').waitFor({ state: "attached", timeout: 30_000 });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/spieldetails-direct-navigation.png`,
      fullPage: true,
    });

    const teamResultateUrl = `${BASE_URL}/dashboard/teams/${fixture.teamId}/resultate`;
    await page.goto(teamResultateUrl, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await assertAuthenticatedWhiteEditionShell(page, { label: "team-resultate" });
    await captureFullViewportShellEvidence(
      page,
      `${ARTIFACT_DIR}/spieldetails-team-resultate-shell.png`,
    );

    await openSpieldetailsPageFromLink(page, {
      eventId: fixture.eventId,
      surface: "team",
      rowTestId: `team-result-shell-${fixture.eventId}`,
      linkTestId: `team-result-spieldetails-link-${fixture.eventId}`,
      expectText: "Startelf",
      screenshotPath: `${ARTIFACT_DIR}/spieldetails-team-resultate-page-full.png`,
    });
    await returnFromSpieldetailsPage(page, "team");

    await mockSpieldetailsApi(page, mockPayloads.partial);
    await page.goto(`${BASE_URL}${fixture.spieldetailsPagePath}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.reload({ waitUntil: "domcontentloaded", timeout: 120_000 });
    await page.waitForSelector("text=Einige SFV-Daten sind nicht verfügbar", { timeout: 15_000 });
    const partialMainTabs = page.getByRole("tablist", { name: "Spieldetails Abschnitte" });
    await partialMainTabs.getByRole("tab", { name: "Verlauf" }).click();
    await page.waitForSelector("text=Spielverlauf ist bei SFV derzeit nicht verfügbar.", {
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

    await exerciseMobileSpieldetailsPage(page, fixture, mockPayloads.full);

    const report = {
      status: "PASS",
      testedSha: sha,
      comparisonBaselineSha: "b6ed01916eedbb88d64d24e95be2d38926391421",
      baseUrl: BASE_URL,
      sceWhiteEdition: "1",
      routes: [
        `/dashboard/matchcenter?tab=RESULTATE&month=${fixture.resultateMonthParam}`,
        `/dashboard/teams/${fixture.teamId}/resultate`,
        fixture.spieldetailsPagePath,
      ],
      navigationModel:
        "Spieldetails öffnen → /dashboard/matchcenter/[matchId]/spieldetails; Resultat anzeigen → lokales Match-Record",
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

main().catch((error) => {
  console.error("[sce-spieldetails-resultate-browser-regression] FAILED:", error);
  process.exit(1);
});