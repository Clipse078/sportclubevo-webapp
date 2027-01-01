// @vitest-environment node
import { existsSync, readFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { chromium } from "playwright";
import { compile } from "tailwindcss";
import { expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes } from "react";
import { PersonalTasksPreview, PersonalTasksTitle } from "../PersonalTasksPreview";
import SceWorkspaceSectionShell from "@/components/sce/workspace/SceWorkspaceSectionShell";
import type { DashboardPersonalTaskPreviewItem } from "@/lib/dashboard/personal-attention";

vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const { default: messages } = await import("@/messages/de.json");
  return { getTranslations: async (namespace: "PersonalDashboard.tasks") =>
    createTranslator({ locale: "de", messages, namespace }) };
});
vi.mock("@/components/sce/navigation/IntentLink", () => ({
  default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

const executablePath = process.env.SCE_TEST_CHROMIUM_EXECUTABLE || chromium.executablePath();
const browserTest = it.skipIf(!existsSync(executablePath));
const tasks: DashboardPersonalTaskPreviewItem[] = [
  { id: "a", title: "Testaufgabe", subtitle: "Allgemeine Aufgaben", metaLine: null, href: "/dashboard/aufgaben/a", sourceLabel: "Aufgabe",
    workflowStatus: "OPEN", priority:"URGENT", deadline: { kind: "OVERDUE", dateLabel: "30.09.2026" } },
  { id: "b", title: "Rückmeldung vorbereiten", subtitle: "Vereinsentwicklung", metaLine: null, href: "/dashboard/aufgaben/b", sourceLabel: "Aufgabe",
    workflowStatus: "OPEN", assignedToday: true, deadline: { kind: "TODAY", dateLabel: "29.12.2026" } },
  { id: "c", title: "Internen Ablauf definieren · " + "Lang".repeat(24), subtitle: "Vereinsentwicklung", metaLine: null, href: "/dashboard/aufgaben/c", sourceLabel: "Aufgabe",
    workflowStatus: "IN_PROGRESS", assignedToday: true, priority:"HIGH", deadline: { kind: "NONE", dateLabel: null } },
  { id: "d", title: "Onboarding-Termin planen", subtitle: "Vereinsleitung", metaLine: null, href: "/dashboard/aufgaben/d", sourceLabel: "Aufgabe",
    workflowStatus: "OPEN", deadline: { kind: "FUTURE", dateLabel: "08.01.2027" } },
];

browserTest("CR083 synthetic task-card responsive layout, full title, labels, keyboard and target size", async () => {
  const preview = await PersonalTasksPreview({ previewItems: tasks, totalCount: 4, urgency: { overdueCount: 1, dueTodayCount: 1, assignedTodayCount: 2 }, embedded: true });
  const markup = renderToStaticMarkup(<SceWorkspaceSectionShell title={<PersonalTasksTitle label="Meine Aufgaben" count="4 offen" />}
    href="/dashboard/aufgaben?bereich=meine&filter=tasks" linkLabel="Alle anzeigen">{preview}</SceWorkspaceSectionShell>);
  const compiler = await compile(["theme", "preflight", "utilities"].map(part =>
    readFileSync(resolve("node_modules/tailwindcss", part+".css"), "utf8")).join("\n"));
  const sources = [
    "components/ui/dashboard/PersonalTasksPreview.tsx",
    "lib/tasks/task-priority-visual.ts",
    "components/admin/club-development/SceClubDevelopmentSectionShell.tsx",
    "components/admin/club-development/sce-club-development-surface-styles.ts",
  ].map(path => readFileSync(path, "utf8")).join(" ");
  const css = compiler.build(sources.split(/[\s"'<>\x60]+/));
  const browser = await chromium.launch({ executablePath, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ locale: "de-CH", reducedMotion: "reduce" });
    await page.setContent('<!doctype html><html lang="de"><main style="max-width:820px;margin:0 auto">'+markup+'</main></html>');
    await page.addStyleTag({ content: css + "\n:root{--border:#E2E5E9;--foreground:#18304A;--text-2:#52647A;--muted:#52647A;--surface:#fff;--surface-2:#F8FAFC;--sce-primary:#A3501A;--sce-danger:#b91c1c;--shadow-xs:0 1px 2px #0000000a}body{padding:12px;color:var(--foreground);font-family:Arial,sans-serif}" });
    for (const width of [320, 390, 430, 768, 1280, 1440, 1920, 3440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.getByRole("heading", { name: /4 offen/ }).isVisible()).toBe(true);
      expect(await page.getByTestId("task-ring").count()).toBe(4);
      expect(await page.getByText("Heute zugewiesen", { exact:true }).count()).toBe(2);
      expect(await page.getByRole("listitem").count()).toBe(4);
      expect(await page.getByText("Ohne Termin").isVisible()).toBe(true);
      expect(await page.getByText(/Heute zugewiesen/).first().isVisible()).toBe(true);
      expect(await page.getByText("Überfällig", { exact: true }).isVisible()).toBe(true);
      expect(await page.getByText("1 überfällig", { exact: true }).isVisible()).toBe(true);
      expect(await page.getByText("1 heute fällig", { exact: true }).isVisible()).toBe(true);
      expect(await page.getByText("2 heute zugewiesen", { exact: true }).isVisible()).toBe(true);
      expect(await page.getByTestId("personal-task-priority").count()).toBe(2);
      expect(await page.getByTestId("personal-task-priority").filter({hasText:"Dringend"}).isVisible()).toBe(true);
      expect(await page.getByTestId("personal-task-priority").filter({hasText:"Hoch"}).isVisible()).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      const links = page.getByTestId("personal-tasks-preview-list").getByRole("link");
      for (const link of await links.all()) {
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      await page.keyboard.press("Tab");
      expect(await page.locator(":focus-visible").count()).toBeGreaterThan(0);
      await page.locator("body").click({ position: { x: 1, y: 1 } });
      if (process.env.SCE_CR083_SCREENSHOTS === "1" && [390, 1440].includes(width)) {
        mkdirSync(".tmp/cr083-visual", { recursive: true });
        await page.screenshot({ path: ".tmp/cr083-visual/"+width+".png", fullPage: true });
      }
    }
  } finally { await browser.close(); }
}, 35000);
