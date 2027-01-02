// Run only after the scored browser samples, on the same exact revision and
// guarded disposable database. Restarted tracing never affects scoring.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { request } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";
import { serverPhaseEvents, serverPhaseCoverage } from "./navigation-server-phase-report.mjs";

const base = "http://127.0.0.1:3000";
const sha = process.env.SCE_NAV_LAB_SHA, mode = process.env.SCE_NAV_LAB_MODE;
const password = process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
const logFile = "/tmp/sce-nav-server-phase.log";
async function main() {
  assert((mode === "candidate" || mode === "baseline") && sha && /^[a-f0-9]{40}$/.test(sha) && password);
  assert.equal(execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(), sha);
  assert(process.env.CI === "true" && process.env.APP_ENV === "local");
  assertVerificationMutationAuthorized();
  const target = assertSafeVerificationDatabase(), parsed = new URL(target);
  assert(parsed.hostname === "127.0.0.1" && parsed.port === "5432" &&
    parsed.pathname === "/sce_ds2_07g_verification" && process.env.DATABASE_URL === target && process.env.DIRECT_URL === target);
  const api = await request.newContext({ baseURL: base });
  try {
    const csrf = await api.get("/api/auth/csrf", { maxRedirects: 0 });
    assert(csrf.ok());
    const login = await api.post("/api/auth/callback/credentials", {
      form: { csrfToken: (await csrf.json()).csrfToken, email, password, json: "true" },
      maxRedirects: 0,
    });
    assert(login.ok() || login.status() === 302, "Synthetic sign-in only");
    const session = await api.get("/api/auth/session", { maxRedirects: 0 });
    assert(session.ok());
    const actor = (await session.json()).user;
    assert(actor?.email === email && actor?.activeTenantId === tenantId);
    const cookies = (await api.storageState()).cookies
      .filter(cookie => cookie.domain === "127.0.0.1")
      .map(cookie => cookie.name + "=" + cookie.value).join("; ");
    assert(cookies.length > 0);
    for (let visit = 0; visit < 3; visit++) {
      const start = performance.now();
      const response = await fetch(base + "/dashboard", {
        redirect: "manual", signal: AbortSignal.timeout(30_000),
        headers: { cookie: cookies, accept: "text/html", "sec-fetch-mode": "navigate",
          "sec-fetch-dest": "document", "x-request-id": "sce-nav-phase-" + visit },
      });
      const responseMs = Math.round(performance.now() - start);
      assert(response.ok);
      // Never persist or log the authenticated response.
      const html = await response.text();
      assert(html.includes("personal-dashboard-greeting") && html.includes("personal-dashboard-workspace"));
      const fullResponseMs = Math.round(performance.now() - start);
      const events = serverPhaseEvents(readFileSync(logFile, "utf8"), visit);
      const coverage = serverPhaseCoverage(events);
      console.log("SCE_NAV_SERVER_PHASE", JSON.stringify({
        sha, mode, visit, responseMs, fullResponseMs, events, coverage, nonScoring: true, diagnosticOnly: true,
      }));
      if (!coverage.available) console.warn("SCE_NAV_SERVER_PHASE_TRACE_UNAVAILABLE");
    }
  } finally { await api.dispose(); }
}
main().catch(() => { console.warn("SCE_NAV_SERVER_PHASE_UNAVAILABLE"); process.exitCode = 1; });
