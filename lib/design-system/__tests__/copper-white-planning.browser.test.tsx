import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DayPlannerPlanSelect } from "@/components/admin/planner/DayPlannerPlanSelect";
import NextSeasonPlannerCard from "@/components/admin/seasons/NextSeasonPlannerCard";
import TrainingWeekdayScheduleEditor from "@/components/admin/training/form/TrainingWeekdayScheduleEditor";
import { bundleStyles } from "./copper-white-fixture-css";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const executablePath = [chromium.executablePath(), "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);

function schedule(prefix: string) {
  return <TrainingWeekdayScheduleEditor testIdPrefix={prefix} rows={[
    { weekday: "MONDAY", label: "Montag", enabled: true, startsAt: "17:00", endsAt: "18:30" },
    { weekday: "WEDNESDAY", label: "Mittwoch", enabled: false, startsAt: "", endsAt: "" },
  ]} onTimeChange={vi.fn()} onToggle={vi.fn()} />;
}

function fixture() {
  const date = "2026-12-21";
  return renderToStaticMarkup(
    <main lang="de" className="sce-warm-layout" data-sce-theme="white" style={{maxWidth:1180,padding:16,margin:"auto"}}>
      <DayPlannerPlanSelect dayParam={date} weekParam={date} activePlanId="test" plans={[{
        id:"test", tenantId:"demo", name:"Beispielplan".repeat(12), weekId:date, archivedAt:null,
        createdByUserId:null, createdAt:date, updatedAt:date, isActive:false, wochenplanPlanId:null,
      }]} />
      <NextSeasonPlannerCard />
      {schedule("full")}
      <div style={{ maxWidth: 280 }}>{schedule("rail")}</div>
    </main>,
  );
}

it.skipIf(!executablePath)("keeps day planning and training times legible in the page and side panel", async () => {
  const css = await bundleStyles();
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage({ serviceWorkers:"block", reducedMotion:"reduce" });
    await page.route("**/*", route => route.abort());
    await page.setContent("<!doctype html>" + fixture());
    await page.addStyleTag({content:css});
    for (const width of [320, 390, 768, 1024, 1440, 2560]) {
      await page.setViewportSize({width, height:900});
      expect(await page.getByLabel("Tagesplan-Variante").inputValue()).toBe("test");
      expect(await page.getByRole("status").innerText()).toContain("Saisoninformationen");
      for (const prefix of ["full","rail"]) {
        const panel = page.getByTestId(prefix + "-editor");
        const active = panel.getByTestId(prefix + "-monday");
        expect(await active.getByRole("button", {pressed:true}).count()).toBe(1);
        expect(await active.getByText("1 h 30 min").isVisible()).toBe(true);
        expect(await active.getByRole("textbox", {name:/Montag Beginn/}).inputValue()).toBe("17:00");
        expect(await active.getByRole("textbox", {name:/Montag Ende/}).inputValue()).toBe("18:30");
        expect(await panel.getByTestId(prefix + "-wednesday").getByRole("textbox").count()).toBe(0);
        for (const label of ["Von","Bis"]) {
          expect(await active.getByText(label,{exact:true}).isVisible(), prefix+" "+width).toBe(prefix === "rail" || width < 640);
        }
        expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), prefix+" "+width).toBe(true);
      }
      expect(await page.locator("button,input,select").evaluateAll(els =>
        els.every(el => el.getBoundingClientRect().height >= 44 && el.getBoundingClientRect().width >= 44)), "targets "+width).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), "width "+width).toBeLessThanOrEqual(width);
    }
  } finally {
    await browser.close();
  }
}, 60000);
