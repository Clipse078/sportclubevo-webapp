/**
 * @vitest-environment jsdom
 */

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, beforeEach } from "vitest";
import type { MatchSquadPlayerPresentation } from "@/lib/match-squad/types";

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

const mockFetch = vi.fn();
global.fetch = mockFetch;

import MatchSquadSection from "../MatchSquadSection";

function player(
  overrides: Partial<MatchSquadPlayerPresentation> = {},
): MatchSquadPlayerPresentation {
  return {
    personId: "p1",
    displayName: "SCE Testspieler 03",
    shirtNumber: 3,
    sortOrder: 0,
    rosterEligible: true,
    rosterIneligibleLabel: null,
    rosterStatus: "ACTIVE",
    availability: "UNAVAILABLE",
    availabilityLabel: "Nicht verfügbar",
    presentationStatus: "UNAVAILABLE",
    presentationTone: "danger",
    presentationIcon: "x",
    participationStatus: "NO",
    participationNote: null,
    responseSource: null,
    responseProvenanceLabel: null,
    selected: false,
    availabilityConflict: false,
    staleRosterSelection: false,
    canSelect: false,
    canRemove: false,
    externalRelease: null,
    ...overrides,
  };
}

function squadPayload(overrides: Record<string, unknown> = {}) {
  return {
    version: "v1",
    editable: true,
    canEdit: true,
    readOnlyReason: null,
    teamId: "team-b1",
    teamSeasonId: "ts-b1",
    canManageRelease: true,
    releaseReadOnly: false,
    selected: [],
    remaining: [player()],
    teamDisplayName: "Junioren B1",
    counts: {
      rosterTotal: 1,
      available: 0,
      unavailable: 1,
      maybe: 0,
      open: 0,
      selected: 0,
      selectedAvailable: 0,
      selectedMaybe: 0,
      selectedOpen: 0,
      conflicts: 0,
    },
    ...overrides,
  };
}

