/**
 * @vitest-environment jsdom
 */

import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildClubIdentity } from "@/lib/sporting-activity-design/club-identity";
import PersonalKalenderMonthWorkspace from "../PersonalKalenderMonthWorkspace";
import type { NormalizedCalendarItem } from "@/lib/personal-agenda/normalized-calendar-item-types";

vi.mock("@/lib/personal-agenda/use-personal-calendar-layout-mode", () => ({
  usePersonalCalendarLayoutMode: vi.fn(() => "desktop-grid"),
}));

vi.mock("next-intl", () => ({
  useLocale: () => "de",
  useTranslations: () => (key: string, values?: { count?: number; title?: string }) => {
    if (key === "dayAriaActivitiesCount" && values?.count != null) {
      return `${values.count} Termine`;
    }
    if (key === "dayAriaOneActivityNamed" && values?.title) {
      return `1 Termin: ${values.title}`;
    }
    const map: Record<string, string> = {
      showMoreActivities: "+" + values?.count + " weitere",
      showFewerActivities: "Weniger",
      today: "Heute",
      previousMonth: "Vorheriger Monat",
      nextMonth: "Nächster Monat",
      selected: "ausgewählt",
      ariaMonthGrid: "Kalender Monatsraster",
      weekdayMon: "Mo",
      weekdayTue: "Di",
      weekdayWed: "Mi",
      weekdayThu: "Do",
      weekdayFri: "Fr",
      weekdaySat: "Sa",
      weekdaySun: "So",
      filterGroupAria: "Filter",
      dueShort: "Fällig",
      mobileEmptyDay: "Keine Termine oder Aufgaben an diesem Tag.",
      mobileSelectedDayAgendaAria: "Agenda",
      legendTraining: "Training",
      legendMatch: "Spiel",
      legendTournament: "Turnier",
      legendEvent: "Veranstaltung",
    };
    return map[key] ?? key;
  },
}));

const navigation = {
  previousMonthHref: "/dashboard/kalender?monat=2026-08",
  nextMonthHref: "/dashboard/kalender?monat=2026-10",
  todayHref: "/dashboard/kalender?monat=2026-09",
};

const filterLinks = [
  { key: "alle", label: "Alle", href: "/dashboard/kalender?quelle=alle", active: true },
  { key: "termine", label: "Termine", href: "/dashboard/kalender?quelle=termine", active: false },
  { key: "aufgaben", label: "Aufgaben", href: "/dashboard/kalender?quelle=aufgaben", active: false },
];

function normalized(
  overrides: Partial<NormalizedCalendarItem> & Pick<NormalizedCalendarItem, "id" | "semanticType">,
): NormalizedCalendarItem {
  return {
    sourceType: "event",
    sourceId: overrides.id.split(":")[1] ?? "1",
    title: "Training block",
    startAt: new Date("2026-09-23T15:00:00.000Z"),
    allDay: false,
    deepLink: "/dashboard/training/sessions/1/edit",
    iconKey: null,
    typeLabel: "Training",
    ariaLabel: "Training, 17:00, F2",
    ...overrides,
  };
}

