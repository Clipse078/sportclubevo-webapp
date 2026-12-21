import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { DayPlannerPlanSelect } from "@/components/admin/planner/DayPlannerPlanSelect";
import NextSeasonPlannerCard from "@/components/admin/seasons/NextSeasonPlannerCard";
import TrainingWeekdayScheduleEditor from "@/components/admin/training/form/TrainingWeekdayScheduleEditor";
import SpieldetailsSummaryHeader from "@/components/admin/matchcenter/spieldetails/SpieldetailsSummaryHeader";
import SpieldetailsAccessDenied from "@/components/admin/matchcenter/SpieldetailsAccessDenied";
import ClubEventApprovalDecisionForm from "@/components/admin/veranstaltungen/ClubEventApprovalDecisionForm";
import TournamentManualParticipantSection from "@/components/admin/tournamentcenter/TournamentManualParticipantSection";
import TrainingPreview from "@/app/sce-preview/training-card/page";
import TournamentPreview from "@/app/sce-preview/tournament-card/page";
import ClubEventPreview from "@/app/sce-preview/club-event-card/page";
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
      <SpieldetailsSummaryHeader testId="match" brief={{
        homeName:"Heimverein".repeat(6), awayName:"Gastverein".repeat(6),
        homeLogoUrl:null, awayLogoUrl:null, scoreHome:12, scoreAway:10,
        dateLabel:"21.12.2026", venueLabel:"Sportanlage".repeat(7), halfTimeLabel:"6:4",
        competitionLabel:"Testspiel", clubSide:"HOME",
      }} goals={[
        { side:"HOME",minuteLabel:"17",scorer:"Alex Beispiel",jerseyNumber:8,detailLabel:null },
        { side:"AWAY",minuteLabel:"34",scorer:"Andere Mannschaft",jerseyNumber:null,detailLabel:null },
      ]} />
      <SpieldetailsAccessDenied reason="NO_SFV_MAPPING" message="Kein Eintrag" backHref="/dashboard/matchcenter" />
      <ClubEventApprovalDecisionForm revisionId="synthetic" />
      <TournamentManualParticipantSection identities={[]} pending onAddManual={vi.fn()} onRemoveParticipant={vi.fn()} />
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
      const match = page.getByTestId("match");
      expect(await match.getByTestId("match-score").innerText()).toBe("12:10");
      expect(await match.getByRole("listitem").count()).toBe(1);
      expect(await match.getByRole("listitem").innerText()).toContain("Alex Beispiel");
      expect(await match.locator("p,span").evaluateAll(els =>
        els.every(el => el.scrollWidth <= el.clientWidth + 1)), "match labels "+width).toBe(true);
      expect(await page.getByTestId("sfv-spieldetails-back-link").getAttribute("href")).toBe("/dashboard/matchcenter");
      expect(await page.getByTestId("tournament-manual-participant-add").isDisabled()).toBe(true);
      const decisions = page.getByTestId("club-event-approval-decision-form");
      expect(await decisions.getByRole("button").count()).toBe(3);
      expect(await decisions.getByLabel("Kommentar").inputValue()).toBe("");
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

it.skipIf(!executablePath)("keeps the activity galleries readable and gives dates and times room to wrap", async () => {
  const css = await bundleStyles();
  const browser = await chromium.launch({ executablePath });
  try {
    const page = await browser.newPage({ serviceWorkers: "block", reducedMotion: "reduce" });
    await page.route("**/*", route => route.abort());
    const markup = renderToStaticMarkup(<><TrainingPreview /><TournamentPreview /><ClubEventPreview /></>);
    await page.setContent("<!doctype html>" + markup);
    await page.addStyleTag({ content: css });
    const galleries = page.locator('[data-testid^="sce-preview-"][data-testid$="-card"]');
    expect(await galleries.count()).toBe(3);
    expect(await galleries.evaluateAll(nodes => nodes.every(el =>
      getComputedStyle(el).backgroundImage === "none" &&
      getComputedStyle(el).backgroundColor === "rgb(255, 255, 255)"
    ))).toBe(true);
    const identity = page.locator('[data-sce-training-region="identity"]').first();
    expect(await identity.textContent()).toContain("Junioren B1");
    expect(await identity.textContent()).not.toContain("KR2");
    expect(await page.getByTestId("sce-training-location").first().innerText()).toContain("KR2");
    for (const kind of ["training", "tournament", "club-event"]) {
      const schedule = page.getByTestId("sce-" + kind + "-schedule");
      expect(await schedule.count()).toBeGreaterThan(1);
      for (const width of [320, 390, 768, 1024, 1440, 2560]) {
        await page.setViewportSize({ width, height: 900 });
        const clipped = await schedule.evaluateAll(rows => rows.flatMap(row => {
          const rect = row.getBoundingClientRect();
          const invalid = [...row.querySelectorAll("span")].some(span => {
            const box = span.getBoundingClientRect();
            return box.left < rect.left - 1 || box.right > rect.right + 1 ||
              span.scrollWidth > span.clientWidth + 1 || span.scrollHeight > span.clientHeight + 1;
          });
          return invalid || !rect.width ? [row.textContent] : [];
        }));
        expect.soft(clipped, kind + " at " + width).toEqual([]);
      }
    }
    for (const width of [320, 390, 768, 1024, 1440, 2560]) {
      await page.setViewportSize({ width, height: 900 });
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), "gallery " + width).toBeLessThanOrEqual(width + 1);
    }
  } finally {
    await browser.close();
  }
}, 60000);
