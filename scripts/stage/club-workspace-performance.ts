// No hosted calls: matching baseline/candidate lab dataset only.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email, SCE_DS2_07G_VERIFICATION_USER_ID as userId } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base = "http://127.0.0.1:3000";
const mode = process.env.SCE_CLUB_QA_PERF_MODE;
assert(mode === "baseline" || mode === "candidate");
assert(process.env.CI === "true" && process.env.APP_ENV === "local");
const password = process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password);
assertVerificationMutationAuthorized();
const url = assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL, url);
assert.equal(process.env.DIRECT_URL, url);
const pool = new Pool({ connectionString: url });
const db = new PrismaClient({ adapter: new PrismaPg(pool) });
const strategy = "perf-club-strategy", meeting = "perf-club-meeting";
const output = ".tmp/club-workspace-perf";

async function main() {
  await db.clubStrategy.create({ data: { id: strategy, tenantId, title: "Synthetic performance strategy", lifecycle: "Aktiv" } });
  const goals = Array.from({ length: 40 }, (_, i) => ({ id: "perf-club-goal-" + i, tenantId, title: "Synthetic performance goal " + i }));
  await db.target.createMany({ data: goals });
  await db.clubStrategyFocusTarget.createMany({ data: goals.map(({ id }, i) => ({ tenantId, clubStrategyId: strategy, targetId: id, sortOrder: i })) });
  await db.task.createMany({ data: goals.flatMap(({ id }, i) => Array.from({ length: 3 }, (_, j) => ({
    id: "perf-club-task-" + i + "-" + j, tenantId, title: "Synthetic task " + i + "-" + j, contextType: "TARGET" as const, contextId: id, createdByUserId: userId,
  }))) });
  await db.meeting.create({ data: { id: meeting, tenantId, slug: meeting, title: "Synthetic performance meeting", meetingDate: new Date("2026-12-30T18:00:00Z"), createdByUserId: userId } });
  await db.meetingAgendaItem.createMany({ data: Array.from({ length: 20 }, (_, i) => ({ id: "perf-club-topic-" + i, meetingId: meeting, title: "Synthetic agenda item " + i, durationMin: 5, orderIndex: i })) });
  await db.meetingParticipant.createMany({ data: Array.from({ length: 20 }, (_, i) => ({ id: "perf-club-attendee-" + i, meetingId: meeting, name: "Synthetic participant " + i, role: "Member" })) });
  mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const observations: unknown[] = [];
  const interactions: unknown[] = [];
  try {
    for (const width of [1440, 390, 3440]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "de-CH", timezoneId: "Europe/Zurich" });
      const page = await ctx.newPage();
      await page.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
      await page.addInitScript(() => {
        const w = window as Window & { qaLcp?: number; qaCls?: number };
        w.qaLcp = 0; w.qaCls = 0;
        new PerformanceObserver(list => { const e = list.getEntries().at(-1); if (e) w.qaLcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
        new PerformanceObserver(list => { for (const entry of list.getEntries()) {
          const e = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
          if (!e.hadRecentInput) w.qaCls = (w.qaCls ?? 0) + (e.value ?? 0);
        } }).observe({ type: "layout-shift", buffered: true });
      });
      // Constrain phone: reproducible 4x CPU and Fast 4G-ish network emulation.
      if (width === 390) {
        const client = await ctx.newCDPSession(page);
        await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        await client.send("Network.enable");
        await client.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1_600_000 / 8, uploadThroughput: 750_000 / 8 });
      }
      const csrf = await page.request.get(base + "/api/auth/csrf");
      assert(csrf.ok());
      assert((await page.request.post(base + "/api/auth/callback/credentials", { form: { csrfToken: (await csrf.json()).csrfToken, email, password: password!, json: "true" } })).ok());
      assert.equal((await (await page.request.get(base + "/api/auth/session")).json())?.user?.email, email);
      for (let visit = 0; visit < 6; visit++) {
        for (const [route, marker] of [["/vereinsleitung/club-entwicklung", "Synthetic performance strategy"], ["/vereinsleitung/meetings/" + meeting, "Synthetic performance meeting"]]) {
          const start = performance.now();
          await page.goto(base + route);
          await page.getByText(marker, { exact: true }).filter({ visible: true }).first().waitFor();
          const usefulMs = performance.now() - start;
          await page.waitForLoadState("load");
          await page.waitForTimeout(500);
          const data = await page.evaluate(() => {
            const w = window as Window & { qaLcp?: number; qaCls?: number };
            const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
            const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
            return { lcp: w.qaLcp || null, cls: w.qaCls ?? null, ttfb: nav.responseStart, transfer: nav.transferSize + resources.reduce((n, r) => n + r.transferSize, 0), overflow: document.documentElement.scrollWidth > innerWidth + 1 };
          });
          observations.push({ width, visit, route, usefulMs, ...data });
        }
      }
      // A comparable owner read returns the same exact strategy identity; baseline uses
      // legacy full authoring while candidate can use the narrow private contract.
      for (let sample = 0; sample < 5; sample++) {
        const endpoint = base + "/api/club-development/club-strategy?clubStrategyId=" + strategy + (mode === "candidate" ? "&view=assignment" : "");
        const start = performance.now();
        const response = await page.request.get(endpoint);
        assert(response.ok());
        const body = await response.text();
        const parsed = JSON.parse(body);
        assert.equal((parsed.assignment ?? parsed.authoring)?.id, strategy);
        interactions.push({ kind: "strategy-owner-read", width, sample, ms: performance.now() - start, bytes: Buffer.byteLength(body), transport: "loopback API client, not CDP-throttled" });
      }
      await page.goto(base + "/vereinsleitung/club-entwicklung");
      const expand = page.getByRole("button", { name: "Synthetic performance strategy ausklappen" });
      const expandStart = performance.now();
      if (await expand.isVisible()) await expand.click();
      await page.getByRole("link", { name: "Synthetic performance goal 0", exact: true }).waitFor();
      interactions.push({ kind: "expand-hierarchy", width, ms: performance.now() - expandStart });
      // Synthetic scroll frame sampling, not field INP or real hardware.
      const sweep = await page.evaluate(async () => {
        const frames: number[] = [];
        let last = performance.now(); const start = last;
        const maxScroll = document.documentElement.scrollHeight - innerHeight;
        // Avoid named callbacks inside browser-evaluated code: tsx may insert
        // a Node-side __name helper that is not present in Chromium.
        for (;;) {
          const now = await new Promise<number>(resolve => requestAnimationFrame(resolve));
          frames.push(now - last); last = now;
          const t = Math.min(1, (now - start) / 5000);
          scrollTo(0, maxScroll * (1 - Math.abs(2 * t - 1)));
          if (t >= 1) break;
        }
        frames.sort((a, b) => a - b);
        return { frames: frames.length, p95FrameMs: frames[Math.floor((frames.length - 1) * 0.95)], worstFrameMs: frames.at(-1), maxScroll };
      });
      interactions.push({ kind: "hierarchy-scroll", width, ...sweep });
      await ctx.close();
    }
  } finally {
    writeFileSync(output + "/" + mode + ".json", JSON.stringify({ mode, dataset: { goals: 40, tasks: 120, agenda: 20, participants: 20 }, observations, interactions, note: "Lab: first browser visit distinguished from repeat. Cold server, field INP, backend query counts and stress capacity not established." }, null, 2));
    console.log("CLUB_QA_PERFORMANCE", JSON.stringify({ mode, observations, interactions }));
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { await db.$disconnect(); await pool.end(); });
