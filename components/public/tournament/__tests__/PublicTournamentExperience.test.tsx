/** @vitest-environment jsdom */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import PublicTournamentExperience from "../PublicTournamentExperience";
import type { PublicTournamentViewModel } from "@/lib/tournaments/public/types";
import { expectCanonicalStackedFixtureIdentity } from "@/components/sce/tournament/__tests__/fixture-identity-order-assertions";

const model: PublicTournamentViewModel = {
  tournament: {
    id: "t1",
    title: "Jugendturnier",
    description: null,
    location: "Halle",
    startAt: "2026-08-01T08:00:00.000Z",
    endAt: "2026-08-01T17:00:00.000Z",
    meetingTime: null,
    organizerName: "FC Allschwil",
    organizerLogoUrl: null,
    competitionLabel: null,
    status: "SCHEDULED",
    season: null,
  },
  participants: [{ id: "p1", displayName: "Team A", crestUrl: null }],
  spielplan: {
    identity: {
      tournamentId: "t1",
      title: "Jugendturnier",
      dateLabel: "Samstag, 1. August 2026",
      location: "Halle",
      organizerName: "FC Allschwil",
      tenantName: null,
      tenantLogoUrl: null,
      timezone: "Europe/Zurich",
    },
    pitches: [{ pitchId: "p1", displayOrder: 0, label: "Feld 1" }],
    fixtures: [
      {
        fixtureId: "f1",
        sideALabel: "Team A",
        sideBLabel: "1. Gruppe B",
        sideAParticipantId: "p1",
        sideBParticipantId: null,
        sideAIsPlaceholder: false,
        sideBIsPlaceholder: true,
        pairingLabel: "Team A – 1. Gruppe B",
        startUtc: "2026-08-01T09:00:00.000Z",
        endUtc: "2026-08-01T09:20:00.000Z",
        pitchId: "p1",
        pitchLabel: "Feld 1",
        roundTitle: "Gruppe A",
        result: null,
      },
    ],
    presentationItems: [
      {
        kind: "ROUND_GROUP",
        group: {
          sectionId: "s1",
          title: "Gruppe A",
          timeRangeLabel: "11:00–11:20",
          pitchSummaryLabel: "Feld 1",
          fixtureCount: 1,
          fixtures: [
            {
              fixtureId: "f1",
              sideALabel: "Team A",
              sideBLabel: "1. Gruppe B",
              sideAParticipantId: "p1",
              sideBParticipantId: null,
              sideAIsPlaceholder: false,
              sideBIsPlaceholder: true,
              pairingLabel: "Team A – 1. Gruppe B",
              startUtc: "2026-08-01T09:00:00.000Z",
              endUtc: "2026-08-01T09:20:00.000Z",
              pitchId: "p1",
              pitchLabel: "Feld 1",
              roundTitle: "Gruppe A",
              result: null,
            },
          ],
        },
      },
    ],
    matrixRows: [
      {
        kind: "SCHEDULE_SLOT",
        rowId: "slot1",
        startUtc: "2026-08-01T09:00:00.000Z",
        timeLabel: "11:00",
        roundTitle: "Gruppe A",
        cellsByPitchId: {
          p1: {
            kind: "FIXTURE",
            fixtureId: "f1",
            pairingLabel: "Team A – 1. Gruppe B",
            sideAParticipantId: "p1",
            sideBParticipantId: null,
            result: null,
          },
        },
      },
    ],
    mobileSlots: [
      {
        slotId: "slot1",
        startUtc: "2026-08-01T09:00:00.000Z",
        timeLabel: "11:00",
        roundTitle: "Gruppe A",
        kind: "FIXTURES",
        pitches: [
          {
            pitchLabel: "Feld 1",
            cell: {
              kind: "FIXTURE",
              fixtureId: "f1",
              pairingLabel: "Team A – 1. Gruppe B",
              sideAParticipantId: "p1",
              sideBParticipantId: null,
              result: null,
            },
          },
        ],
      },
    ],
    participants: [{ participantId: "p1", displayName: "Team A", crestUrl: null }],
    teamPlans: [],
  },
  scheduleSections: [
    {
      sectionId: "s1",
      title: "Gruppe A",
      entries: [
        {
          kind: "FIXTURE",
          fixtureId: "f1",
          sideA: {
            label: "Team A",
            crestUrl: null,
            isPlaceholder: false,
            participantId: "p1",
            qualificationProvenanceLabel: null,
          },
          sideB: {
            label: "1. Gruppe B",
            crestUrl: null,
            isPlaceholder: true,
            participantId: null,
            qualificationProvenanceLabel: null,
          },
          startUtc: "2026-08-01T09:00:00.000Z",
          endUtc: "2026-08-01T09:20:00.000Z",
          pitchLabel: "Feld 1",
          phaseLabel: null,
          groupLabel: "Gruppe A",
          phaseType: "GROUP_MIX",
          result: null,
          accessibleLabel: "Team A gegen 1. Gruppe B",
          scheduleState: "UPCOMING",
        },
      ],
    },
  ],
  mobileTimeline: [],
  groupStandings: [],
  publication: {
    websiteVisible: true,
    homepageVisible: false,
    wochenplanVisible: false,
    teamPageVisible: false,
  },
  publicPath: "/public/fc-allschwil/turniere/t1",
  generatedAt: new Date().toISOString(),
};

describe("PublicTournamentExperience", () => {
  it("renders schedule and copy-link without admin controls", () => {
    render(
      <PublicTournamentExperience
        model={model}
        tenantName="FC Allschwil"
        absolutePublicUrl="https://example.test/public/fc-allschwil/turniere/t1"
      />,
    );
    expect(screen.getByRole("heading", { name: "Jugendturnier" })).toBeInTheDocument();
    expect(screen.getByTestId("public-tournament-copy-link")).toBeInTheDocument();
    expect(screen.getAllByTestId("sce-tournament-fixture-card-f1").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Spielplan automatisch/i })).not.toBeInTheDocument();
  });

  it("public Spielplan uses canonical fixture identity order", () => {
    render(
      <PublicTournamentExperience
        model={model}
        tenantName="FC Allschwil"
        absolutePublicUrl="https://example.test/public/fc-allschwil/turniere/t1"
      />,
    );
    const matchups = screen.getAllByTestId("sce-tournament-fixture-matchup");
    expect(matchups.length).toBeGreaterThan(0);
    for (const matchup of matchups) expectCanonicalStackedFixtureIdentity(matchup);
  });
});
