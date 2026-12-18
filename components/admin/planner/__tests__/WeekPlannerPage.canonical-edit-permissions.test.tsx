/**
 * @vitest-environment jsdom
 *
 * PLANNING-RESOURCE-UX-01-V — focused permission verification for
 * Wochenplaner canonical edit gating (Planning Hub Liste activation path).
 */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, describe, expect, it, vi } from "vitest";
import DailyAllocationBoard from "../DailyAllocationBoard";
import { canDomainManagePlannerItem, canOpenPlannerCanonicalEditor } from "@/lib/planning-hub/planner-canonical-edit-access";
import WeekPlannerPage from "@/components/admin/planner/WeekPlannerPage";
import type { WeekplannerWeek } from "@/lib/weekplanner/types";
import { WEEKPLANNER_DRESSING_OCCUPANCY_STUB } from "@/lib/weekplanner/test-fixtures";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: { danger: vi.fn() } }),
}));

beforeAll(async () => {
  // Compile the real list before timing user interactions in this permission suite.
  await import("@/components/admin/planning-hub/PlanningHubListeView");
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("min-width: 768px"),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

const FACILITY_GROUPS = { PITCH_HALL: [], DRESSING_ROOM: [] };

const LISTE_URL = {
  week: "2026-38",
  perspective: "liste" as const,
  activity: "alle" as const,
  team: null,
  facility: null,
    search: "",
  conflictsOnly: false,
  resourceCategory: "pitch" as const,
  resourceFilterIds: null,
};

function makeWeek(items: WeekplannerWeek["days"][0]["items"]): WeekplannerWeek {
  return {
    param: "2026-38",
    previousParam: "2026-37",
    nextParam: "2026-39",
    weekNumberLabel: "KW 38",
    rangeLabel: "Montag 21. Sep – Sonntag 27. Sep 2026",
    days: [
      {
        dayKey: "2026-09-22",
        items,
      },
      ...["2026-09-23", "2026-09-24", "2026-09-25", "2026-09-26", "2026-09-27", "2026-09-21"].map(
        (dayKey) => ({ dayKey, items: [] }),
      ),
    ],
  };
}

const TRAINING_ITEM = {
  id: "train-1",
  tenantId: "tenant-1",
  type: "TRAINING" as const,
  startAt: new Date("2026-09-22T16:00:00.000Z"),
  endAt: new Date("2026-09-22T17:30:00.000Z"),
  canonicalStartAt: new Date("2026-09-22T16:00:00.000Z"),
  canonicalEndAt: new Date("2026-09-22T17:30:00.000Z"),
  title: "E3 Training",
  teamNames: ["E3"],
  pitchAllocations: [],
  dressingRoomAllocations: [],
  canonicalPitchAllocations: [],
  canonicalDressingRoomAllocations: [],
  pitchOverridden: false,
  dressingRoomOverridden: false,
  timeOverridden: false,
  conflicts: [],
  trainingSeriesId: "series-1",
  trainingSessionId: "session-1",
  teamSeasonId: "ts-1",
  ...WEEKPLANNER_DRESSING_OCCUPANCY_STUB,
};

const MATCH_ITEM = {
  id: "match-1",
  tenantId: "tenant-1",
  type: "MATCH" as const,
  startAt: new Date("2026-09-22T14:00:00.000Z"),
  endAt: new Date("2026-09-22T16:00:00.000Z"),
  canonicalStartAt: new Date("2026-09-22T14:00:00.000Z"),
  canonicalEndAt: new Date("2026-09-22T16:00:00.000Z"),
  title: "Heimspiel vs. FC Test",
  teamNames: ["E3"],
  pitchAllocations: [],
  dressingRoomAllocations: [],
  awayDressingRoomAllocations: [],
  canonicalPitchAllocations: [],
  canonicalDressingRoomAllocations: [],
  pitchOverridden: false,
  dressingRoomOverridden: false,
  timeOverridden: false,
  conflicts: [],
  eventId: "event-1",
  teamSeasonId: "ts-1",
  homeAway: "HOME" as const,
  opponentName: "FC Test",
  eventSource: "MANUAL",
  homeSide: { displayName: "FC Allschwil 1", logoUrl: null, isOwnTeam: true },
  awaySide: { displayName: "FC Test", logoUrl: null, isOwnTeam: false },
  publicationVisibility: {
    websiteVisible: false,
    infoboardVisible: true,
    homepageVisible: false,
    wochenplanVisible: true,
    trainingsplanVisible: false,
    teamPageVisible: false,
  },
  ...WEEKPLANNER_DRESSING_OCCUPANCY_STUB,
};

const TOURNAMENT_ITEM = {
  id: "tournament-1",
  tenantId: "tenant-1",
  type: "TOURNAMENT" as const,
  startAt: new Date("2026-09-22T09:00:00.000Z"),
  endAt: new Date("2026-09-22T17:00:00.000Z"),
  canonicalStartAt: new Date("2026-09-22T09:00:00.000Z"),
  canonicalEndAt: new Date("2026-09-22T17:00:00.000Z"),
  title: "Juniorenturnier",
  teamNames: ["E3"],
  pitchAllocations: [],
  dressingRoomAllocations: [],
  canonicalPitchAllocations: [],
  canonicalDressingRoomAllocations: [],
  pitchOverridden: false,
  dressingRoomOverridden: false,
  timeOverridden: false,
  conflicts: [],
  eventId: "event-2",
  homeAway: "HOME" as const,
  teamSeasonIds: [],
  participantAllocations: [],
  ...WEEKPLANNER_DRESSING_OCCUPANCY_STUB,
};

const ALL_ITEMS = [TRAINING_ITEM, MATCH_ITEM, TOURNAMENT_ITEM];

async function openListeBearbeiten(
  user: ReturnType<typeof userEvent.setup>,
  itemId: string,
) {
  await user.click(screen.getByTestId(`planning-hub-liste-row-menu-${itemId}`));
  await user.click(screen.getByTestId(`planning-hub-liste-action-edit-${itemId}`));
}

describe("WeekPlannerPage — Planung bearbeiten permission gating", () => {
  it("TRAININGS_MANAGE only: Training opens editor, Match/Tournament do not", async () => {
    const user = userEvent.setup();
    render(
      <WeekPlannerPage
        week={makeWeek(ALL_ITEMS)}
        todayParam="2026-38"
        activePlanId={null}
        canManagePlans
        urlState={LISTE_URL}
        canonicalEditing={{
          canManageTrainings: true,
          canManageEvents: false,
          canViewTrainings: true,
          canViewEvents: false,
          canManageAllocations: false,
          facilityGroupsByAllocationGroup: FACILITY_GROUPS,
        }}
      />,
    );
    await screen.findByTestId("planning-hub-liste", {}, { timeout: 4000 });

    await user.click(screen.getByTestId("weekplanner-item-training"));
    expect(await screen.findByTestId("planning-hub-liste-operational-panel-train-1")).toBeInTheDocument();
    expect(screen.queryByTestId("weekplanner-canonical-editor")).toBeNull();

    await openListeBearbeiten(user, "train-1");
    expect(await screen.findByTestId("planning-hub-liste-operational-panel-train-1")).toBeInTheDocument();
    expect(screen.getByTestId("planning-hub-liste-training-pitch-train-1")).toBeInTheDocument();

    await user.click(screen.getByTestId("weekplanner-item-training"));
    expect(screen.queryByTestId("planning-hub-liste-operational-panel-train-1")).toBeNull();
    await user.click(screen.getByTestId("weekplanner-item-match"));
    expect(screen.queryByTestId("weekplanner-canonical-editor")).toBeNull();
    await user.click(screen.getByTestId("weekplanner-item-tournament"));
    expect(screen.queryByTestId("weekplanner-canonical-editor")).toBeNull();
  });

  it("EVENTS_MANAGE only: Match/Tournament open editor, Training does not", async () => {
    const user = userEvent.setup();
    render(
      <WeekPlannerPage
        week={makeWeek(ALL_ITEMS)}
        todayParam="2026-38"
        activePlanId={null}
        canManagePlans
        urlState={LISTE_URL}
        canonicalEditing={{
          canManageTrainings: false,
          canManageEvents: true,
          canViewTrainings: false,
          canViewEvents: true,
          canManageAllocations: false,
          facilityGroupsByAllocationGroup: FACILITY_GROUPS,
        }}
      />,
    );
    await screen.findByTestId("planning-hub-liste", {}, { timeout: 4000 });

    await user.click(screen.getByTestId("weekplanner-item-training"));
    expect(screen.queryByTestId("weekplanner-canonical-editor")).toBeNull();

    await openListeBearbeiten(user, "match-1");
    expect(await screen.findByTestId("matchcenter-open-points-panel")).toBeInTheDocument();
  });

  it("both TRAININGS_MANAGE + EVENTS_MANAGE: all entity types open editor", async () => {
    const user = userEvent.setup();
    render(
      <WeekPlannerPage
        week={makeWeek(ALL_ITEMS)}
        todayParam="2026-38"
        activePlanId={null}
        canManagePlans
        urlState={LISTE_URL}
        canonicalEditing={{
          canManageTrainings: true,
          canManageEvents: true,
          canViewTrainings: true,
          canViewEvents: true,
          canManageAllocations: false,
          facilityGroupsByAllocationGroup: FACILITY_GROUPS,
        }}
      />,
    );
    await screen.findByTestId("planning-hub-liste", {}, { timeout: 4000 });

    const typeActivator: Record<string, string> = {
      "train-1": "weekplanner-item-training",
      "match-1": "weekplanner-item-match",
      "tournament-1": "weekplanner-item-tournament",
    };
    for (const itemId of ["train-1", "match-1", "tournament-1"]) {
      await openListeBearbeiten(user, itemId);
      if (itemId === "match-1") {
        expect(await screen.findByTestId("matchcenter-open-points-panel")).toBeInTheDocument();
      } else {
        expect(await screen.findByTestId(`planning-hub-liste-operational-panel-${itemId}`)).toBeInTheDocument();
      }
      await user.click(screen.getByTestId(typeActivator[itemId]));
    }
  });

  it("PLANNING_ALLOCATIONS_MANAGE only: Match opens operational panel from Liste menu", async () => {
    const user = userEvent.setup();
    render(
      <WeekPlannerPage
        week={makeWeek([MATCH_ITEM])}
        todayParam="2026-38"
        activePlanId={null}
        canManagePlans
        urlState={LISTE_URL}
        canonicalEditing={{
          canManageTrainings: false,
          canManageEvents: false,
          canManageAllocations: true,
          canViewTrainings: true,
          canViewEvents: true,
          facilityGroupsByAllocationGroup: FACILITY_GROUPS,
        }}
      />,
    );
    await screen.findByTestId("planning-hub-liste", {}, { timeout: 4000 });

    await user.click(screen.getByTestId("planning-hub-liste-row-menu-match-1"));
    await user.click(screen.getByTestId("planning-hub-liste-action-pitch-match-1"));
    expect(await screen.findByTestId("matchcenter-open-points-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("weekplanner-canonical-editor")).toBeNull();
  });

  it("no canonicalEditing: canonical editor never opens", async () => {
    const user = userEvent.setup();
    render(
      <WeekPlannerPage
        week={makeWeek(ALL_ITEMS)}
        todayParam="2026-38"
        activePlanId={null}
        canManagePlans
        urlState={LISTE_URL}
      />,
    );
    await screen.findByTestId("planning-hub-liste", {}, { timeout: 4000 });

    await user.click(screen.getByTestId("weekplanner-item-training"));
    expect(await screen.findByTestId("planning-hub-liste-operational-panel-train-1")).toBeInTheDocument();
    expect(screen.queryByTestId("weekplanner-canonical-editor")).toBeNull();
  });

  it("alternative plan active: canonical editor not used from Liste", async () => {
    const user = userEvent.setup();
    render(
      <WeekPlannerPage
        week={makeWeek(ALL_ITEMS)}
        todayParam="2026-38"
        activePlanId="plan-alt"
        canManagePlans
        urlState={LISTE_URL}
        canonicalEditing={{
          canManageTrainings: true,
          canManageEvents: true,
          canViewTrainings: true,
          canViewEvents: true,
          canManageAllocations: false,
          facilityGroupsByAllocationGroup: FACILITY_GROUPS,
        }}
        overrideEditing={{
          planId: "plan-alt",
          planName: "Alt",
          overridesByKey: {},
          facilityGroupsByAllocationGroup: FACILITY_GROUPS,
        }}
      />,
    );
    await screen.findByTestId("planning-hub-liste", {}, { timeout: 4000 });

    await user.click(screen.getByTestId("weekplanner-item-training"));
    expect(await screen.findByTestId("planning-hub-liste-operational-panel-train-1")).toBeInTheDocument();
    expect(screen.queryByTestId("weekplanner-canonical-editor")).toBeNull();
    await user.click(screen.getByTestId("planning-hub-liste-row-menu-train-1"));
    expect(screen.queryByTestId("planning-hub-liste-action-edit-train-1")).toBeNull();
    expect(screen.getByText(/Betriebsplan-Editor/)).toBeInTheDocument();
  });
});

describe("Daily allocation controls by capability", () => {
  it.each([
    ["viewer", false, false, false, 0],
    ["training manager", true, false, false, 2],
    ["event manager", false, true, false, 7],
    ["allocation coordinator", false, false, true, 7],
  ] as const)("%s sees only permitted resource controls", async (_, canManageTrainings, canManageEvents, canManageAllocations, count) => {
    const edit = vi.fn();
    const access = { canManageTrainings, canManageEvents, canManageAllocations };
    const clubEvent = {
      ...TRAINING_ITEM, id: "club-event", type: "VERANSTALTUNG" as const, title: "Vereinsfest",
      eventId: "ev3", allDay: true, location: "Clubhaus", teamSeasonId: null,
    };
    render(<DailyAllocationBoard week={makeWeek([...ALL_ITEMS, clubEvent])} selectedDay="2026-09-22"
      locale="de-CH" timezone="Europe/Zurich" tenantClubName="FC Muster" tenantLogoUrl={null}
      canMove={item => canDomainManagePlannerItem(item, access)} canEdit={item => canOpenPlannerCanonicalEditor(item, access)} onEdit={edit} onConflict={vi.fn()}>
      {null}
    </DailyAllocationBoard>);
    expect(screen.queryAllByRole("button", { name: /zuteilen/ })).toHaveLength(count);
    expect(screen.queryAllByRole("button", {name:/Verschieben ·/})).toHaveLength(canManageEvents ? 2 : canManageTrainings ? 1 : 0);
    expect(screen.getByText("Ganztägig")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /zuteilen · Vereinsfest/ })).toHaveLength(canManageEvents ? 2 : 0);
    expect(screen.queryAllByRole("button", { name: /zuteilen · Juniorenturnier/ })).toHaveLength(canManageEvents || canManageAllocations ? 2 : 0);
    if (canManageEvents || canManageAllocations) {
      const user = userEvent.setup();
      await user.click(screen.getByRole("button", { name: /Gastkabine zuteilen/ }));
      expect(edit).toHaveBeenCalledWith(MATCH_ITEM, "away-room");
      await user.click(screen.getByRole("button", { name: /Heimkabine zuteilen/ }));
      expect(edit).toHaveBeenLastCalledWith(MATCH_ITEM, "home-room");
    } else {
      expect(screen.queryByRole("button", { name: /kabine zuteilen/ })).toBeNull();
    }
  });
});

it("isolates conflicts without marking unrelated pitches and restores the other activities", async () => {
  const clash = {
    ...MATCH_ITEM, matchStatus:"SCHEDULED", eventSource:"SFV",
    dressingRoomAllocations:[{facilityResourceId:"g1",facilityId:"f",facilityName:"Sportplatz",code:"G1",name:"Heim 1",occupancyBeforeMinutes:30,occupancyAfterMinutes:30}],
    conflicts:[{facilityResourceId:"g1",facilityResourceName:"Heim 1",partnerTitle:"Junioren D",overlapStartAt:new Date("2026-09-22T13:30Z"),overlapEndAt:new Date("2026-09-22T14:00Z")}],
  };
  const review=vi.fn();
  const user=userEvent.setup();
  render(<DailyAllocationBoard week={makeWeek([clash,TRAINING_ITEM])} selectedDay="2026-09-22"
    locale="de-CH" timezone="Europe/Zurich" tenantClubName="FC Muster" tenantLogoUrl={null}
    canMove={()=>true} canEdit={()=>true} onEdit={vi.fn()} onConflict={review}>{null}</DailyAllocationBoard>);
  await user.click(screen.getByRole("button",{name:/Konflikte anzeigen/}));
  expect(screen.getAllByRole("article")).toHaveLength(1);
  expect(screen.queryByRole("button",{name:/Verschieben ·/})).toBeNull();
  expect(screen.getByText("Überschneidung 15:30–16:00")).toBeInTheDocument();
  expect(screen.getByText("Heim 1 · 15:30–16:00 · Junioren D")).toBeVisible();
  expect(screen.getByRole("button",{name:/Heimkabine zuteilen.*Konflikt/})).toBeVisible();
  expect(screen.queryByRole("button",{name:/Spielfeld.*Konflikt/})).toBeNull();
  await user.click(screen.getByRole("button",{name:"Konflikt prüfen"}));
  expect(review).toHaveBeenCalledWith(clash);
  const targets = screen.getAllByRole("button", {name:/Konflikt prüfen · Heim 1/});
  expect(targets).toHaveLength(2);
  for (const target of targets) {
    await user.click(target);
    expect(review).toHaveBeenLastCalledWith(clash, "g1");
  }
  await user.click(screen.getByRole("button",{name:"Alle anzeigen"}));
  expect(screen.getAllByRole("article")).toHaveLength(2);
});