describe("MatchSquadSection", () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it("separates selected players' substitution reminders from candidate notes", async () => {
    const selected = player({ personId: "p2", selected: true, planningNote: "Maximal 60 Minuten" });
    mockFetch.mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify(squadPayload({
        selected: [selected], selectedPersonIds: ["p2"],
        remaining: [player({ planningNote: "Nur zweite Halbzeit" })],
      })),
    });
    render(<MatchSquadSection matchId="match-1" />);
    const plan = await screen.findByLabelText("Einsatz- und Wechselplanung");
    expect(plan).toHaveTextContent("Maximal 60 Minuten");
    expect(plan).not.toHaveTextContent("Nur zweite Halbzeit");
    expect(screen.getByText(/Nur zweite Halbzeit/)).toBeVisible();
  });

  it("uses single-column player lists for selected and remaining sections", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify(squadPayload()),
    });

    render(<MatchSquadSection matchId="match-1" />);

    const list = await screen.findByTestId("match-squad-remaining-list");
    expect(list).toHaveAttribute("data-layout", "single-column-rows");
    expect(list.className).not.toMatch(/grid-cols-2/);
  });

  it("does not show Aufbieten for unavailable remaining players", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify(squadPayload()),
    });

    render(<MatchSquadSection matchId="match-1" />);

    await screen.findByTestId("match-squad-player-name-p1");
    expect(screen.queryByTestId("match-squad-add-p1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("match-squad-unavailable-action-p1")).not.toBeInTheDocument();
  });

  it("renders full display names in player rows", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify(
          squadPayload({
            remaining: [
              player({
                personId: "p-long",
                displayName: "SCE Testspieler 01",
                canSelect: true,
                availability: "UNKNOWN",
                availabilityLabel: "Offen",
                presentationStatus: "OPEN",
                presentationTone: "muted",
                presentationIcon: "circle",
                participationStatus: null,
              }),
            ],
          }),
        ),
    });

    render(<MatchSquadSection matchId="match-1" />);

    expect(await screen.findByTestId("match-squad-player-name-p-long")).toHaveTextContent(
      "SCE Testspieler 01",
    );
  });

  it("sorts remaining players by availability presentation order (UAT B1 regression)", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify(
          squadPayload({
            remaining: [
              player({
                personId: "p02",
                displayName: "SCE Testspieler 02",
                sortOrder: 2,
                shirtNumber: 2,
                presentationStatus: "UNAVAILABLE",
                availability: "UNAVAILABLE",
                availabilityLabel: "Nicht verfügbar",
                participationStatus: "NO",
              }),
              player({
                personId: "p03",
                displayName: "SCE Testspieler 03",
                sortOrder: 3,
                shirtNumber: 3,
                presentationStatus: "UNAVAILABLE",
                availability: "UNAVAILABLE",
                availabilityLabel: "Nicht verfügbar",
                participationStatus: "NO",
              }),
              player({
                personId: "p05",
                displayName: "SCE Testspieler 05",
                sortOrder: 5,
                shirtNumber: 5,
                canSelect: true,
                availability: "UNKNOWN",
                availabilityLabel: "Offen",
                presentationStatus: "OPEN",
                presentationTone: "muted",
                presentationIcon: "circle",
                participationStatus: null,
              }),
            ],
            counts: {
              rosterTotal: 3,
              available: 0,
              unavailable: 2,
              maybe: 0,
              open: 1,
              selected: 0,
              selectedAvailable: 0,
              selectedMaybe: 0,
              selectedOpen: 0,
              conflicts: 0,
            },
          }),
        ),
    });

    render(<MatchSquadSection matchId="match-1" />);

    const list = await screen.findByTestId("match-squad-remaining-list");
    const names = Array.from(list.querySelectorAll("[data-testid^='match-squad-player-name-']")).map(
      (el) => el.textContent?.trim(),
    );
    expect(names).toEqual([
      "SCE Testspieler 05",
      "SCE Testspieler 02",
      "SCE Testspieler 03",
    ]);
  });

  it("does not move removed external assignments into Weitere Kaderspieler (01E-R2)", async () => {
    const externalSelected = player({
      personId: "p-ext",
      displayName: "SCE Testspieler 01",
      rosterEligible: false,
      rosterIneligibleLabel: "FC Allschwil Junioren B1 · freigegeben",
      selected: true,
      canRemove: true,
      externalRelease: {
        sourceTeamSeasonId: "ts-b1",
        sourceTeamLabel: "FC Allschwil Junioren B1",
        playerReleaseRequestId: "req-1",
        releaseRevoked: false,
        releaseRevokedLabel: null,
      },
    });
    const approvedCandidate = {
      requestId: "req-1",
      personId: "p-ext",
      personDisplayName: "SCE Testspieler 01",
      sourceTeamSeasonId: "ts-b1",
      sourceTeamLabel: "FC Allschwil Junioren B1",
      statusLabel: "Genehmigt",
      availabilityLabel: "Offen",
      availabilityTone: "muted" as const,
      conflictHints: [],
      canAssign: true,
      assignBlockedReason: null,
      assignWarning: null,
      version: "v1",
    };

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (!init?.method || init.method === "GET") {
        return {
          ok: true,
          text: async () =>
            JSON.stringify(
              squadPayload({
                teamSeasonId: "ts-b2",
                teamDisplayName: "Junioren B2",
                selected: [externalSelected],
                remaining: [],
                approvedReleaseCandidates: [],
                counts: {
                  rosterTotal: 0,
                  available: 0,
                  unavailable: 0,
                  maybe: 0,
                  open: 0,
                  selected: 1,
                  selectedAvailable: 0,
                  selectedMaybe: 0,
                  selectedOpen: 0,
                  conflicts: 0,
                },
              }),
            ),
        };
      }
      if (init.method === "PUT") {
        return {
          ok: true,
          text: async () =>
            JSON.stringify(
              squadPayload({
                teamSeasonId: "ts-b2",
                teamDisplayName: "Junioren B2",
                version: "v2",
                selected: [],
                remaining: [],
                approvedReleaseCandidates: [approvedCandidate],
                counts: {
                  rosterTotal: 0,
                  available: 0,
                  unavailable: 0,
                  maybe: 0,
                  open: 0,
                  selected: 0,
                  selectedAvailable: 0,
                  selectedMaybe: 0,
                  selectedOpen: 0,
                  conflicts: 0,
                },
              }),
            ),
        };
      }
      throw new Error(`Unexpected fetch ${url} ${init?.method}`);
    });

    render(<MatchSquadSection matchId="match-b2" />);
    await screen.findByTestId("match-squad-remove-p-ext");

    await userEvent.click(screen.getByTestId("match-squad-remove-p-ext"));

    await waitFor(() => {
      expect(screen.queryByTestId("match-squad-player-p-ext")).not.toBeInTheDocument();
    });
    expect(screen.getByText(/Genehmigte Freigaben · 1/)).toBeInTheDocument();
    expect(screen.getByText("SCE Testspieler 01")).toBeInTheDocument();
  });

  it("keeps Freigeben on structural players after squad save when PUT omits release flags (01E-R1)", async () => {
    const remainingPlayer = player({
      personId: "p-open",
      displayName: "SCE Testspieler 05",
      canSelect: true,
      availability: "UNKNOWN",
      availabilityLabel: "Offen",
      presentationStatus: "OPEN",
      presentationTone: "muted",
      presentationIcon: "circle",
      participationStatus: null,
    });
    const selectedPlayer = player({
      personId: "p-selected",
      displayName: "SCE Testspieler 01",
      selected: true,
      canRemove: true,
      availability: "AVAILABLE",
      availabilityLabel: "Verfügbar",
      presentationStatus: "AVAILABLE",
      presentationTone: "success",
      presentationIcon: "check",
      participationStatus: "YES",
    });

    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (!init?.method || init.method === "GET") {
        return {
          ok: true,
          text: async () =>
            JSON.stringify(
              squadPayload({
                remaining: [remainingPlayer],
                selected: [selectedPlayer],
              }),
            ),
        };
      }
      if (init.method === "PUT") {
        return {
          ok: true,
          text: async () =>
            JSON.stringify({
              version: "v2",
              editable: true,
              canEdit: true,
              readOnlyReason: null,
              teamId: "team-b1",
              teamSeasonId: "ts-b1",
              teamDisplayName: "Junioren B1",
              selected: [remainingPlayer, selectedPlayer],
              remaining: [],
              counts: squadPayload().counts,
            }),
        };
      }
      throw new Error(`Unexpected fetch ${url} ${init?.method}`);
    });

    render(<MatchSquadSection matchId="match-1" />);
    await screen.findByTestId("match-squad-release-p-open");
    expect(screen.getByTestId("match-squad-release-p-selected")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("match-squad-add-p-open"));

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining("/match-squad"),
        expect.objectContaining({ method: "PUT" }),
      );
    });

    expect(await screen.findByTestId("match-squad-release-p-open")).toBeInTheDocument();
    expect(screen.getByTestId("match-squad-release-p-selected")).toBeInTheDocument();
  });

});