describe("SCE-CALENDAR-UX-04 — accessibility & responsive contracts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-27T10:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("exposes aria-current on today and aria-pressed on selected day controls", () => {
    render(
      <PersonalKalenderMonthWorkspace
        monthParam="2026-09"
        timeZone="Europe/Zurich"
        itemsByDayKey={{}}
        timeLabelById={{}}
        navigation={navigation}
        filterLinks={filterLinks}
      />,
    );

    const todayControl = screen.getByTestId("programme-calendar-day-2026-09-27");
    expect(todayControl).toHaveAttribute("aria-pressed", "true");
    expect(todayControl.querySelector("time")).toHaveAttribute("aria-current", "date");
  });

  it("uses meaningful event link accessible names on micro tiles", () => {
    const dayKey = "2026-09-23";
    render(
      <PersonalKalenderMonthWorkspace
        monthParam="2026-09"
        timeZone="Europe/Zurich"
        itemsByDayKey={{
          [dayKey]: [
            normalized({
              id: "training:1",
              semanticType: "TRAINING",
              title: "F2",
            }),
          ],
        }}
        timeLabelById={{ "training:1": "17:00" }}
        navigation={navigation}
        filterLinks={filterLinks}
      />,
    );

    expect(screen.getByRole("link", { name: /Details öffnen/ })).toHaveAttribute(
      "href",
      "/dashboard/training/sessions/1/edit",
    );
  });

  it("uses the current crest for training, preserves fixture order and keeps tasks neutral", () => {
    const tenant = buildClubIdentity({ displayName: "Away", logoUrl: "/away.png" });
    const home = buildClubIdentity({ displayName: "Home", logoUrl: "/home.png" });
    const match = normalized({
      id: "event:match", semanticType: "MATCH", typeLabel: "Spiel", title: "Home",
      endAt: new Date("2026-09-23T16:30:00Z"),
      canonicalPresentation: {
        kind: "MATCH", activityId: "match", resourceKey: "event:match", typeLabel: "Spiel",
        fixture: { home, away: tenant, homeLeftAwayRightInvariant: true },
        schedule: { startAt: "2026-09-23T15:00:00Z" }, location: { mode: "AWAY" }, result: null,
        route: { resourceKey: "event:match", consumeHref: null, manageHref: null },
      },
    });
    render(<PersonalKalenderMonthWorkspace
      tenantClub={tenant} monthParam="2026-09" timeZone="Europe/Zurich"
      itemsByDayKey={{ "2026-09-23": [
        match, normalized({ id: "task:1", semanticType: "TASK" }),
        normalized({ id: "training:1", semanticType: "TRAINING" }),
      ] }}
      timeLabelById={{}} navigation={navigation} filterLinks={filterLinks}
    />);
    expect(screen.getAllByText("Away")).toHaveLength(2);
    const logos = (id: string) => Array.from(screen.getByTestId("programme-calendar-entry-" + id)
      .querySelectorAll("img"), (img) => img.getAttribute("src"));
    const matchLink = screen.getByTestId("programme-calendar-entry-event:match");
    expect(matchLink).toHaveTextContent("17:00");
    expect(matchLink).not.toHaveTextContent("18:30");
    expect(matchLink).toHaveAccessibleName(/17:00.*18:30.*Home.*Away/);
    expect(logos("event:match")).toEqual(["/home.png", "/away.png"]);
    expect(logos("task:1")).toEqual([]);
    expect(logos("training:1")).toEqual(["/away.png"]);
    const crest = screen.getByTestId("programme-calendar-entry-training:1").querySelector("img")!;
    fireEvent.error(crest);
    expect(logos("training:1")).toEqual([]);
  });

  it("opens the full day for a single long training and leaves a lone task quiet", () => {
    const title = "Juniorinnen U17 Regionalauswahl Nordwestschweiz";
    render(<PersonalKalenderMonthWorkspace
      monthParam="2026-09" timeZone="Europe/Zurich"
      itemsByDayKey={{
        "2026-09-23": [normalized({ id: "training:1", title, semanticType: "TRAINING" })],
        "2026-09-24": [normalized({ id: "task:1", semanticType: "TASK" })],
      }}
      timeLabelById={{}} navigation={navigation} filterLinks={filterLinks}
    />);
    expect(screen.queryByTestId("programme-calendar-overflow-2026-09-24")).toBeNull();
    const toggle = screen.getByTestId("programme-calendar-overflow-2026-09-23");
    const panel = document.querySelector("dialog")!;
    panel.showModal = () => panel.setAttribute("open", "");
    fireEvent.click(toggle);
    expect(screen.getByRole("dialog")).toHaveTextContent(title);
  });

  it("exposes programme-style overflow affordance on desktop grid", () => {
    const dayKey = "2026-09-23";
    const items = Array.from({ length: 8 }).map((_, index) =>
      normalized({
        id: `event:${index}`,
        semanticType: "TRAINING",
        title: `Item ${index}`,
        deepLink: "/training/" + index,
      }),
    );

    render(
      <PersonalKalenderMonthWorkspace
        monthParam="2026-09"
        timeZone="Europe/Zurich"
        itemsByDayKey={{ [dayKey]: items }}
        timeLabelById={Object.fromEntries(items.map((item) => [item.id, "17:00"]))}
        navigation={navigation}
        filterLinks={filterLinks}
      />,
    );

    expect(screen.getByTestId(`programme-calendar-overflow-${dayKey}`)).toHaveTextContent(
      /weitere/,
    );
    const toggle = screen.getByTestId(`programme-calendar-overflow-${dayKey}`);
    expect(document.querySelector("button a, button button")).toBeNull();
    expect(document.querySelector('a[href="/training/7"]')).toBeNull();
    const panel = document.querySelector("dialog")!;
    panel.showModal = () => panel.setAttribute("open", "");
    fireEvent.click(toggle);
    expect(screen.getByRole("dialog")).toBe(panel);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId(`programme-calendar-day-${dayKey}`)).toHaveAttribute("aria-pressed", "true");
    expect(document.querySelector('a[href="/training/7"]')).toBeTruthy();
    fireEvent(panel, new Event("close"));
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(document.querySelector('a[href="/training/7"]')).toBeNull();
  });
});

