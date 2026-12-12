/**
 * @vitest-environment jsdom
 *
 * SCE-ICONS-03R1 — updated for SCE-ACTIVITY-DESIGN-01C01D meta-rail identity.
 * Programme rows no longer expose palette dot + ActivitySceIcon (obsolete expectation — class A).
 * Matchcenter uses SpieleManagementMatchIdentity + SPIEL type pill (class A).
 */

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PersonalProgrammeAgendaRow } from "@/components/ui/dashboard/PersonalProgrammeAgendaRow";
import { PersonalProgrammeActivityIndicator } from "@/components/ui/calendar/PersonalProgrammeActivityIndicator";
import SpieleManagementMatchRow from "@/components/admin/matchcenter/SpieleManagementMatchRow";
import type { PersonalProgrammeItem } from "@/lib/personal-agenda/personal-programme-types";
import {
  buildMatchActivityPresentation,
  buildTrainingActivityPresentation,
  buildTournamentActivityPresentation,
} from "@/lib/sporting-activity-presentation/builders";
import { assessMatchOperationalState } from "@/lib/matchcenter/operational-state";
import type { MatchcenterMatchSummary, MatchcenterSide } from "@/lib/matchcenter/types";
import { readFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("next-intl", () => ({
  useTranslations: (namespace?: string) => (key: string) => {
    if (namespace === "PersonalDashboard.programme") {
      const labels: Record<string, string> = {
        statusCancelled: "Abgesagt",
        statusPostponed: "Verschoben",
        allDay: "Ganztägig",
      };
      return labels[key] ?? key;
    }
    return key;
  },
}));

vi.mock("next/link", () => ({
  default: ({
    children,
    href,
    ...rest
  }: {
    children: React.ReactNode;
    href: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function readRelative(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

function programmeItem(
  overrides: Partial<PersonalProgrammeItem> & Pick<PersonalProgrammeItem, "sourceType" | "title">,
): PersonalProgrammeItem {
  return {
    id: "item-1",
    startsAt: new Date("2026-09-30T15:45:00.000Z"),
    allDay: false,
    typeLabel: overrides.sourceType,
    venue: undefined,
    status: "scheduled",
    deepLink: "/dashboard/kalender",
    ariaLabel: overrides.title,
    ...overrides,
  };
}

function side(overrides: Partial<MatchcenterSide> = {}): MatchcenterSide {
  return {
    providerTeamId: 1,
    providerTeamName: "FC Allschwil E1",
    canonicalTeamId: "team-1",
    canonicalTeamName: "FC Allschwil E1",
    displayName: "FC Allschwil E1",
    resolution: "RESOLVED",
    isOwnTeam: true,
    ...overrides,
  };
}

function createMatch(
  overrides: Partial<MatchcenterMatchSummary> = {},
): MatchcenterMatchSummary {
  return {
    id: "match-1",
    kickoffKnown:true, reviewStage:"PUBLISHED",
    teamSeasonId: null,
    publishedAt: null,
    participationResponseDueAt: null,
    participationReminder1At: null,
    participationReminder2At: null,
    participationReminder1PresetKey: null,
    participationReminder2PresetKey: null,
    tenantId: "tenant-1",
    teamId: "team-1",
    seasonId: "season-2026-2027",
    type: "MATCH",
    title: "FC Allschwil E1 – FC Basel E1",
    description: null,
    status: "SCHEDULED",
    startAt: new Date("2027-03-05T16:00:00.000Z"),
    endAt: new Date("2027-03-05T18:00:00.000Z"),
    operationalEndAtOverride: null,
    operationalEndAt: new Date("2027-03-05T18:00:00.000Z"),
    location: "St. Jakob-Park, Basel",
    competitionLabel: "Meisterschaft",
    homeAway: "HOME",
    resultLabel: null,
    intermediateResultLabel: null,
    scoreHome: null,
    scoreAway: null,
    home: side({ isOwnTeam: true, displayName: "FC Allschwil E1" }),
    away: side({
      isOwnTeam: false,
      displayName: "FC Basel E1",
      canonicalTeamName: "FC Basel E1",
    }),
    source: {
      eventSource: "SFV",
      externalSource: "SFV",
      externalSourceId: "10001",
      provider: "SFV",
      externalMatchId: 10001,
      externalSeasonId: 2027,
      matchNumber: 12,
    },
    synchronization: {
      eventLastSyncedAt: null,
      mappingLastSyncedAt: null,
      detailSyncedAt: null,
      providerMatchState: null,
      providerMatchStateName: null,
    },
    operational: {
      pitchCode: null,
      homeDressingRoomCode: null,
      awayDressingRoomCode: null,
      meetingTime: null,
      remarks: null,
    },
    visibility: {
      trainingsplanVisible: false, teamPageVisible: false,
      websiteVisible: true,
      infoboardVisible: false,
      homepageVisible: false,
      wochenplanVisible: false,
    },
    ...overrides,
  };
}

describe("SCE-ICONS-03R1 dashboard programme rows (01C01D meta rail)", () => {
  it.each([
    ["TRAINING", "training-blue", "TRAINING", "Junioren F2 Training"] as const,
    ["MATCH", "match-red", "SPIEL", "Heimspiel vs FC X"] as const,
    ["TOURNAMENT", "tournament-orange", "TURNIER", "Blitzturnier"] as const,
  ])("renders type pill on meta rail for %s", (sourceType, paletteKey, pillLabel, title) => {
    const startAt = new Date("2026-09-30T07:30:00.000Z");
    const endAt = new Date("2026-09-30T09:30:00.000Z");
    const activityPresentation =
      sourceType === "TRAINING"
        ? buildTrainingActivityPresentation({
            resourceKey: "training-session:1",
            title,
            typeLabel: "Training",
            clubName: "FC Allschwil",
            startAt,
            endAt,
          })
        : sourceType === "MATCH"
          ? buildMatchActivityPresentation({
              resourceKey: "event:1",
              title,
              typeLabel: "Spiel",
              teamName: "FC Allschwil",
              opponentName: "FC X",
              homeAway: "HOME",
              startAt,
              endAt,
              tenantClubName: "FC Allschwil",
            })
          : buildTournamentActivityPresentation({
              resourceKey: "event:t1",
              title,
              typeLabel: "Turnier",
              organiserName: "FC Arisdorf",
              startAt,
              endAt,
            });

    const { container } = render(
      <PersonalProgrammeAgendaRow
        item={programmeItem({
          sourceType,
          title,
          typeLabel: sourceType,
          activityPresentation,
          endsAt: endAt,
        })}
        timeLabel="09:30"
        endTimeLabel="11:30"
      />,
    );
    expect(screen.getByTestId("sporting-activity-meta-rail")).toBeInTheDocument();
    expect(screen.getByTestId("sporting-activity-meta-rail-time")).toHaveTextContent(
      "09:30–11:30",
    );
    const pill = screen.getByText(pillLabel);
    expect(pill.getAttribute("data-activity-type-pill")).toBe(paletteKey);
    expect(
      container.querySelector('[data-programme-source][data-programme-palette]'),
    ).toBeNull();
    expect(container.querySelector("[data-sce-activity-icon]")).toBeNull();
    expect(screen.getByTestId("sporting-activity-identity")).toBeInTheDocument();
    if (sourceType !== "MATCH") {
      expect(screen.getByTestId("sporting-activity-identity")).toHaveTextContent(title);
    }
  });

  it("keeps palette marker for non-SCE programme sources without SCE icon", () => {
    const { container } = render(
      <PersonalProgrammeAgendaRow
        item={programmeItem({
          sourceType: "MEETING",
          title: "Vorstandssitzung",
          typeLabel: "Meeting",
        })}
        timeLabel="19:00"
      />,
    );
    expect(
      container.querySelector('[data-programme-palette="meeting-cyan"]'),
    ).toBeTruthy();
    expect(container.querySelector("[data-sce-activity-icon]")).toBeNull();
  });

  it("preserves cancelled status semantics", () => {
    render(
      <PersonalProgrammeAgendaRow
        item={programmeItem({
          sourceType: "TRAINING",
          title: "Abgesagtes Training",
          typeLabel: "Training",
          status: "cancelled",
        })}
        timeLabel="18:00"
      />,
    );
    expect(screen.getByText("Abgesagt")).toBeInTheDocument();
  });
});

describe("SCE-ICONS-03R1 dashboard calendar markers", () => {
  it("uses calm semantic dots instead of agenda chip markers (SCE-CALENDAR-UX-02)", () => {
    const { container } = render(
      <PersonalProgrammeActivityIndicator count={1} primarySourceType="TRAINING" />,
    );
    expect(container.querySelector('[data-programme-palette="training-blue"]')).toBeTruthy();
    expect(container.querySelector('[data-sce-activity-icon="training"]')).toBeNull();
    expect(readRelative("components/ui/calendar/CalendarActivityMarkers.tsx")).toContain("rounded-full");
  });
});

describe("SCE-ICONS-03R1 MatchCenter hierarchy (01C01D identity)", () => {
  it("shows SPIEL type pill and fixture matchup via SpieleManagementMatchIdentity", () => {
    const match = createMatch();
    const assessment = assessMatchOperationalState(match);
    const { container } = render(
      <SpieleManagementMatchRow
        match={match}
        assessment={assessment}
        locale="de-CH"
        timezone="Europe/Zurich"
        canManage={false}
      />,
    );

    expect(screen.getByText("SPIEL")).toBeInTheDocument();
    const fixture = container.querySelector('[data-testid="sce-match-fixture"]');
    expect(fixture).toBeInTheDocument();
    expect(fixture).toHaveTextContent(match.home.displayName);
    expect(fixture).toHaveTextContent(match.away.displayName);
    expect(fixture?.closest("[data-sce-match-card]")).toBeInTheDocument();
  });

  it("keeps fixture crests on MatchClubPair without legacy ActivitySceIcon in matchup", () => {
    const source = readRelative("components/sporting-activity/SpieleManagementMatchIdentity.tsx");
    expect(source).toContain("MatchClubPair");
    expect(source).toContain('typeLabel="SPIEL"');
    expect(source).not.toContain("ActivitySceIcon");
  });
});