function available(i: number, overrides: Partial<MatchSquadPlayerPresentation> = {}) {
  return player({
    personId: "p" + i, displayName: "René Beispiel " + i, shirtNumber: i, sortOrder: i,
    availability: "AVAILABLE", availabilityLabel: "Verfügbar", presentationStatus: "AVAILABLE",
    presentationTone: "success", presentationIcon: "check", participationStatus: "YES", canSelect: true,
    ...overrides,
  });
}
const getButton = (name: string) => screen.getByRole("button", { name });
const clickButton = (name: string) => fireEvent.click(getButton(name));
const response = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const setSearch = (value: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value } });

describe("Squad scope and review", () => {
  beforeEach(() => {
    mockFetch.mockReset();
    vi.stubGlobal("fetch", mockFetch);
  });

  it("combines status and exact shirt-number search and distinguishes a filtered empty list", async () => {
    const selected = [available(1, { selected: true, canRemove: true })];
    const maybe = available(10, { presentationStatus: "MAYBE", availabilityLabel: "Unsicher", availability: "UNKNOWN" });
    mockFetch.mockResolvedValueOnce(response(squadPayload({ selected, remaining: [maybe, available(11)],
      counts: { rosterTotal: 3, available: 2, maybe: 1, selected: 1 },
    })));
    render(<MatchSquadSection matchId="m" />);
    await screen.findByRole("searchbox");
    clickButton("Unsicher 1");
    expect(getButton("Unsicher 1")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("match-squad-empty-selected")).toHaveTextContent("Keine Aufgebotenen für diesen Filter");
    setSearch("rene #1");
    expect(screen.getByTestId("match-squad-empty-remaining")).toHaveTextContent("Keine weiteren Kaderspieler für diesen Filter");
    clickButton("Alle anzeigen");
    expect(screen.getByRole("searchbox")).toHaveFocus();
    setSearch("rene #10");
    expect(screen.getByTestId("match-squad-player-p10")).toHaveTextContent("Nr. 10");
    expect(screen.queryByTestId("match-squad-player-p1")).toBeNull();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("confirms only the reviewed tournament changes in one versioned request", async () => {
    const fixed = available(100, { selected: true, canRemove: false });
    const rows = Array.from({ length: 15 }, (_, i) => available(i + 1));
    const blocked = available(16, { canSelect: false });
    mockFetch.mockResolvedValueOnce(response(squadPayload({ selected: [fixed], remaining: [...rows, blocked] })))
      .mockResolvedValueOnce(response(squadPayload({ version: "v2", selected: [fixed, ...rows.slice(0, 12)], remaining: rows.slice(12) })));
    render(<MatchSquadSection matchId="t" variant="tournament" />);
    await screen.findByRole("searchbox");
    expect(within(screen.getByTestId("match-squad-remaining-list")).getAllByRole("listitem")).toHaveLength(12);
    clickButton("Mehrere aufbieten");
    clickButton("Alle 12 auswählen");
    setSearch("#16");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("switch")).toBeDisabled();
    expect(screen.getByText(/12 ausgewählt ausserhalb/)).toBeInTheDocument();
    clickButton("Auswahl prüfen");
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    clickButton("12 Spieler aufbieten");
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Änderungen prüfen" })).toBeNull());
    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [path, init] = mockFetch.mock.calls[1]!;
    expect(path).toBe("/api/tournamentcenter/t/activity-squad");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(init.body)).toEqual({ expectedVersion: "v1", selectedPersonIds: ["p100", ...rows.slice(0, 12).map(p => p.personId)] });
  });

  it("retains locked and external assignments, drops obsolete review on conflict and never replays a save", async () => {
    const selected = [1,2,3,4].map(i => available(i, { selected: true, canRemove: i !== 3 }));
    selected[3]!.externalRelease = { sourceTeamSeasonId: "other", sourceTeamLabel: "B", playerReleaseRequestId: "r",
      releaseRevoked: false, releaseRevokedLabel: null };
    mockFetch.mockResolvedValueOnce(response(squadPayload({ selected, remaining: [] })))
      .mockResolvedValueOnce(response({ error: "Neue Version", squad: squadPayload({ version: "v2", canEdit: false,
        selected: [available(40, { selected: true })], remaining: [] }) }, 409));
    render(<MatchSquadSection matchId="m" />);
    await screen.findByRole("searchbox");
    clickButton("Mehrere entfernen");
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getAllByRole("switch").filter(el => el.hasAttribute("disabled"))).toHaveLength(2);
    clickButton("Alle 2 auswählen");
    clickButton("Auswahl prüfen");
    clickButton("2 Spieler entfernen");
    expect(await screen.findByRole("alert")).toHaveTextContent("Neue Version");
    expect(screen.getByTestId("match-squad-player-p40")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "2 Spieler entfernen" })).toBeNull();
    expect(JSON.parse(mockFetch.mock.calls[1]![1].body).selectedPersonIds).toEqual(["p3", "p4"]);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("discards old events and late responses, even when a fetch ignores abort", async () => {
    let finish!: (res: Response) => void;
    const first = new Promise<Response>(resolve => { finish = resolve; });
    mockFetch.mockReturnValueOnce(first).mockResolvedValueOnce(response(squadPayload({
      canEdit: false, eventId: "second", remaining: [available(4), available(5)],
    })));
    const { rerender } = render(<MatchSquadSection matchId="first" />);
    rerender(<MatchSquadSection matchId="second" />);
    await screen.findByTestId("match-squad-player-p4");
    expect(mockFetch.mock.calls[0]![1].signal.aborted).toBe(true);
    await act(async () => { finish(response(squadPayload({ eventId: "first", remaining: [available(6)] }))); await first; });
    expect(screen.queryByTestId("match-squad-player-p6")).toBeNull();
    expect(screen.queryByRole("button", { name: "Mehrere aufbieten" })).toBeNull();
    expect(screen.getByTestId("match-squad-add-p4")).toBeDisabled();
  });

  it("cancels drafts without saving and clears all player data on loss of access", async () => {
    mockFetch.mockResolvedValueOnce(response(squadPayload({ remaining: [available(1), available(2)] })))
      .mockResolvedValueOnce(new Response("", { status: 403 }));
    render(<MatchSquadSection matchId="m" />);
    await screen.findByRole("searchbox");
    clickButton("Mehrere aufbieten");
    clickButton("Alle 2 auswählen");
    clickButton("Abbrechen");
    expect(mockFetch).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("match-squad-add-p1"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Keine Berechtigung");
    expect(screen.queryByTestId("match-squad-player-p1")).toBeNull();
    expect(screen.queryByTestId("match-squad-player-p2")).toBeNull();
  });
});
