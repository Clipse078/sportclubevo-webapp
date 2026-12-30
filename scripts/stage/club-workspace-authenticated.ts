// Isolated signed-in integration for CR002/007/008/010/011/012/013/078/079.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email, SCE_DS2_07G_VERIFICATION_USER_ID as userId } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base = "http://127.0.0.1:3000";
const password = process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV === "local" && process.env.CI === "true");
assertVerificationMutationAuthorized();
const url = assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL, url);
assert.equal(process.env.DIRECT_URL, url);
const pool = new Pool({ connectionString: url });
const db = new PrismaClient({ adapter: new PrismaPg(pool) });
const out = ".tmp/club-workspace-auth";
const strategy = "club-qa-strategy", goal = "club-qa-goal", task = "club-qa-task";
const meeting = "club-qa-meeting", attendee = "club-qa-attendee", person = "club-qa-person";
const tree = "/vereinsleitung/club-entwicklung";
async function login(page: Page) {
  const csrf = await page.request.get(base + "/api/auth/csrf"); assert(csrf.ok());
  assert((await page.request.post(base + "/api/auth/callback/credentials", {
    form: { csrfToken: (await csrf.json()).csrfToken, email, password: password!, json: "true" },
  })).ok());
  assert.equal((await (await page.request.get(base + "/api/auth/session")).json())?.user?.email, email);
}
async function screenshot(page: Page, name: string) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Horizontal overflow: " + name);
  await page.screenshot({ path: out + "/" + name + ".png", fullPage: true });
}
async function main() {
  await db.clubStrategy.create({ data: { id: strategy, tenantId, title: "Synthetic strategy QA", lifecycle: "Aktiv" } });
  await db.target.create({ data: { id: goal, tenantId, title: "Synthetic goal QA", description: "Synthetic existing description" } });
  await db.clubStrategyFocusTarget.create({ data: { tenantId, clubStrategyId: strategy, targetId: goal } });
  await db.task.create({ data: { id: task, tenantId, title: "Synthetic task QA", contextType: "TARGET", contextId: goal, status: "OPEN", createdByUserId: userId } });
  await db.person.create({ data: { id: person, tenantId, firstName: "Synthetic", lastName: "Assignee" } });
  await db.meeting.create({ data: { id: meeting, tenantId, slug: meeting, title: "Synthetic meeting QA", meetingDate: new Date("2026-12-30T18:00:00Z"), createdByUserId: userId } });
  await db.meetingAgendaItem.createMany({ data: [
    { id: "club-qa-topic-one", meetingId: meeting, title: "Synthetic first topic", durationMin: 5, orderIndex: 1 },
    { id: "club-qa-topic-two", meetingId: meeting, title: "Synthetic second topic", durationMin: 5, orderIndex: 2 },
  ] });
  await db.meetingParticipant.create({ data: { id: attendee, meetingId: meeting, name: "Synthetic attendee QA", role: "Chair", status: "INVITED" } });
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const samples: { width: number; route: string; ms: number; lcp: number | null }[] = [];
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, locale: "de-CH", timezoneId: "Europe/Zurich" });
      page.setDefaultTimeout(30000);
      await page.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
      await page.addInitScript(() => {
        (window as Window & { qaLcp?: number }).qaLcp = 0;
        new PerformanceObserver(list => {
          const e = list.getEntries().at(-1);
          if (e) (window as Window & { qaLcp?: number }).qaLcp = e.startTime;
        }).observe({ type: "largest-contentful-paint", buffered: true });
      });
      await login(page);
      const visit = async (path: string, marker: string) => {
        const start = performance.now();
        await page.goto(base + path);
        await page.getByText(marker, { exact: true }).first().waitFor();
        samples.push({ width, route: path, ms: performance.now() - start, lcp: await page.evaluate(() => (window as Window & { qaLcp?: number }).qaLcp || null) });
      };
      await visit(tree, "Synthetic strategy QA");
      await screenshot(page, "tree-" + width);
      const assignment = page.getByRole("button", { name: /Synthetic strategy QA · Verantwortlich: .* ändern/ });
      await assignment.click();
      const dialog = page.getByRole("dialog", { name: "Verantwortlich" });
      await dialog.waitFor();
      await dialog.getByText(/Aktuell ·/).waitFor();
      await screenshot(page, "assignment-" + width);
      await dialog.getByRole("button", { name: "Abbrechen" }).click();
      const endpoint = base + "/api/club-development/club-strategy";
      const record = await page.request.get(endpoint + "?view=assignment&clubStrategyId=" + strategy);
      assert(record.ok());
      const { assignment: snapshot } = await record.json();
      assert.equal(snapshot.id, strategy);
      const selected = snapshot.responsiblePersonId ? null : person;
      const body = { clubStrategyId: strategy, field: "responsiblePersonId", before: snapshot.contentRevision, responsiblePersonId: selected };
      const updated = await page.request.patch(endpoint, { data: body });
      assert(updated.ok(), "strategy assignment " + updated.status());
      assert.equal((await updated.json()).responsiblePersonId, selected);
      assert.equal((await page.request.patch(endpoint, { data: { ...body, responsiblePersonId: selected ? null : person } })).status(), 409);
      assert.equal((await page.request.get(endpoint + "?view=assignment&clubStrategyId=not-a-real-record")).status(), 404);
      await page.goto(base + tree);
      const groupToggle = page.getByRole("button", { name: "Synthetic strategy QA ausklappen" });
      if (await groupToggle.isVisible()) await groupToggle.click();
      const goalToggle = page.getByRole("button", { name: "Synthetic goal QA ausklappen" });
      if (await goalToggle.isVisible()) await goalToggle.click();
      const taskLink = page.getByRole("link", { name: "Synthetic task QA" });
      await taskLink.waitFor();
      assert((await taskLink.getAttribute("href"))?.includes(task));
      const status = page.getByRole("combobox", { name: "Status · Synthetic task QA" });
      const current = (await db.task.findUniqueOrThrow({ where: { id: task } })).status;
      const next = current === "OPEN" ? "IN_PROGRESS" : "OPEN";
      await status.selectOption(next);
      await page.waitForFunction(({ next }) => {
        // UI response completion rather than fixed delay; actual persisted state below.
        const select = document.querySelector('[aria-label="Status · Synthetic task QA"]') as HTMLSelectElement | null;
        return select?.value === next && !select.disabled;
      }, { next });
      assert.equal((await db.task.findUniqueOrThrow({ where: { id: task } })).status, next);
      await screenshot(page, "task-" + width);
      await page.goto(base + "/vereinsleitung/targets/" + goal);
      const editorButton = page.getByRole("button", { name: "Beschreibung bearbeiten" });
      await editorButton.click();
      const editor = page.locator("[contenteditable=true]").first();
      await editor.waitFor();
      await screenshot(page, "goal-description-" + width);
      if (width === 1440) {
        await editor.click();
        await page.getByTitle("Checkliste", { exact: true }).click();
        await page.locator(".ProseMirror input[type=checkbox]").first().check();
        const save = page.waitForResponse(r => r.url().endsWith("/api/targets/" + goal) && r.request().method() === "PATCH");
        await page.getByRole("button", { name: "Speichern", exact: true }).click();
        assert((await save).ok());
        const stored = (await db.target.findUniqueOrThrow({ where: { id: goal } })).description;
        assert(stored?.includes('"taskList"') && stored.includes('"checked":true'));
        await page.reload();
        await page.getByTestId("task-description-content").waitFor();
      } else {
        await page.getByRole("button", { name: "Abbrechen", exact: true }).click();
      }
      const meetingPath = "/vereinsleitung/meetings/" + meeting;
      await visit(meetingPath, "Synthetic meeting QA");
      await screenshot(page, "meeting-" + width);
      const participantPath = base + "/api/meetings/" + meeting + "/participants/" + attendee;
      const previous = (await db.meetingParticipant.findUniqueOrThrow({ where: { id: attendee } })).status;
      const nextAttendance = previous === "PRESENT" ? "EXCUSED" : "PRESENT";
      assert((await page.request.patch(participantPath, { data: { status: nextAttendance, beforeStatus: previous } })).ok());
      assert.equal((await page.request.patch(participantPath, { data: { status: previous, beforeStatus: previous } })).status(), 409);
      assert.equal((await db.meetingParticipant.findUniqueOrThrow({ where: { id: attendee } })).role, "Chair");
      await page.reload();
      await page.getByTestId("meeting-sitzungsmodus-start").first().click();
      await page.getByTestId("meeting-sitzungsmodus-focus").waitFor();
      await screenshot(page, "focus-" + width);
      await page.getByTestId("meeting-sitzungsmodus-exit-focus").click();
      await page.getByTestId("meeting-sitzungsmodus-focus").waitFor({ state: "hidden" });
      // Repeated warm visits, separately labelled; no independent score inferred.
      for (let repeat = 0; repeat < 5; repeat++) {
        await visit(tree, "Synthetic strategy QA");
        await visit(meetingPath, "Synthetic meeting QA");
      }
      await page.close();
    }
    const anonymous = await browser.newPage();
    assert.equal((await anonymous.request.get(base + "/api/club-development/club-strategy?view=assignment&clubStrategyId=" + strategy)).status(), 401);
    assert.equal((await anonymous.request.patch(base + "/api/meetings/" + meeting + "/participants/" + attendee, { data: { status: "ABSENT" } })).status(), 401);
    await anonymous.close();
  } finally {
    writeFileSync(out + "/timings.json", JSON.stringify({ samples, environment: "local CI disposable PostgreSQL, Chromium; provisional lab observations" }, null, 2));
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { await db.$disconnect(); await pool.end(); });