describe("SCE-CALENDAR-UX-04 — mobile compact month + agenda", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-27T10:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders canonical engine grid and selected-day mobile agenda", async () => {
    const { usePersonalCalendarLayoutMode } = await import(
      "@/lib/personal-agenda/use-personal-calendar-layout-mode"
    );
    vi.mocked(usePersonalCalendarLayoutMode).mockReturnValue("mobile-compact");

    const dayKey = "2026-09-23";
    render(
      <PersonalKalenderMonthWorkspace
        monthParam="2026-09"
        timeZone="Europe/Zurich"
        itemsByDayKey={{
          [dayKey]: [
            normalized({
              id: "training:1",
              semanticType: "TRAINING",
            }),
          ],
        }}
        timeLabelById={{ "training:1": "17:00" }}
        navigation={navigation}
        filterLinks={filterLinks}
      />,
    );

    expect(screen.getByTestId("personal-kalender-month-workspace")).toHaveAttribute(
      "data-layout-mode",
      "mobile-compact",
    );
    expect(screen.getByTestId("sce-calendar-engine")).toBeTruthy();
    expect(screen.getByTestId("personal-kalender-month-grid")).toBeTruthy();
    expect(screen.getByTestId("personal-kalender-mobile-day-agenda")).toBeTruthy();
    fireEvent.click(screen.getByTestId("personal-calendar-day-2026-09-22"));
    expect(screen.getByTestId("personal-kalender-mobile-empty-day")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("personal-calendar-day-2026-09-23"));
    const agenda = screen.getByTestId("personal-kalender-mobile-day-agenda");
    expect(within(agenda).getByRole("link", { name: /Training/ })).toHaveAttribute(
      "href", "/dashboard/training/sessions/1/edit",
    );
  });

  it("shows compact empty state for selected day without items", async () => {
    const { usePersonalCalendarLayoutMode } = await import(
      "@/lib/personal-agenda/use-personal-calendar-layout-mode"
    );
    vi.mocked(usePersonalCalendarLayoutMode).mockReturnValue("mobile-compact");

    render(
      <PersonalKalenderMonthWorkspace
        monthParam="2026-08"
        timeZone="Europe/Zurich"
        itemsByDayKey={{}}
        timeLabelById={{}}
        navigation={navigation}
        filterLinks={filterLinks}
      />,
    );

    expect(screen.getByTestId("personal-kalender-mobile-empty-day").textContent).toContain(
      "Keine Termine oder Aufgaben",
    );
  });
});
