import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import BillingPanel from "@/components/admin/billing/shell/BillingPanel";
import BillingMetricTile from "@/components/admin/billing/shell/BillingMetricTile";
import BillingPageHeader from "@/components/admin/billing/shell/BillingPageHeader";
import BillingDetailGrid, { BillingDefinitionList, BillingDefinitionItem } from "@/components/admin/billing/shell/BillingDetailGrid";
import BillingEmptyState from "@/components/admin/billing/shell/BillingEmptyState";
import VereinsleitungKpiCard from "@/components/admin/vereinsleitung/VereinsleitungKpiCard";
import VereinsleitungMeetingsCard from "@/components/admin/vereinsleitung/VereinsleitungMeetingsCard";
import SceClubDevelopmentSectionShell from "@/components/admin/club-development/SceClubDevelopmentSectionShell";
import type { MeetingListItem } from "@/lib/meetings/queries";
import { bundleStyles } from "./copper-white-fixture-css";

vi.mock("@/components/sce/navigation/IntentLink", () => ({
  default: ({ href, children, className }: React.ComponentProps<"a">) => <a href={href} className={className}>{children}</a>,
}));

const executablePath = [chromium.executablePath(), "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);
const reference = "CH".repeat(38);
const meeting = {
  id:"meeting", slug:"example", title:"Vereinssitzung".repeat(6),
  meetingDate:new Date("2026-12-21T10:00:00Z"), status:"PLANNED", attendeeCount:14,
} as MeetingListItem;

function fixture() {
  return renderToStaticMarkup(
    <main lang="de" className="sce-warm-layout space-y-4" data-sce-theme="white" style={{maxWidth:1180,padding:16,margin:"auto"}}>
      <BillingPageHeader title={reference} size="hero" actions={<button>Rechnung prüfen</button>} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {["Offene Forderungen","Überfällig","Bezahlt diesen Monat","Gutschriften"].map(label => (
          <BillingMetricTile key={label} label={label} value="CHF 12’345’678.90" icon={<span>+</span>} />
        ))}
      </div>
      <BillingDetailGrid>
        <BillingPanel title="Vertrag">
          <BillingDefinitionList>
            <BillingDefinitionItem label="Vertragsnummer">{reference}</BillingDefinitionItem>
            <BillingDefinitionItem label="Kontakt">{"team".repeat(14)}@example.invalid</BillingDefinitionItem>
          </BillingDefinitionList>
        </BillingPanel>
        <BillingEmptyState title="Keine Rechnungen" description="Keine Einträge für diesen Zeitraum." />
      </BillingDetailGrid>
      <VereinsleitungKpiCard items={[{label:"Pendenzen",value:12,href:"/tasks",note:"Offene Aufgaben",trend:"alert"}]} />
      <VereinsleitungMeetingsCard meetings={[meeting]} />
      <SceClubDevelopmentSectionShell title={"Sitzung".repeat(12)} href="/all" linkLabel="Alle anzeigen">
        <p>Keine weiteren Einträge</p>
      </SceClubDevelopmentSectionShell>
    </main>
  );
}

it.skipIf(!executablePath)("keeps long billing and leadership records legible without clipping", async () => {
  const css = await bundleStyles();
  const browser = await chromium.launch({executablePath});
  try {
    const page = await browser.newPage({serviceWorkers:"block", reducedMotion:"reduce"});
    await page.route("**/*", route => route.abort());
    await page.setContent("<!doctype html>" + fixture());
    await page.addStyleTag({content:css});
    for (const width of [320,390,768,1024,1440,2560]) {
      await page.setViewportSize({width,height:900});
      expect(await page.evaluate(() => document.documentElement.scrollWidth), "width "+width).toBeLessThanOrEqual(width);
      expect(await page.locator("h1, h2, dd, p, a").evaluateAll(els => els
        .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.textContent)), "clipped at "+width).toEqual([]);
      expect(await page.getByText("CHF 12’345’678.90",{exact:true}).count()).toBe(4);
      expect(await page.getByText(meeting.title,{exact:true}).isVisible()).toBe(true);
      expect(await page.getByRole("link").evaluateAll(links => links.length >= 4 &&
        links.every(el => el.getBoundingClientRect().height >= 44))).toBe(true);
    }
  } finally {
    await browser.close();
  }
},60000);
