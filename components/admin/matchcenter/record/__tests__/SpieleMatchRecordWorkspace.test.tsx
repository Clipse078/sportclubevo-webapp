/**
 * @vitest-environment jsdom
 */

import type { ReactElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import deMessages from "@/messages/de.json";
import { parseSfvMatchDateTime } from "@/lib/integrations/sfv/sync/provider-time";
import SpieleMatchRecordWorkspace from "../SpieleMatchRecordWorkspace";
import type { MatchcenterMatchDetail } from "@/lib/matchcenter/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/dashboard/matchcenter/match-1",
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

function renderWorkspace(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="de" messages={deMessages}>
      {ui}
    </NextIntlClientProvider>,
  );
}

vi.mock("@/components/admin/matchcenter/MatchcenterDetailOperational", () => ({
  default: (props: { layout?: string; onActionsBinding?: (b: unknown) => void }) => {
    props.onActionsBinding?.({ save: async () => {}, isDirty: false, saving: false });
    return (
      <div data-testid="matchcenter-detail-operational" data-layout={props.layout ?? "default"} />
    );
  },
}));

function createMatch(overrides: Partial<MatchcenterMatchDetail> = {}): MatchcenterMatchDetail {
  return {
    id: "match-1",
    tenantId: "tenant-1",
    teamId: "team-1",
    seasonId: "season-1",
    type: "MATCH",
    title: "FC Allschwil – FC Example",
    description: null,
    status: "SCHEDULED",
    kickoffKnown: true,
    startAt: new Date("2026-09-19T16:00:00.000Z"),
    endAt: new Date("2026-09-19T18:00:00.000Z"),
    operationalEndAtOverride: null,
    operationalEndAt: new Date("2026-09-19T18:00:00.000Z"),
    location: "Im Brüel",
    competitionLabel: "Meisterschaft",
    homeAway: "HOME",
    resultLabel: null,
    intermediateResultLabel: null,
    scoreHome: null,
    scoreAway: null,
    home: {
      providerTeamId: 1,
      providerTeamName: "FC Allschwil",
      canonicalTeamId: "team-home",
      canonicalTeamName: "FC Allschwil 1. Mannschaft",
      displayName: "FC Allschwil 1. Mannschaft",
      resolution: "RESOLVED",
      isOwnTeam: true,
    },
    away: {
      providerTeamId: 2,
      providerTeamName: "FC Example",
      canonicalTeamId: null,
      canonicalTeamName: null,
      displayName: "FC Example",
      resolution: "UNRESOLVED",
      isOwnTeam: false,
    },
    source: {
      eventSource: "SFV",
      externalSource: "SFV",
      externalSourceId: "100",
      provider: "SFV",
      externalMatchId: 100,
      externalSeasonId: 2027,
      matchNumber: 5,
    },
    synchronization: {
      eventLastSyncedAt: new Date("2026-08-20T10:00:00.000Z"),
      mappingLastSyncedAt: null,
      detailSyncedAt: new Date("2026-08-20T10:30:00.000Z"),
      providerMatchState: 1,
      providerMatchStateName: "Geplant",
    },
    operational: {
      pitchCode: "KR3",
      homeDressingRoomCode: "O4",
      awayDressingRoomCode: "E1",
      meetingTime: null,
      remarks: null,
    },
    visibility: {
      websiteVisible: true,
      infoboardVisible: true,
      homepageVisible: false,
      wochenplanVisible: true,
      trainingsplanVisible: false,
      teamPageVisible: true,
    },
    reviewStage: "APPROVED",
    publishedAt: null,
    organizerName: null,
    reviewRequestedAt: null,
    reviewedAt: null,
    reviewNotes: null,
    providerLeagueId: null,
    providerLeagueName: null,
    providerDivisionId: null,
    providerDivisionName: null,
    providerRoundNumber: null,
    providerOrganisationId: null,
    providerPlaygroundId: null,
    providerVenueName: null,
    providerSeasonName: null,
    ...overrides,
  };
}

