// Isolated signed-in integration for CR002/007/008/010/011/012/013/078/079.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { hashPassword } from "@/lib/auth/password";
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
async function login(page: Page, loginEmail = email) {
  const csrf = await page.request.get(base + "/api/auth/csrf"); assert(csrf.ok());
  assert((await page.request.post(base + "/api/auth/callback/credentials", {
    form: { csrfToken: (await csrf.json()).csrfToken, email: loginEmail, password: password!, json: "true" },
  })).ok());
  assert.equal((await (await page.request.get(base + "/api/auth/session")).json())?.user?.email, loginEmail);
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
  const restricted = "club-qa-restricted", restrictedEmail = restricted + "@example.test";
  const role = await db.role.create({ data: { key: restricted, name: "Synthetic restricted user", scope: "TENANT", tenantId } });
  const viewPermission = await db.permission.findUniqueOrThrow({ where: { key: "workspace.view" } });
  await db.rolePermission.create({ data: { roleId: role.id, permissionId: viewPermission.id } });
  await db.user.create({ data: { id: restricted, tenantId, email: restrictedEmail, firstName: "Synthetic", lastName: "Restricted", passwordHash: await hashPassword(password!) } });
  await db.tenantMembership.create({ data: { tenantId, userId: restricted, isActive: true } });
  await db.userRole.create({ data: { tenantId, userId: restricted, roleId: role.id } });
  const foreignTenant = "club-qa-foreign";
  await db.tenant.create({ data: { id: foreignTenant, key: foreignTenant, name: "Synthetic foreign club" } });
  await db.person.create({ data: { id: "club-qa-foreign-person", tenantId: foreignTenant, firstName: "Synthetic", lastName: "Assignee" } });
  await db.clubStrategy.create({ data: { id: "club-qa-foreign-strategy", tenantId: foreignTenant, title: "Private foreign strategy" } });
  await db.meeting.create({ data: { id: "club-qa-foreign-meeting", tenantId: foreignTenant, slug: "club-qa-foreign-meeting", title: "Private foreign meeting", meetingDate: new Date("2026-12-30") } });
  await db.meetingParticipant.create({ data: { id: "club-qa-foreign-attendee", meetingId: "club-qa-foreign-meeting", name: "Private foreign attendee" } });
  mkdirSync(out, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const samples: { width: number; route: string; ms: number; lcp: number | null }[] = [];
  const failures: string[] = [];
  try {
    for (const width of [1440, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, locale: "de-CH", timezoneId: "Europe/Zurich" });
      page.setDefaultTimeout(30000);
      page.on("pageerror", error => console.error("BROWSER ERROR", width, error.stack ?? error.message));
      page.on("console", message => {
        if (message.type() === "error") console.error("BROWSER CONSOLE", width, message.text());
      });
      page.on("response", response => {
        const url = new URL(response.url());
        if (url.origin === base && url.pathname.startsWith("/_next/") && response.status() >= 400)
          console.error("BROWSER ASSET", width, response.status(), url.pathname);
      });
      const captureFailure = async (scope: string, error: unknown) => {
        failures.push(scope + " " + width);
        console.error("SIGNED-IN FLOW FAILURE", scope, width, error);
        await page.screenshot({ path: out + "/failure-" + scope + "-" + width + ".png", fullPage: true }).catch(() => {});
      };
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
        await page.getByText(marker, { exact: true }).filter({ visible: true }).first().waitFor();
        samples.push({ width, route: path, ms: performance.now() - start, lcp: await page.evaluate(() => (window as Window & { qaLcp?: number }).qaLcp || null) });
      };
      try {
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
      assert.equal((await page.request.get(endpoint + "?view=assignment&clubStrategyId=club-qa-foreign-strategy")).status(), 404);
      assert.equal((await page.request.patch(endpoint, { data: { ...body, clubStrategyId: "club-qa-foreign-strategy" } })).status(), 404);
      await page.goto(base + tree);
      const groupToggle = page.getByRole("button", { name: "Synthetic strategy QA ausklappen" });
      if (await groupToggle.isVisible()) await groupToggle.click();
      const goalToggle = page.getByRole("button", { name: "Synthetic goal QA ausklappen" });
      if (await goalToggle.isVisible()) await goalToggle.click();
      const goalAssignment = page.getByRole("button", { name: /Synthetic goal QA · Verantwortlich: .* ändern/ });
      await goalAssignment.click();
      const goalDialog = page.getByRole("dialog", { name: "Verantwortlich" });
      await goalDialog.getByText(/Aktuell ·/).waitFor();
      const personSearch = await page.request.get(base + "/api/people/search?q=Synthetic%20Assignee&mode=any");
      assert(personSearch.ok(), "Full-name search response: " + personSearch.status());
      const matches = await personSearch.json();
      assert(matches.some((p: {id:string}) => p.id === person), "Local full-name person must be found");
      assert(!matches.some((p: {id:string}) => p.id === "club-qa-foreign-person"), "Foreign person must not appear");
      await goalDialog.getByRole("combobox").fill("Synthetic Assignee");
      await goalDialog.getByRole("option").filter({ hasText: "Synthetic Assignee" }).click();
      const goalWrite = page.waitForResponse(r => r.url().endsWith("/api/targets/" + goal) && r.request().method() === "PATCH");
      await goalDialog.getByRole("button", { name: "Speichern", exact: true }).click();
      assert((await goalWrite).ok());
      await goalDialog.waitFor({ state: "hidden" });
      assert.equal((await db.target.findUniqueOrThrow({ where: { id: goal } })).responsiblePersonId, person);
      const taskLink = page.getByRole("link", { name: "Synthetic task QA" });
      await taskLink.waitFor();
      const taskHref = await taskLink.getAttribute("href");
      assert(taskHref?.includes(task));
      await page.getByRole("button", { name: /Synthetic task QA · Verantwortlich: .* ändern/ }).click();
      const taskDialog = page.getByRole("dialog", { name: "Verantwortlich" });
      await taskDialog.getByPlaceholder("Personen suchen …").waitFor();
      if (width === 1440) {
        await taskDialog.getByPlaceholder("Personen suchen …").fill("Verification");
        const option = taskDialog.getByRole("option").filter({ hasText: /Verification/ }).first();
        await option.click();
        await taskDialog.getByRole("button", { name: "Speichern", exact: true }).click();
        await taskDialog.waitFor({ state: "hidden" });
        assert.equal(await db.taskAssignee.count({ where: { taskId: task, tenantId, userId } }), 1);
      } else {
        await taskDialog.getByRole("button", { name: "Abbrechen", exact: true }).click();
      }
      const taskPriority = page.getByRole("button", { name: /^Priorität · .* · Synthetic task QA$/ });
      const nextPriority = width === 1440 ? "HIGH" : "NORMAL";
      const priorityLabel = nextPriority === "HIGH" ? "Hoch" : "Normal";
      await taskPriority.click();
      const priorityMenu = page.getByRole("group", { name: "Priorität auswählen" }).filter({ visible: true });
      await priorityMenu.getByRole("button", { name: priorityLabel, exact: true }).click();
      const priorityTrigger = page.getByRole("button", { name: "Priorität · " + priorityLabel + " · Synthetic task QA", exact: true });
      await priorityTrigger.locator('[data-priority="' + nextPriority + '"]').waitFor();
      assert.equal((await db.task.findUniqueOrThrow({ where: { id: task } })).priority, nextPriority);
      const status = page.getByRole("combobox", { name: "Status · Synthetic task QA" });
      const current = (await db.task.findUniqueOrThrow({ where: { id: task } })).status;
      const next = current === "OPEN" ? "IN_PROGRESS" : "OPEN";
      const statusSaved = page.waitForResponse(r => r.url().endsWith("/api/club-development/tasks/" + task + "/status") && r.request().method() === "PATCH");
      await status.selectOption(next);
      const statusResult = await statusSaved;
      assert(statusResult.ok(), "Task status response: " + statusResult.status());
      assert.equal((await statusResult.json()).task.status, next);
      await page.waitForFunction(({ task, next }) => {
        const select = document.querySelector('[data-testid="vereinsentwicklung-task-status-select-' + task + '"]') as HTMLSelectElement | null;
        return select?.value === next && !select.disabled;
      }, { task, next });
      assert.equal((await db.task.findUniqueOrThrow({ where: { id: task } })).status, next);
      await screenshot(page, "task-" + width);
      // Park a live task, exercise the same status editor in the backlog, then
      // restore it. Actual navigation and authoritative task count are checked.
      await page.getByLabel("Aktionen · Synthetic task QA", { exact: true }).click();
      const parkResponse = page.waitForResponse(r => r.url().endsWith("/api/club-development/strategy-overview") && r.request().method() === "POST");
      await page.getByRole("button", { name: "In Backlog verschieben · Synthetic task QA" }).click();
      assert.equal((await parkResponse).status(), 204);
      const backlog = page.locator("[data-backlog]");
      const backlogToggle = backlog.getByRole("button", { name: /^Backlog/ });
      if (await backlogToggle.getAttribute("aria-expanded") !== "true") await backlogToggle.click();
      const parkedRow = backlog.getByRole("combobox", { name: "Status · Synthetic task QA" });
      await parkedRow.waitFor();
      const parkedStatus = next === "OPEN" ? "IN_PROGRESS" : "OPEN";
      const parkedSaved = page.waitForResponse(r => r.url().endsWith("/api/club-development/tasks/" + task + "/status") && r.request().method() === "PATCH");
      await parkedRow.selectOption(parkedStatus);
      const parkedResult = await parkedSaved;
      assert(parkedResult.ok(), "Parked status response: " + parkedResult.status());
      assert.equal((await parkedResult.json()).task.status, parkedStatus);
      await page.waitForFunction(({ task, parkedStatus }) => {
        const select = document.querySelector('[data-backlog] [data-testid="vereinsentwicklung-task-status-select-' + task + '"]') as HTMLSelectElement | null;
        return select?.value === parkedStatus && !select.disabled;
      }, { task, parkedStatus });
      assert.equal((await db.task.findUniqueOrThrow({ where: { id: task } })).status, parkedStatus);
      await screenshot(page, "parked-task-" + width);
      await backlog.getByLabel("Aktionen · Synthetic task QA", { exact: true }).click();
      const restoreResponse = page.waitForResponse(r => r.url().endsWith("/api/club-development/strategy-overview") && r.request().method() === "POST");
      await backlog.getByRole("button", { name: "Reaktivieren · Synthetic task QA" }).click();
      assert.equal((await restoreResponse).status(), 204);
      await backlog.getByRole("link", { name: "Synthetic task QA" }).waitFor({ state: "hidden" });
      const goalRow = page.locator("[data-level='1']").filter({ has: page.getByRole("link", { name: "Synthetic goal QA", exact: true }) });
      await goalRow.getByText("0/1 Aufgaben", { exact: true }).waitFor();
      const taskWrite = base + "/api/club-development/tasks/" + task + "/status";
      const completed = await page.request.patch(taskWrite, { data: { status: "DONE", currentStatus: parkedStatus } });
      assert(completed.ok());
      assert.equal((await completed.json()).task.id, task);
      await page.reload();
      const expandStrategy = page.getByRole("button", { name: "Synthetic strategy QA ausklappen" });
      if (await expandStrategy.isVisible()) await expandStrategy.click();
      await goalRow.getByText("1/1 Aufgaben", { exact: true }).waitFor();
      const deniedReopen = await page.request.patch(taskWrite, { data: { status: "OPEN", currentStatus: "DONE" } });
      assert.equal(deniedReopen.status(), 400, "Direct reopening must not bypass the audited reason");
      assert.equal((await db.task.findUniqueOrThrow({ where: { id: task } })).status, "DONE");
      await page.goto(new URL(taskHref!, base).href);
      await page.getByText("Abgeschlossen · Schreibgeschützt", { exact: true }).waitFor();
      await page.locator("summary").filter({ hasText: /^Wieder öffnen$/ }).click();
      await page.getByLabel("Begründung für den Verlauf").fill("Synthetic QA reopen " + width);
      await page.getByRole("button", { name: "Wieder öffnen", exact: true }).click();
      await page.getByText("Abgeschlossen · Schreibgeschützt", { exact: true }).waitFor({ state: "hidden" });
      assert.equal((await db.task.findUniqueOrThrow({ where: { id: task } })).status, "OPEN");
      assert(await db.auditLog.count({ where: { tenantId, entityId: task, entityType: "Task", action: "REOPENED", moduleKey: "development.lifecycle" } }) >= 1);
      await page.goto(base + tree);
      if (await expandStrategy.isVisible()) await expandStrategy.click();
      await goalRow.getByText("0/1 Aufgaben", { exact: true }).waitFor();
      console.log("SIGNED-IN HIERARCHY PASS", width);
      } catch (error) { await captureFailure("hierarchy", error); }
      try {
      await page.goto(base + "/vereinsleitung/targets/" + goal);
      const editorButton = page.getByRole("button", { name: "Beschreibung bearbeiten" });
      await editorButton.click();
      const editor = page.getByTestId("task-description-editor").locator(".ProseMirror[contenteditable=true]");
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
      console.log("SIGNED-IN DESCRIPTION PASS", width);
      } catch (error) { await captureFailure("description", error); }
      try {
      const meetingPath = "/vereinsleitung/meetings/" + meeting;
      await visit(meetingPath, "Synthetic meeting QA");
      await screenshot(page, "meeting-" + width);
      const participantPath = base + "/api/meetings/" + meeting + "/participants/" + attendee;
      const previous = (await db.meetingParticipant.findUniqueOrThrow({ where: { id: attendee } })).status;
      const nextAttendance = previous === "PRESENT" ? "EXCUSED" : "PRESENT";
      if (width === 390) await page.getByLabel("Sitzungsbereich", { exact: true }).selectOption("teilnehmer");
      else await page.getByTestId("meeting-workspace-tab-teilnehmer").click();
      const attendance = page.getByLabel("Anwesenheit von Synthetic attendee QA");
      const attendanceWrite = page.waitForResponse(r => r.url() === participantPath && r.request().method() === "PATCH");
      await attendance.selectOption(nextAttendance);
      const attendanceResponse = await attendanceWrite;
      assert(attendanceResponse.ok());
      assert.equal((await attendanceResponse.json()).participant.status, nextAttendance);
      await page.waitForFunction(({ nextAttendance }) => {
        const el = document.querySelector('select[aria-label="Anwesenheit von Synthetic attendee QA"]') as HTMLSelectElement | null;
        return el && el.value === nextAttendance && !el.disabled && el.dataset.sceStatusTone === (nextAttendance === "PRESENT" ? "success" : "waiting");
      }, { nextAttendance });
      await screenshot(page, "attendance-" + width);
      assert.equal((await page.request.patch(participantPath, { data: { status: previous, beforeStatus: previous } })).status(), 409);
      const persistedAttendee = await db.meetingParticipant.findUniqueOrThrow({ where: { id: attendee } });
      assert.equal(persistedAttendee.role, "Chair");
      assert.equal(persistedAttendee.status, nextAttendance);
      assert.equal((await page.request.patch(base + "/api/meetings/club-qa-foreign-meeting/participants/club-qa-foreign-attendee", { data: { status: "PRESENT" } })).status(), 404);
      await page.reload();
      // The production workspace exposes the guided summary-header action,
      // not the standalone panel fixture's start-button test id.
      await page.getByTestId("meeting-workspace-header").getByRole("button", { name: "Sitzungsmodus starten", exact: true }).click();
      await page.getByTestId("meeting-sitzungsmodus-focus").waitFor();
      const timerStart = page.getByTestId("meeting-sitzungsmodus-primary-start");
      await timerStart.waitFor();
      const accent = await timerStart.evaluate(el => {
        const reference = document.createElement("span");
        reference.style.backgroundColor = "var(--sce-color-accent-primary)";
        el.parentElement!.append(reference);
        const result = { actual: getComputedStyle(el).backgroundColor, expected: getComputedStyle(reference).backgroundColor };
        reference.remove();
        return result;
      });
      assert.equal(accent.actual, accent.expected);
      await timerStart.click();
      await page.getByTestId("meeting-sitzungsmodus-pause").click();
      await page.getByTestId("meeting-sitzungsmodus-resume").waitFor();
      const pausedCountdown = await page.getByTestId("meeting-sitzungsmodus-countdown").innerText();
      await page.reload();
      await page.getByTestId("meeting-sitzungsmodus-resume").waitFor();
      assert.equal(await page.getByTestId("meeting-sitzungsmodus-countdown").innerText(), pausedCountdown);
      await screenshot(page, "focus-" + width);
      const topicHeading = page.getByTestId("meeting-sitzungsmodus-topic-heading");
      await topicHeading.getByRole("heading", { name: "Synthetic first topic", exact: true }).waitFor();
      // Actual guided navigation: use the existing safe leave-open action
      // without modifying persisted agenda discussion status.
      await page.getByTestId("meeting-sitzungsmodus-continue-without-outcome").click();
      await topicHeading.getByRole("heading", { name: "Synthetic second topic", exact: true }).waitFor();
      await page.getByTestId("meeting-sitzungsmodus-primary-start").waitFor();
      await screenshot(page, "focus-next-topic-" + width);
      await page.getByTestId("meeting-sitzungsmodus-exit-focus").click();
      await page.getByTestId("meeting-sitzungsmodus-focus").waitFor({ state: "hidden" });
      // Repeated warm visits, separately labelled; no independent score inferred.
      for (let repeat = 0; repeat < 5; repeat++) {
        await visit(tree, "Synthetic strategy QA");
        await visit(meetingPath, "Synthetic meeting QA");
      }
      console.log("SIGNED-IN MEETING PASS", width);
      } catch (error) { await captureFailure("meeting", error); }
      await page.close();
    }
    const restrictedPage = await browser.newPage();
    await login(restrictedPage, restrictedEmail);
    assert.equal((await restrictedPage.request.get(base + "/api/club-development/club-strategy?view=assignment&clubStrategyId=" + strategy)).status(), 403);
    assert.equal((await restrictedPage.request.patch(base + "/api/meetings/" + meeting + "/participants/" + attendee, { data: { status: "ABSENT" } })).status(), 403);
    await restrictedPage.close();
    const anonymous = await browser.newPage();
    assert.equal((await anonymous.request.get(base + "/api/club-development/club-strategy?view=assignment&clubStrategyId=" + strategy)).status(), 401);
    assert.equal((await anonymous.request.patch(base + "/api/meetings/" + meeting + "/participants/" + attendee, { data: { status: "ABSENT" } })).status(), 401);
    await anonymous.close();
    console.log("Restricted role, foreign tenant and anonymous checks PASS");
    assert.deepEqual(failures, [], "Every signed-in functional flow must pass");
  } finally {
    writeFileSync(out + "/timings.json", JSON.stringify({ samples, environment: "local CI disposable PostgreSQL, Chromium; provisional lab observations" }, null, 2));
    for (const [i, context] of browser.contexts().entries()) {
      for (const [j, page] of context.pages().entries()) {
        if (!page.isClosed()) {
          await page.screenshot({ path: out + "/diagnostic-" + i + "-" + j + ".png", fullPage: true }).catch(() => {});
          console.log("QA diagnostic", page.url(), await page.locator("[role=alert]").allTextContents().catch(() => []));
        }
      }
    }
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { await db.$disconnect(); await pool.end(); });
