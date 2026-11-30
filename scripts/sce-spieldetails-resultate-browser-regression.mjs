/**
 * PR #1031 — production-build browser evidence for SFV Spieldetails disclosure
 * on Matchcenter + Team Resultate preview routes (fixtures + mocked API).
 *
 *   SCE_WHITE_EDITION=1 SCE_SPIELDETAILS_BROWSER_SKIP_BUILD=1 npm run start &
 *   node scripts/sce-spieldetails-resultate-browser-regression.mjs
 */
import { execSync, spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

const PORT = Number.parseInt(process.env.SCE_SPIELDETAILS_BROWSER_PORT ?? "3120", 10);
const BASE_URL =
  process.env.SCE_SPIELDETAILS_BROWSER_BASE_URL?.trim() || `http://127.0.0.1:${PORT}`;
const USE_EXTERNAL_SERVER = process.env.SCE_SPIELDETAILS_BROWSER_EXTERNAL_SERVER === "1";
const ARTIFACT_DIR = "/opt/cursor/artifacts";

const MOCK_PAYLOAD = {
  payload: {
    starters: [
      {
        jerseyNumber: 9,
        displayName: "Preview Stürmer",
        roleLabel: "Angreifer",
        side: "HOME",
      },
    ],
    bench: [
      {
        jerseyNumber: 22,
        displayName: "Preview Bank",
        roleLabel: "Ersatzspieler",
        side: "HOME",
      },
    ],
    substitutions: [
      {
        minuteLabel: "70'",
        playerOff: "Preview Aus",
        playerOn: "Preview Ein",
        jerseyOff: 11,
        jerseyOn: 22,
        side: "HOME",
      },
    ],
    officialReportText: null,
    officialReportUrl: null,
    loadState: "complete",
    sectionErrors: [],
  },
};

function startServer() {
  const env = {
    ...process.env,
    PORT: String(PORT),
    SCE_WHITE_EDITION: "1",
    NODE_ENV: "production",
  };
  const child = spawn("npx", ["next", "start", "-p", String(PORT)], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: false,
  });
  return child;
}

async function waitForServer(timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_URL}/sce-preview/matchcenter-resultate-row`, {
        redirect: "manual",
      });
      if (res.status < 500) return;
    } catch {
      // server still booting
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server not ready at ${BASE_URL} within ${timeoutMs}ms`);
}

async function mockSpieldetailsApi(page) {
  await page.route("**/api/matchcenter/**/sfv-spieldetails", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(MOCK_PAYLOAD),
    });
  });
}

async function exerciseDisclosure(page, toggleTestId, prefix) {
  const toggle = page.getByTestId(toggleTestId);
  await toggle.waitFor({ state: "visible", timeout: 15_000 });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/${prefix}-collapsed.png`,
    fullPage: true,
  });

  await toggle.click();
  await page.waitForSelector(`[data-testid="${toggleTestId.replace("-toggle", "-panel")}"]`, {
    timeout: 15_000,
  });
  await page.waitForSelector("text=Preview Stürmer", { timeout: 15_000 });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/${prefix}-expanded.png`,
    fullPage: true,
  });

  await toggle.click();
  await page.waitForTimeout(300);

  await toggle.focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector("text=Preview Bank", { timeout: 15_000 });
  await page.screenshot({
    path: `${ARTIFACT_DIR}/${prefix}-keyboard-expanded.png`,
    fullPage: true,
  });
}

async function main() {
  const sha = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();

  if (process.env.SCE_SPIELDETAILS_BROWSER_SKIP_BUILD !== "1") {
    execSync("npm run build", {
      stdio: "inherit",
      env: { ...process.env, SCE_WHITE_EDITION: "1" },
    });
  }

  let serverChild = null;
  if (!USE_EXTERNAL_SERVER) {
    serverChild = startServer();
    await waitForServer();
  }

  const browser = await chromium.launch({
    headless: true,
    args: ["--disable-dev-shm-usage", "--no-sandbox"],
  });

  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await mockSpieldetailsApi(page);

    await page.goto(`${BASE_URL}/sce-preview/matchcenter-resultate-row`, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    await exerciseDisclosure(
      page,
      "matchcenter-result-spieldetails-preview-matchcenter-result-toggle",
      "spieldetails-matchcenter-resultate",
    );

    await page.goto(`${BASE_URL}/sce-preview/team-results`, {
      waitUntil: "domcontentloaded",
      timeout: 60_000,
    });
    await exerciseDisclosure(
      page,
      "team-result-spieldetails-preview-home-win-toggle",
      "spieldetails-team-resultate",
    );

    const report = {
      status: "PASS",
      testedSha: sha,
      baseUrl: BASE_URL,
      sceWhiteEdition: "1",
      routes: [
        "/sce-preview/matchcenter-resultate-row",
        "/sce-preview/team-results",
      ],
      apiMocked: true,
      fixtures: [
        "createSceMatchCardFixtureMatch (Matchcenter preview)",
        "createTeamCockpitResultFixture (Team preview)",
        "MOCK_PAYLOAD in scripts/sce-spieldetails-resultate-browser-regression.mjs",
      ],
      authenticatedScottySession: "not_run — preview routes only (no TEST_DATABASE_URL session)",
      artifacts: [
        "spieldetails-matchcenter-resultate-collapsed.png",
        "spieldetails-matchcenter-resultate-expanded.png",
        "spieldetails-matchcenter-resultate-keyboard-expanded.png",
        "spieldetails-team-resultate-collapsed.png",
        "spieldetails-team-resultate-expanded.png",
        "spieldetails-team-resultate-keyboard-expanded.png",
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