describe("SpieleMatchRecordWorkspace", () => {
  it("renders match identity with home/away ordering and SFV source", () => {
    renderWorkspace(
      <SpieleMatchRecordWorkspace
        match={createMatch()}
        locale="de-CH"
        timezone="Europe/Zurich"
        canManageMappings
        canDelete={false}
        pitchOptions={[{ code: "KR3", name: "Kunstrasen 3" }]}
        dressingRoomOptions={[]}
        isProtectedSource
        wochenplanerHref="/dashboard/planner/week?typ=spiele"
      />,
    );

    expect(screen.getByTestId("spiele-match-record-workspace")).toBeInTheDocument();
    expect(screen.getByTestId("matchcenter-detail-home-team")).toHaveTextContent(
      "FC Allschwil 1. Mannschaft",
    );
    expect(screen.getByTestId("matchcenter-detail-away-team")).toHaveTextContent("FC Example");
    expect(screen.getByTestId("spiele-record-source-chip")).toHaveTextContent("SFV");
    expect(screen.getByTestId("spiele-record-rail-wochenplaner")).toHaveAttribute(
      "href",
      "/dashboard/planner/week?typ=spiele",
    );
  });

  it("keeps separate home and opponent crests and falls back only on the failing side", () => {
    const match = createMatch();
    renderWorkspace(
      <SpieleMatchRecordWorkspace
        match={{ ...match, away: { ...match.away, externalLogoUrl: "/opponent.png" } }}
        tenantLogoUrl="/home.png"
        locale="de-CH"
        timezone="Europe/Zurich"
        canManageMappings={false}
        canDelete={false}
        pitchOptions={[]}
        dressingRoomOptions={[]}
        isProtectedSource
        wochenplanerHref="/dashboard/planner"
      />,
    );
    const hero = screen.getByTestId("matchcenter-detail-hero");
    const opponent = hero.querySelector('img[src="/opponent.png"]');
    expect(opponent).toBeInTheDocument();
    fireEvent.error(opponent!);
    expect(hero.querySelector('img[src="/home.png"]')).toBeInTheDocument();
    expect(hero.querySelector('img[src="/opponent.png"]')).toBeNull();
    expect(hero.querySelector("svg")).toBeInTheDocument();
  });

  it("shows away context instead of home preparation section", () => {
    renderWorkspace(
      <SpieleMatchRecordWorkspace
        match={createMatch({ homeAway: "AWAY", location: "Basel" })}
        locale="de-CH"
        timezone="Europe/Zurich"
        canManageMappings={false}
        canDelete={false}
        pitchOptions={[]}
        dressingRoomOptions={[]}
        isProtectedSource
        wochenplanerHref="/dashboard/planner"
      />,
    );

    expect(screen.getByTestId("spiele-record-section-away")).toBeInTheDocument();
    expect(screen.queryByTestId("spiele-record-section-preparation")).not.toBeInTheDocument();
  });

  function countHomeAwayIndicators(container: HTMLElement): number {
    const homeAwayPill = container.querySelector('[data-testid="matchcenter-detail-homeaway"]');
    const readinessPills = container.querySelectorAll('[data-testid="spiele-record-readiness-pill"]');
    let count = homeAwayPill ? 1 : 0;
    for (const pill of readinessPills) {
      const text = pill.textContent?.trim() ?? "";
      if (/Auswärtsspiel|Heimspiel/i.test(text)) {
        count += 1;
      }
    }
    return count;
  }

  it("A/D. AWAY header renders exactly one HOME/AWAY semantic indicator", () => {
    const { container } = renderWorkspace(
      <SpieleMatchRecordWorkspace
        match={createMatch({
          homeAway: "AWAY",
          location: "In den Widen, Arlesheim – wird vor Ort zugeteilt",
        })}
        locale="de-CH"
        timezone="Europe/Zurich"
        canManageMappings={false}
        canDelete={false}
        pitchOptions={[]}
        dressingRoomOptions={[]}
        isProtectedSource
        wochenplanerHref="/dashboard/planner"
      />,
    );

    expect(screen.getByTestId("matchcenter-detail-homeaway")).toHaveTextContent("Auswärtsspiel");
    expect(screen.getByTestId("spiele-record-publication-panel")).toBeInTheDocument();
    expect(countHomeAwayIndicators(container)).toBe(1);
    expect(screen.queryByText(/^AUSWÄRTSSPIEL$/)).not.toBeInTheDocument();
  });

  it.each([false, true])("exposes the discussion tab only with a permitted panel (%s)", (allowed) => {
    const workspace = () => (
      <SpieleMatchRecordWorkspace
        match={createMatch()}
        locale="de-CH"
        timezone="Europe/Zurich"
        canManageMappings
        canDelete={false}
        pitchOptions={[]}
        dressingRoomOptions={[]}
        isProtectedSource={false}
        wochenplanerHref="/dashboard/planner"
        collaborationSection={allowed ? <div>Internal discussion</div> : null}
      />
    );
    const view = renderWorkspace(workspace());
    const tab = screen.queryByTestId("match-activity-nav-kommunikation");
    expect(Boolean(tab)).toBe(allowed);
    expect(screen.queryByText("Internal discussion")).toBeNull();
    if (tab) {
      const previous = window.location.href;
      try {
        fireEvent.click(tab);
        expect(window.location.search).toContain("tab=kommunikation");
        // Simulate Next updating useSearchParams after pushState.
        view.rerender(<NextIntlClientProvider locale="de" messages={deMessages}>{workspace()}</NextIntlClientProvider>);
        expect(screen.getByText("Internal discussion")).toBeVisible();
      } finally {
        window.history.replaceState(null, "", previous);
      }
    }
  });

  it("B. HOME header renders exactly one HOME/AWAY semantic indicator", () => {
    const { container } = renderWorkspace(
      <SpieleMatchRecordWorkspace
        match={createMatch({ homeAway: "HOME" })}
        locale="de-CH"
        timezone="Europe/Zurich"
        canManageMappings={false}
        canDelete={false}
        pitchOptions={[]}
        dressingRoomOptions={[]}
        isProtectedSource
        wochenplanerHref="/dashboard/planner"
      />,
    );

    expect(screen.getByTestId("matchcenter-detail-homeaway")).toHaveTextContent("Heimspiel");
    expect(countHomeAwayIndicators(container)).toBe(1);
  });

  it("C. HOME header can show HEIMSPIEL and Bereit readiness together", () => {
    renderWorkspace(
      <SpieleMatchRecordWorkspace
        match={createMatch({
          homeAway: "HOME",
          operational: {
            pitchCode: "KR3",
            homeDressingRoomCode: "O4",
            awayDressingRoomCode: "E1",
            meetingTime: null,
            remarks: null,
          },
          visibility: {
            websiteVisible: true,
            infoboardVisible: true,
            homepageVisible: false,
            wochenplanVisible: true,
            trainingsplanVisible: false,
            teamPageVisible: true,
          },
        })}
        locale="de-CH"
        timezone="Europe/Zurich"
        canManageMappings={false}
        canDelete={false}
        pitchOptions={[{ code: "KR3", name: "Kunstrasen 3" }]}
        dressingRoomOptions={[]}
        isProtectedSource
        wochenplanerHref="/dashboard/planner"
      />,
    );

    expect(screen.getByTestId("matchcenter-detail-homeaway")).toHaveTextContent("Heimspiel");
    expect(screen.getByTestId("spiele-record-publication-panel")).toBeInTheDocument();
  });

  it("E. SFV unknown kickoff still renders Zeit offen and no operational end in schedule", () => {
    const startAt = parseSfvMatchDateTime("2026-09-19T00:00:00");
    renderWorkspace(
      <SpieleMatchRecordWorkspace
        match={createMatch({
          homeAway: "AWAY",
          startAt,
          kickoffKnown: false,
          endAt: null,
          operationalEndAt: startAt,
          location: "In den Widen, Arlesheim",
        })}
        locale="de-CH"
        timezone="Europe/Zurich"
        canManageMappings={false}
        canDelete={false}
        pitchOptions={[]}
        dressingRoomOptions={[]}
        isProtectedSource
        wochenplanerHref="/dashboard/planner"
      />,
    );

    expect(screen.getByTestId("spiele-record-kickoff")).toHaveTextContent("Zeit offen");
    expect(screen.queryByTestId("spiele-record-right-rail")).toBeNull();
    expect(screen.queryByTestId("spiele-record-context-rail")).toBeNull();
    expect(screen.queryByText("02:00")).not.toBeInTheDocument();
  });

  it("F. known kickoff still renders HH:mm in record schedule", () => {
    renderWorkspace(
      <SpieleMatchRecordWorkspace
        match={createMatch({
          startAt: parseSfvMatchDateTime("2026-09-19T20:30:00"),
          kickoffKnown: true,
          endAt: null,
          operationalEndAt: parseSfvMatchDateTime("2026-09-19T22:30:00"),
        })}
        locale="de-CH"
        timezone="Europe/Zurich"
        canManageMappings={false}
        canDelete={false}
        pitchOptions={[]}
        dressingRoomOptions={[]}
        isProtectedSource
        wochenplanerHref="/dashboard/planner"
      />,
    );

    expect(screen.getByTestId("spiele-record-kickoff")).toHaveTextContent("20:30");
  });

  it("shows contextual create action slot when provided", async () => {
    const { rerender } = renderWorkspace(
      <SpieleMatchRecordWorkspace
        match={createMatch()}
        locale="de-CH"
        timezone="Europe/Zurich"
        canManageMappings={false}
        canDelete={false}
        pitchOptions={[]}
        dressingRoomOptions={[]}
        isProtectedSource
        wochenplanerHref="/dashboard/planner/week"
      />,
    );
    expect(screen.queryByTestId("spiele-record-menu-create-task")).not.toBeInTheDocument();

    rerender(
      <NextIntlClientProvider locale="de" messages={deMessages}>
        <SpieleMatchRecordWorkspace
          match={createMatch()}
          locale="de-CH"
          timezone="Europe/Zurich"
          canManageMappings={false}
          canDelete={false}
          pitchOptions={[]}
          dressingRoomOptions={[]}
          isProtectedSource
          wochenplanerHref="/dashboard/planner/week"
          createTaskAction={
            <button type="button" data-testid="contextual-task-create-trigger">
              Aufgabe erstellen
            </button>
          }
        />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByTestId("spiele-record-context-menu-trigger"));
    expect(screen.getByTestId("spiele-record-menu-create-task")).toBeInTheDocument();
    expect(screen.getByTestId("contextual-task-create-trigger")).toHaveTextContent(
      "Aufgabe erstellen",
    );
  });

  it("displays SFV result read-only when present", () => {
    renderWorkspace(
      <SpieleMatchRecordWorkspace
        match={createMatch({
          scoreHome: 3,
          scoreAway: 1,
          resultLabel: "3:1",
        })}
        locale="de-CH"
        timezone="Europe/Zurich"
        canManageMappings={false}
        canDelete={false}
        pitchOptions={[]}
        dressingRoomOptions={[]}
        isProtectedSource
        wochenplanerHref="/dashboard/planner"
      />,
    );

    expect(screen.getByTestId("spiele-record-section-result")).toBeInTheDocument();
    expect(screen.getAllByText(/vom SFV synchronisiert/i).length).toBeGreaterThan(0);
  });
});
