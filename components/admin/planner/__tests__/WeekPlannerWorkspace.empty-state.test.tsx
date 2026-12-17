/**
 * @vitest-environment jsdom
 * SCE-PLANNER-UX-08-06R2 — workspace must not swallow Liste filtered-empty state.
 */

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import WeekPlannerWorkspace from "../WeekPlannerWorkspace";
import type { WeekplannerMatchItem, WeekplannerWeek } from "@/lib/weekplanner/types";
import { annotateWeekplannerConflicts } from "@/lib/weekplanner/conflict-detection";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("../PlannerWeekChromeBridge", () => ({
  usePublishPlannerWeekChrome: () => vi.fn(),
}));

const PITCH = {
  facilityResourceId: "p1",
  facilityId: "f1",
  code: "STADION_A",
  name: "Hauptfeld A",
  facilityName: "Hauptfeld",
  resourceType: "HALF_PITCH" as const,
  occupancyBeforeMinutes: 15,
  occupancyAfterMinutes: 0,
};

function matchItem(): WeekplannerMatchItem {
  return {
    id: "match:1",
    tenantId: "t1",
    type: "MATCH",
    startAt: new Date("2026-10-09T18:30:00.000Z"),
    endAt: new Date("2026-10-09T20:30:00.000Z"),
    canonicalStartAt: new Date("2026-10-09T18:30:00.000Z"),
    canonicalEndAt: new Date("2026-10-09T20:30:00.000Z"),
    timeOverridden: false,
    title: "Senioren 40+ vs FC Birsfelden",
    teamNames: ["Senioren 40+"],
    teamSeasonId: "ts-senioren-40",
    opponentName: "FC Birsfelden",
    pitchAllocations: [PITCH],
    dressingRoomAllocations: [],
    awayDressingRoomAllocations: [],
    canonicalPitchAllocations: [PITCH],
    canonicalDressingRoomAllocations: [],
    pitchOverridden: false,
    dressingRoomOverridden: false,
    conflicts: [],
    dressingRoomOccupancyMode: "DEFAULT",
    dressingRoomOccupancyBeforeMinutes: null,
    dressingRoomOccupancyAfterMinutes: null,
    dressingRoomResolvedBeforeMinutes: 0,
    dressingRoomResolvedAfterMinutes: 0,
    eventId: "e1",
    eventSource: "SFV",
    homeAway: "HOME",
    homeSide: { displayName: "Senioren 40+", logoUrl: null, isOwnTeam: true },
    awaySide: { displayName: "FC Birsfelden", logoUrl: null, isOwnTeam: false },
  };
}

function week(): WeekplannerWeek {
  return {
    param: "2026-10-05",
    previousParam: "2026-09-28",
    nextParam: "2026-10-12",
    weekNumberLabel: "KW 40",
    rangeLabel: "5.–11. Okt. 2026",
    days: [{ dayKey: "2026-10-09", items: annotateWeekplannerConflicts([matchItem()]) }],
  };
}

