import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { RequirementDto } from "@/lib/requirements/types";
import { CenterWorkspaceSearchInput } from "@/components/centers/CenterWorkspaceSearchInput";
import PlanningWeekNavigation from "@/components/admin/planning/PlanningWeekNavigation";
import RequirementsManagementWorkspace from "@/components/admin/aufgaben/RequirementsManagementWorkspace";
import TeamCockpitVisibilityBar from "@/components/admin/teams/TeamCockpitVisibilityBar";
import TenantRolesOverviewDenseTable from "@/components/admin/roles/TenantRolesOverviewDenseTable";
import { bundleStyles } from "./copper-white-fixture-css";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const executablePath = [chromium.executablePath(), "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const roleName = "Vereinsleitung".repeat(6);
const requirement = {
  id: "example", title: "Teilnahmebestätigung".repeat(4), dueAt: "2026-12-20T08:00:00Z",
  status: "ACTIVE", draftAudiencePersonIds: [] as string[],
} as RequirementDto;

function fixture() {
  return renderToStaticMarkup(
    <main lang="de" className="sce-warm-layout" data-sce-theme="white" style={{maxWidth:1180, padding:16, margin:"auto"}}>
      <CenterWorkspaceSearchInput value="" placeholder="Suchen" ariaLabel="Bereich durchsuchen" onChange={vi.fn()} />
      <PlanningWeekNavigation rangeLabel="21. bis 27. Dezember 2026" todayHref="/today" previousWeekHref="/previous" nextWeekHref="/next" />
      <RequirementsManagementWorkspace
        locale="de-CH" timeZone="Europe/Zurich"
        query={{search:"", sort:"DEADLINE_ASC", deadline:"ALL", status:"ALL", page:1}}
        summary={{active:1, openRecipients:1, overdue:1, completed:0}}
        items={[{requirement, creatorLabel:null, aggregate:null, isOverdue:true}]}
        totalCount={26} page={1} pageCount={2} canCreate={false}
      />
      <TeamCockpitVisibilityBar teamId="sample" websiteVisible infoboardVisible={false} canManage={false} />
      <TenantRolesOverviewDenseTable roles={[{
        id:"sample", name:roleName, description:null, isSystem:false, isArchived:false,
        userCount:2, permissionCount:4, updatedAt:new Date("2026-12-21"),
      }]} />
    </main>
  );
}

it.skipIf(!executablePath)("keeps deadlines, week navigation, team disclosures and role names usable", async () => {
  const css = await bundleStyles();
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage({ serviceWorkers:"block", reducedMotion:"reduce" });
    await page.route("**/*", route => route.abort());
    await page.setContent("<!doctype html>" + fixture());
    await page.addStyleTag({content:css});
    for (const width of [320, 390, 768, 1024, 1440, 2560]) {
      await page.setViewportSize({width, height:900});
      for (const id of ["center-workspace-search", "requirements-filter-search", "requirements-filter-status",
        "requirements-filter-sort", "requirements-filter-deadline", "weekplanner-previous-week", "weekplanner-next-week"]) {
        expect(await page.getByTestId(id).evaluate(el => el.getBoundingClientRect().height), id+" at "+width).toBeGreaterThanOrEqual(44);
      }
      const list = page.getByTestId("requirements-list");
      expect(await list.getByText("Überfällig", {exact:true}).evaluateAll(els => els.filter(el => el.getClientRects().length).length)).toBe(1);
      const summary = page.getByTestId("team-cockpit-header-bar").locator("summary");
      await summary.press("Enter");
      const controls = page.getByRole("switch");
      expect(await controls.count()).toBe(2);
      for (const control of await controls.all()) expect(await control.isDisabled()).toBe(true);
      await summary.press("Space");
      expect(await controls.count()).toBe(0);
      expect(await page.locator('a[href="/dashboard/administration/roles/sample"]:visible').count()).toBe(1);
      expect(await page.getByText(roleName, {exact:true}).evaluateAll(els =>
        els.some(el => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth + 1)), "role name at "+width).toBe(true);
      expect(await list.evaluate(el => el.getBoundingClientRect().width - el.parentElement!.clientWidth), "list at "+width).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), "page at "+width).toBeLessThanOrEqual(width);
    }
  } finally {
    await browser.close();
  }
}, 60000);
