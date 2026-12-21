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
import MatchPreview from "@/app/sce-preview/match-card/page";
import TrainingPreview from "@/app/sce-preview/training-card/page";
import TournamentPreview from "@/app/sce-preview/tournament-card/page";
import ClubEventPreview from "@/app/sce-preview/club-event-card/page";
import MasterSchedule from "@/components/sce/tournament/SceTournamentSpielplanDocument";
import TeamSchedule from "@/components/sce/tournament/SceTournamentTeamSpielplanDocument";
import type { TournamentSpielplanViewModel, TournamentSpielplanTeamPlan } from "@/lib/tournaments/spielplan/types";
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
    const markup = renderToStaticMarkup(<><MatchPreview /><TrainingPreview /><TournamentPreview /><ClubEventPreview /></>);
    await page.setContent("<!doctype html>" + markup);
    await page.addStyleTag({ content: css });
    const galleries = page.locator('[data-testid^="sce-preview-"][data-testid$="-card"]');
    expect(await galleries.count()).toBe(3);
    expect(await galleries.evaluateAll(nodes => nodes.every(el =>
      getComputedStyle(el).backgroundImage === "none" &&
      getComputedStyle(el).backgroundColor === "rgb(255, 255, 255)"
    ))).toBe(true);
    const sample = page.getByTestId("sce-match-preview-upcomingStandard-STANDARD");
    expect(await sample.getByTestId("sce-match-competition").innerText()).toBe("Meisterschaft");
    expect((await sample.innerText()).match(/Meisterschaft/g)).toHaveLength(1);
    expect(await sample.innerText()).toContain("Junioren B1");
    expect(await page.getByTestId("sce-match-preview-actualZeroZero-STANDARD")
      .locator('[aria-label="Ergebnis 0:0"]').count()).toBeGreaterThan(0);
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

it.skipIf(!executablePath)("keeps pitch times in sight on phones and fits master and team print schedules on A4", async () => {
  const startUtc = "2026-12-21T08:00:00Z";
  const pitches = Array.from({length:6}, (_, i) => ({
    pitchId:String(i), displayOrder:i, label:"Feld " + (i+1), formatHint:null,
  }));
  const plan: TournamentSpielplanTeamPlan = {
    participantId:"a", displayName:"Beispielverein U14", crestUrl:null,
    entries:[{kind:"MATCH", fixtureId:"one", startUtc, timeLabel:"09:00", pitchLabel:"Feld 1",
      opponentLabel:"Verein".repeat(9), roundTitle:null, result:null, scoreLabel:null},
      {kind:"BREAK", startUtc:"2026-12-21T08:10:00Z", timeLabel:"09:10", label:"Pause", scopeLabel:"Alle"}],
  };
  const model: TournamentSpielplanViewModel = {
    identity:{ tournamentId:"sample", title:"Beispielturnier", tenantName:"Verein Beispiel",
      dateLabel:"21. Dezember 2026", location:"Sporthalle", organizerName:null, timezone:"Europe/Zurich", tenantLogoUrl:null },
    pitches, fixtures:[], participants:[], presentationItems:[], teamPlans:[plan], mobileSlots:[],
    matrixRows:[{kind:"SCHEDULE_SLOT", rowId:"slot", startUtc, timeLabel:"09:00", roundTitle:"Runde 1",
      cellsByPitchId:{"0":{kind:"FIXTURE", fixtureId:"one", pairingLabel:"Alpha – " + "Verein".repeat(9),
        sideAParticipantId:"a", sideBParticipantId:"b", result:{scoreSideA:2,scoreSideB:1}}}}],
  };
  const css = await bundleStyles();
  const browser = await chromium.launch({executablePath});
  try {
    const page = await browser.newPage({ serviceWorkers:"block", reducedMotion:"reduce" });
    await page.route("**/*", route => route.abort());
    for (const content of [<MasterSchedule key="master" model={model} />, <TeamSchedule key="team" model={model} teamPlan={plan} />]) {
      await page.emulateMedia({media:"screen"});
      await page.setContent("<!doctype html>" + renderToStaticMarkup(content));
      await page.addStyleTag({content:css});
      expect(await page.getByTestId("tenant-logo-header-initials").textContent()).toBe("VB");
      expect(await page.getByText("Sporthalle").count()).toBe(1);
      for (const width of [320,390,768,1024,1440,2560]) {
        await page.setViewportSize({ width, height:900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
      }
      if (content.key === "master") {
        await page.setViewportSize({ width:320, height:900 });
        const header = page.getByRole("rowheader");
        const x = (await header.boundingBox())!.x;
        const region = page.getByRole("region");
        expect(await region.evaluate(el => { el.scrollLeft = 300; return el.scrollLeft; })).toBeGreaterThan(200);
        expect(Math.abs((await header.boundingBox())!.x - x)).toBeLessThan(2);
        expect(await page.getByText(/2:1/).count()).toBe(1);
      }
      await page.setViewportSize({width:718,height:1047});
      await page.emulateMedia({media:"print"});
      expect(await page.locator("article, table, th, td, li, [role=region]").evaluateAll(nodes =>
        nodes.every(el => el.scrollWidth <= el.clientWidth + 2))).toBe(true);
      expect(await page.locator("tbody tr, li").evaluateAll(nodes =>
        nodes.every(el => getComputedStyle(el).breakInside === "avoid"))).toBe(true);
      const pdf = await page.pdf({format:"A4", margin:{left:"10mm",right:"10mm",top:"10mm",bottom:"10mm"}});
      expect(pdf.subarray(0,5).toString()).toBe("%PDF-");
      expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length).toBe(1);
    }
  } finally {
    await browser.close();
  }
}, 60000);