describe("WeekPlannerWorkspace empty states", () => {
  it("lists only missing allocations with local 24-hour times and protects read-only users", () => {
    render(<WeekPlannerWorkspace week={week()} timezone="Europe/Zurich" />);
    const panel = screen.getByTestId("weekplanner-incomplete-summary");
    expect(panel).toHaveTextContent("Heimkabine · Gastkabine");
    expect(panel).toHaveTextContent("20:30");
    expect(panel.querySelector("button")).toBeNull();
  });

  it("renders Liste filtered-empty copy when filters exclude all items but the week has activities", async () => {
    render(
      <WeekPlannerWorkspace
        week={week()}
        urlState={{
          week: "2026-10-05",
          perspective: "liste",
          activity: "spiele",
          team: "ts-unrelated",
          facility: null,
          search: "",
          conflictsOnly: false,
          resourceCategory: "pitch",
          resourceFilterIds: null,
        }}
      />,
    );

    expect(screen.queryByTestId("weekplanner-incomplete-summary")).toBeNull();
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(await screen.findByText("Keine passenden Einträge")).toBeInTheDocument();
    expect(screen.getByText(/Für die aktuellen Filter/)).toBeInTheDocument();
    expect(screen.getByTestId("planning-hub-filtered-empty-reset")).toBeInTheDocument();
    expect(screen.queryByText("Keine Planungseinträge")).not.toBeInTheDocument();
  });

  it("combines both sides and field in one read-only day, returning to the week without navigation", async () => {
    render(<WeekPlannerWorkspace week={week()} />);
    fireEvent.click(screen.getByRole("button", { name: /Freitag/i }));
    const board = screen.getByTestId("daily-allocation-board");
    expect(board).toHaveTextContent("20:30–22:30");
    expect(board).toHaveTextContent("Hauptfeld A");
    expect(board).toHaveTextContent("Senioren 40+ – FC Birsfelden");
    expect(within(within(board).getByText("Heimkabine").parentElement!).getByText("–")).toBeVisible();
    expect(within(within(board).getByText("Gastkabine").parentElement!).getByText("–")).toBeVisible();
    expect(board.querySelector("button")).toBeNull();
    expect(screen.getByRole("region", {name:"Belegung"})).toBeInTheDocument();
    expect(await screen.findByText("20:15–22:30")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Woche" }));
    expect(screen.queryByTestId("daily-allocation-board")).toBeNull();
    expect(screen.getByTestId("weekplanner-incomplete-summary")).toBeInTheDocument();
  });

  it("renders real reservation windows on separate lanes and reuses a lane at handover", () => {
    const a = matchItem();
    const b = { ...a, id: "match:2", title: "Junioren", startAt:new Date("2026-10-09T19:30:00Z"),endAt:new Date("2026-10-09T21:00:00Z") };
    const c = { ...a, id: "match:3", title: "Senioren", startAt:new Date("2026-10-09T20:45:00Z"),endAt:new Date("2026-10-09T21:30:00Z") };
    const value = week();
    value.days[0].items = [a,b,c];
    render(<WeekPlannerWorkspace dayFirst week={value} />);
    expect(screen.getByTestId("daily-allocation-board")).toBeVisible();
    const bars = screen.getAllByRole("button", { name: /^Hauptfeld A ·/ });
    expect(bars.map(b=>b.style.top)).toEqual(["3px","41px","3px"]);
    expect(bars[0].getAttribute("aria-label")).toContain("20:15–22:30");
    const target = document.getElementById("allocation-match:2")!;
    target.scrollIntoView = vi.fn();
    fireEvent.click(bars[1]);
    expect(document.activeElement?.id).toBe("allocation-match:2");
  });

  it("shows both room reservations with one match and no allocation controls to a reader", () => {
    const value = week();
    const item = matchItem();
    item.dressingRoomAllocations = [{ ...PITCH, facilityResourceId:"g1", name:"G1", resourceType:"DRESSING_ROOM" }];
    item.awayDressingRoomAllocations = [{ ...PITCH, facilityResourceId:"g2", name:"G2", resourceType:"DRESSING_ROOM" }];
    value.days[0].items = [item];
    render(<WeekPlannerWorkspace week={value} dayFirst />);
    const board = screen.getByTestId("daily-allocation-board");
    expect(within(within(board).getByText("Heimkabine").parentElement!).getByText("G1")).toBeVisible();
    expect(within(within(board).getByText("Gastkabine").parentElement!).getByText("G2")).toBeVisible();
    expect(board).toHaveTextContent("Bereit");
    expect(board.querySelector("button")).toBeNull();
    expect(screen.getAllByRole("button",{name:/^G[12] ·/})).toHaveLength(2);
  });

  it("renders genuine empty-week state when the week has no items", () => {
    render(
      <WeekPlannerWorkspace
        week={{ ...week(), days: week().days.map((d) => ({ ...d, items: [] })) }}
        urlState={{
          week: "2026-10-05",
          perspective: "liste",
          activity: "alle",
          team: null,
          facility: null,
          search: "",
          conflictsOnly: false,
          resourceCategory: "pitch",
          resourceFilterIds: null,
        }}
      />,
    );

    expect(screen.getByText("Keine Planungseinträge")).toBeInTheDocument();
    expect(screen.queryByText("Keine passenden Einträge")).not.toBeInTheDocument();
  });
});
