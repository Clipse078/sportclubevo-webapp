/**
 * @vitest-environment jsdom
 */

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh }),
}));

import TeamCockpitVisibilityBar from "../TeamCockpitVisibilityBar";
import TeamSettingsCard from "../TeamSettingsCard";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const team = {
  id: "team-a",
  name: "Team A",
  shortName: "A",
  alternativeName: null,
  infoboardDisplayName: null,
  infoboardTrainingDisplayName: null,
  infoboardMatchDisplayName: null,
  infoboardTournamentDisplayName: null,
  slug: "team-a",
  category: "JUNIOREN",
  genderGroup: null,
  ageGroup: null,
  sortOrder: 1,
  isActive: true,
  websiteVisible: true,
  infoboardVisible: true,
  orgUnitId: null,
  providerMapping: null,
  competition: null,
};

const publication = {
  seasonName: "Saison 2026/27",
  websiteVisible: false,
  infoboardVisible: false,
  showNextMatch: true,
  showNextTournament: false,
  squadWebsiteVisible: true,
  trainerTeamWebsiteVisible: true,
  trainingWebsiteVisible: true,
};

const expectedBaseline = { websiteVisible:false, infoboardVisible:false, showNextMatch:true, showNextTournament:false, standingsEnabled:true, tournamentOnly:false, squadWebsiteVisible:true, trainerTeamWebsiteVisible:true, trainingWebsiteVisible:true };

function publicationPatchCalls() {
  return fetchMock.mock.calls.filter(([url]) =>
    String(url).includes("/publication"),
  );
}

function renderCardElement(
  overrides: {
    publication?: Omit<typeof publication, "websiteVisible" | "infoboardVisible"> &
      Partial<Pick<typeof publication, "websiteVisible" | "infoboardVisible">> | null;
  } = {},
) {
  return (
    <TeamSettingsCard
      team={team}
      availableOrgUnits={[]}
      availableCompetitions={[]}
      currentTeamSeasonId="season-a"
      currentParticipationType="TRAINING"
      currentSeasonOrgUnit={null}
      currentSeasonPublication={
        overrides.publication === undefined ? publication : overrides.publication
      }
      canManage
    />
  );
}

function renderCard(
  overrides: {
    publication?: Omit<typeof publication, "websiteVisible" | "infoboardVisible"> &
      Partial<Pick<typeof publication, "websiteVisible" | "infoboardVisible">> | null;
  } = {},
) {
  return render(renderCardElement(overrides));
}

function saveButtons() {
  return screen.getAllByRole("button", { name: "Team speichern" });
}

beforeEach(() => {
  vi.clearAllMocks();
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.includes("/publication")) {
      const body =
        typeof init?.body === "string" ? JSON.parse(init.body) : {};
      return {
        ok: true,
        json: async () => ({
          message: "Website-Veröffentlichung wurde gespeichert.",
          publication: {
            websiteVisible: body.websiteVisible ?? publication.websiteVisible,
            infoboardVisible: body.infoboardVisible ?? publication.infoboardVisible,
            showNextMatch:
              typeof body.showNextMatch === "boolean"
                ? body.showNextMatch
                : publication.showNextMatch,
            showNextTournament:
              typeof body.showNextTournament === "boolean"
                ? body.showNextTournament
                : publication.showNextTournament,
            standingsEnabled: typeof body.standingsEnabled === "boolean" ? body.standingsEnabled : true,
            tournamentOnly: body.tournamentOnly === true,
            squadWebsiteVisible:
              typeof body.squadWebsiteVisible === "boolean"
                ? body.squadWebsiteVisible
                : publication.squadWebsiteVisible,
            trainerTeamWebsiteVisible:
              typeof body.trainerTeamWebsiteVisible === "boolean"
                ? body.trainerTeamWebsiteVisible
                : publication.trainerTeamWebsiteVisible,
            trainingWebsiteVisible:
              typeof body.trainingWebsiteVisible === "boolean"
                ? body.trainingWebsiteVisible
                : publication.trainingWebsiteVisible,
          },
        }),
      };
    }

    const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    return {
      ok: true,
      json: async () => ({
        message: "Team erfolgreich gespeichert.",
        team: {
          ...team,
          websiteVisible: body.websiteVisible ?? team.websiteVisible,
          infoboardVisible: body.infoboardVisible ?? team.infoboardVisible,
        },
      }),
    };
  });
});

describe("TeamSettingsCard seasonal next-event controls", () => {
  it("saves the tournament profile independently and keeps tournament publication explicit", async () => {
    renderCard();
    const mode = screen.getByRole("switch", { name: "Turniere statt Einzelspiele" });
    const matches = screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" });
    const tournaments = screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" });
    expect(mode).toHaveAccessibleDescription(/Blendet Einzelspiele/);

    await userEvent.click(mode);
    expect(matches).toBeDisabled();
    expect(matches).toHaveAttribute("aria-checked", "false");
    expect(tournaments).toBeEnabled();
    expect(tournaments).toHaveAttribute("aria-checked", "false");
    expect(publicationPatchCalls()).toHaveLength(0);

    await userEvent.click(saveButtons()[0]);
    await screen.findByText("Saisoneinstellungen wurden gespeichert.");
    expect(publicationPatchCalls()).toHaveLength(1);
    expect(JSON.parse(publicationPatchCalls()[0][1].body)).toEqual({ tournamentOnly: true, expected: expectedBaseline });
  });
  it("saves a standings-only opt-out and keeps other publication choices untouched", async () => {
    renderCard();
    const toggle = screen.getByRole("switch", { name: "Rangliste zulassen" });
    expect(toggle).toHaveAttribute("aria-checked", "true");

    await userEvent.click(toggle);
    expect(publicationPatchCalls()).toHaveLength(0);
    await userEvent.click(saveButtons()[0]);

    await waitFor(() => expect(publicationPatchCalls()).toHaveLength(1));
    const [url, init] = publicationPatchCalls()[0];
    expect(url).toBe("/api/teams/team-a/team-seasons/season-a/publication");
    expect(JSON.parse(init.body)).toEqual({ standingsEnabled: false, expected: expectedBaseline });
    await screen.findByText("Saisoneinstellungen wurden gespeichert.");
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(saveButtons()[0]).toBeDisabled();
  });
  it("keeps the standings change pending if the save response does not confirm it", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ publication: { ...publication, standingsEnabled: true } }),
    });
    renderCard();

    await userEvent.click(screen.getByRole("switch", { name: "Rangliste zulassen" }));
    await userEvent.click(saveButtons()[0]);

    await screen.findByText("Die Ranglisten-Einstellung wurde nicht bestätigt. Bitte erneut versuchen.");
    expect(saveButtons()[0]).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("exposes the sport default and applies it only to the draft", async () => {
    renderCard();
    const effective = screen.getByTestId("effective-sport-offer");
    expect(effective).toHaveTextContent("gültige Liga-Datenquelle fehlt");
    await userEvent.click(screen.getByRole("button", {name:"Sportprofil-Vorschlag übernehmen"}));
    expect(screen.getByRole("switch", {name:"Rangliste zulassen"})).not.toBeChecked();
    expect(publicationPatchCalls()).toHaveLength(0);
    expect(effective).toHaveTextContent("Rangliste in dieser Saison deaktiviert");
  });

  it("renders persisted state associated with the current season", () => {
    renderCard();

    expect(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    ).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText(/Einstellungen für Saison 2026\/27/)).toBeVisible();
    expect(screen.getByText(/mit «Team speichern» übernommen/)).toBeVisible();
  });

  it("enables Team speichern when only showNextMatch changes", async () => {
    renderCard();

    expect(saveButtons()[0]).toBeDisabled();

    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    );

    expect(saveButtons()[0]).toBeEnabled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("persists only the changed showNextMatch setting via Team speichern", async () => {
    renderCard();

    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    );
    await userEvent.click(saveButtons()[0]);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/teams/team-a/team-seasons/season-a/publication",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ showNextMatch: false, expected: expectedBaseline }),
        }),
      ),
    );
    expect(fetchMock).not.toHaveBeenCalledWith(
      "/api/teams/team-a",
      expect.anything(),
    );
    expect(
      screen.getByText("Website-Veröffentlichung wurde gespeichert."),
    ).toBeVisible();
    expect(refresh).toHaveBeenCalled();
  });

  it("persists only the changed showNextTournament setting via Team speichern", async () => {
    renderCard();

    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    );
    await userEvent.click(saveButtons()[0]);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/teams/team-a/team-seasons/season-a/publication",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ showNextTournament: true, expected: expectedBaseline }),
        }),
      ),
    );
  });

  it("persists both publication settings in one save", async () => {
    renderCard();

    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    );
    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    );
    await userEvent.click(saveButtons()[0]);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/teams/team-a/team-seasons/season-a/publication",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({
            showNextMatch: false,
            showNextTournament: true,
            expected: expectedBaseline,
          }),
        }),
      ),
    );
  });

  it("TEAM-PUBLIC-NEXT-EVENT-01G regression: tournament-only false/true lifecycle", async () => {
    const onPublicationSaved = vi.fn();
    const view = render(
      <TeamSettingsCard
        team={team}
        availableOrgUnits={[]}
        availableCompetitions={[]}
        currentTeamSeasonId="season-a"
        currentParticipationType="TRAINING"
        currentSeasonOrgUnit={null}
        currentSeasonPublication={publication}
        canManage
        onPublicationSaved={onPublicationSaved}
      />,
    );

    expect(saveButtons()[0]).toBeDisabled();
    expect(publicationPatchCalls()).toHaveLength(0);

    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    );
    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    );

    expect(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    ).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(saveButtons()[0]).toBeEnabled();
    expect(publicationPatchCalls()).toHaveLength(0);

    await userEvent.click(saveButtons()[0]);

    await waitFor(() => expect(publicationPatchCalls()).toHaveLength(1));
    expect(publicationPatchCalls()[0]).toEqual([
      "/api/teams/team-a/team-seasons/season-a/publication",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({
          showNextMatch: false,
          showNextTournament: true,
            expected: expectedBaseline,
        }),
      }),
    ]);
    expect(onPublicationSaved).toHaveBeenCalledWith({
      websiteVisible: false,
      infoboardVisible: false,
      showNextMatch: false,
      showNextTournament: true,
      standingsEnabled: true,
      tournamentOnly: false,
      squadWebsiteVisible: true,
      trainerTeamWebsiteVisible: true,
      trainingWebsiteVisible: true,
    });
    expect(saveButtons()[0]).toBeDisabled();

    view.rerender(
      renderCardElement({
        publication: {
          seasonName: "Saison 2026/27",
          showNextMatch: false,
          showNextTournament: true,
          squadWebsiteVisible: true,
          trainerTeamWebsiteVisible: true,
          trainingWebsiteVisible: true,
        },
      }),
    );

    expect(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    ).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(saveButtons()[0]).toBeDisabled();
  });

  it("keeps tournament-only draft edits when parent rerenders with a new object but unchanged canonical booleans", async () => {
    const view = renderCard();

    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    );
    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    );

    view.rerender(
      renderCardElement({
        publication: {
          seasonName: publication.seasonName,
          showNextMatch: publication.showNextMatch,
          showNextTournament: publication.showNextTournament,
          squadWebsiteVisible: publication.squadWebsiteVisible,
          trainerTeamWebsiteVisible: publication.trainerTeamWebsiteVisible,
          trainingWebsiteVisible: publication.trainingWebsiteVisible,
        },
      }),
    );

    expect(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    ).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(saveButtons()[0]).toBeEnabled();
    expect(publicationPatchCalls()).toHaveLength(0);
  });

  it.each([
    {
      label: "ON/OFF",
      initial: { showNextMatch: true, showNextTournament: false },
      toggles: [] as const,
      expectedBody: null,
    },
    {
      label: "ON/ON",
      initial: { showNextMatch: true, showNextTournament: false },
      toggles: ["tournament"] as const,
      expectedBody: { showNextTournament: true },
    },
    {
      label: "OFF/OFF",
      initial: { showNextMatch: true, showNextTournament: false },
      toggles: ["match"] as const,
      expectedBody: { showNextMatch: false },
    },
    {
      label: "OFF/ON",
      initial: { showNextMatch: true, showNextTournament: false },
      toggles: ["match", "tournament"] as const,
      expectedBody: { showNextMatch: false, showNextTournament: true },
    },
  ])(
    "supports publication combination $label",
    async ({ initial, toggles, expectedBody }) => {
      renderCard({
        publication: {
          seasonName: publication.seasonName,
          ...initial,
        },
      });

      for (const toggle of toggles) {
        await userEvent.click(
          screen.getByRole("switch", {
            name:
              toggle === "match"
                ? "Nächstes Spiel anzeigen"
                : "Nächstes Turnier anzeigen",
          }),
        );
      }

      if (!expectedBody) {
        expect(saveButtons()[0]).toBeDisabled();
        expect(publicationPatchCalls()).toHaveLength(0);
        return;
      }

      await userEvent.click(saveButtons()[0]);

      await waitFor(() => expect(publicationPatchCalls()).toHaveLength(1));
      expect(publicationPatchCalls()[0]).toEqual([
        "/api/teams/team-a/team-seasons/season-a/publication",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ ...expectedBody, expected: expectedBaseline }),
        }),
      ]);
    },
  );

  it("refetches persisted publication state after save", async () => {
    const view = renderCard();

    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    );
    await userEvent.click(saveButtons()[0]);

    await waitFor(() => expect(refresh).toHaveBeenCalled());

    view.rerender(
      <TeamSettingsCard
        team={team}
        availableOrgUnits={[]}
        availableCompetitions={[]}
        currentTeamSeasonId="season-a"
        currentParticipationType="TRAINING"
        currentSeasonOrgUnit={null}
        currentSeasonPublication={{
          seasonName: "Saison 2026/27",
          showNextMatch: true,
          showNextTournament: true,
          squadWebsiteVisible: true,
          trainerTeamWebsiteVisible: true,
        }}
        canManage
      />,
    );

    expect(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(saveButtons()[0]).toBeDisabled();
  });

  it("shows the existing inline error behavior when publication save fails", async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes("/publication")) {
        return {
          ok: false,
          json: async () => ({ error: "Speichern fehlgeschlagen." }),
        };
      }

      return {
        ok: true,
        json: async () => ({ message: "Team erfolgreich gespeichert.", team }),
      };
    });

    renderCard();
    const toggle = screen.getByRole("switch", {
      name: "Nächstes Turnier anzeigen",
    });

    await userEvent.click(toggle);
    await userEvent.click(saveButtons()[0]);

    await waitFor(() =>
      expect(screen.getByText("Speichern fehlgeschlagen.")).toBeVisible(),
    );
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(saveButtons()[0]).toBeEnabled();
  });

  it("does not PATCH publication before Team speichern and remount restores canonical values", async () => {
    const view = renderCard();

    expect(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    ).toHaveAttribute("aria-checked", "false");
    expect(saveButtons()[0]).toBeDisabled();

    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    );

    expect(saveButtons()[0]).toBeEnabled();
    expect(publicationPatchCalls()).toHaveLength(0);

    view.unmount();
    const remounted = renderCard();

    expect(
      screen.getByRole("switch", { name: "Nächstes Spiel anzeigen" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    ).toHaveAttribute("aria-checked", "false");
    expect(saveButtons()[0]).toBeDisabled();
    expect(publicationPatchCalls()).toHaveLength(0);

    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    );
    expect(saveButtons()[0]).toBeEnabled();
    await userEvent.click(saveButtons()[0]);

    await waitFor(() => expect(publicationPatchCalls()).toHaveLength(1));
    expect(publicationPatchCalls()[0]).toEqual([
      "/api/teams/team-a/team-seasons/season-a/publication",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ showNextTournament: true, expected: expectedBaseline }),
      }),
    ]);
    expect(saveButtons()[0]).toBeDisabled();

    remounted.rerender(
      renderCardElement({
        publication: {
          seasonName: "Saison 2026/27",
          showNextMatch: true,
          showNextTournament: true,
        },
      }),
    );

    expect(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(saveButtons()[0]).toBeDisabled();
  });

  it("discards unsaved publication edits when canonical boolean props change from the server", async () => {
    const view = renderCard();

    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    );
    expect(saveButtons()[0]).toBeEnabled();
    expect(publicationPatchCalls()).toHaveLength(0);

    view.rerender(
      renderCardElement({
        publication: {
          seasonName: publication.seasonName,
          showNextMatch: false,
          showNextTournament: false,
        },
      }),
    );

    expect(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    ).toHaveAttribute("aria-checked", "false");
    expect(saveButtons()[0]).toBeDisabled();
    expect(publicationPatchCalls()).toHaveLength(0);
  });

  it("saves publication and normal Team fields through their respective endpoints", async () => {
    renderCard();

    await userEvent.clear(screen.getByPlaceholderText("z. B. FC Allschwil Junioren B2"));
    await userEvent.type(
      screen.getByPlaceholderText("z. B. FC Allschwil Junioren B2"),
      "Team A Updated",
    );
    await userEvent.click(
      screen.getByRole("switch", { name: "Nächstes Turnier anzeigen" }),
    );
    await userEvent.click(saveButtons()[0]);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/teams/team-a",
      expect.objectContaining({
        method: "PATCH",
        body: expect.stringContaining("Team A Updated"),
      }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/teams/team-a/team-seasons/season-a/publication",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ showNextTournament: true, expected: expectedBaseline }),
      }),
    );
    expect(saveButtons()[0]).toBeDisabled();
  });

  it("does not regress normal Team save behaviour", async () => {
    renderCard();

    await userEvent.clear(screen.getByPlaceholderText("z. B. FC Allschwil Junioren B2"));
    await userEvent.type(
      screen.getByPlaceholderText("z. B. FC Allschwil Junioren B2"),
      "Team A Updated",
    );
    await userEvent.click(saveButtons()[0]);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/teams/team-a",
        expect.objectContaining({
          method: "PATCH",
          body: expect.stringContaining("Team A Updated"),
        }),
      ),
    );
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining("/publication"),
      expect.anything(),
    );
    expect(screen.getByText("Team erfolgreich gespeichert.")).toBeVisible();
  });

  it("renders persisted squad and trainer team visibility for the current season", () => {
    renderCard({
      publication: {
        seasonName: "Saison 2026/27",
        showNextMatch: true,
        showNextTournament: false,
        squadWebsiteVisible: false,
        trainerTeamWebsiteVisible: true,
      },
    });

    expect(
      screen.getByRole("switch", { name: "Kader auf Teamseite anzeigen" }),
    ).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByRole("switch", { name: "Trainerteam auf Teamseite anzeigen" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it.each([
    {
      label: "squadWebsiteVisible true → false",
      toggleName: "Kader auf Teamseite anzeigen",
      field: "squadWebsiteVisible",
      initial: true,
      next: false,
    },
    {
      label: "squadWebsiteVisible false → true",
      toggleName: "Kader auf Teamseite anzeigen",
      field: "squadWebsiteVisible",
      initial: false,
      next: true,
    },
    {
      label: "trainerTeamWebsiteVisible true → false",
      toggleName: "Trainerteam auf Teamseite anzeigen",
      field: "trainerTeamWebsiteVisible",
      initial: true,
      next: false,
    },
    {
      label: "trainerTeamWebsiteVisible false → true",
      toggleName: "Trainerteam auf Teamseite anzeigen",
      field: "trainerTeamWebsiteVisible",
      initial: false,
      next: true,
    },
    {
      label: "trainingWebsiteVisible true → false",
      toggleName: "Trainingszeiten auf Teamseite anzeigen",
      field: "trainingWebsiteVisible",
      initial: true,
      next: false,
    },
    {
      label: "trainingWebsiteVisible false → true",
      toggleName: "Trainingszeiten auf Teamseite anzeigen",
      field: "trainingWebsiteVisible",
      initial: false,
      next: true,
    },
  ])("persists $label via Team speichern", async ({ toggleName, field, initial, next }) => {
    renderCard({
      publication: {
        seasonName: "Saison 2026/27",
        showNextMatch: true,
        showNextTournament: false,
        squadWebsiteVisible:
          field === "squadWebsiteVisible" ? initial : publication.squadWebsiteVisible,
        trainerTeamWebsiteVisible:
          field === "trainerTeamWebsiteVisible"
            ? initial
            : publication.trainerTeamWebsiteVisible,
        trainingWebsiteVisible:
          field === "trainingWebsiteVisible"
            ? initial
            : publication.trainingWebsiteVisible,
      },
    });

    await userEvent.click(screen.getByRole("switch", { name: toggleName }));
    await userEvent.click(saveButtons()[0]);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/teams/team-a/team-seasons/season-a/publication",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ [field]: next, expected: { ...expectedBaseline, [field]: initial } }),
        }),
      ),
    );
  });
});

describe("Team channel permissions", () => {
  it("only saves an explicitly changed season channel", async () => {
    renderCard();
    const user = userEvent.setup();
    await user.click(screen.getByRole("switch", { name: "Website-Freigabe für diese Saison" }));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(saveButtons()[0]);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [[url, init]] = publicationPatchCalls();
    expect(url).toBe("/api/teams/team-a/team-seasons/season-a/publication");
    expect(JSON.parse(init.body)).toEqual({ websiteVisible: true, expected: expectedBaseline });
  });

  it("only saves an explicitly changed master channel", async () => {
    renderCard();
    const user = userEvent.setup();
    await user.click(screen.getByRole("switch", { name: "Website-Freigabe für das Team" }));
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(saveButtons()[0]);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [[url, init]] = fetchMock.mock.calls;
    expect(url).toBe("/api/teams/team-a");
    expect(JSON.parse(init.body)).toHaveProperty("websiteVisible", false);
    expect(JSON.parse(init.body)).not.toHaveProperty("infoboardVisible");
  });

  async function openHeader() {
    const user = userEvent.setup();
    render(
      <TeamCockpitVisibilityBar
        teamId="team-a"
        teamSeasonId="season-a"
        seasonName="Saison 2026/27"
        seasonActive
        websiteEnabledForTeam={false}
        infoboardEnabledForTeam
        websiteVisible
        infoboardVisible={false}
        canManage
      />,
    );
    await user.click(screen.getByText("Sichtbarkeit"));
    return user;
  }

  it("shows effective permissions and saves only the chosen channel from the header", async () => {
    const user = await openHeader();
    const website = screen.getByRole("switch", { name: "Website" });
    expect(website).toBeDisabled();
    expect(website).not.toBeChecked();
    await user.click(screen.getByRole("switch", { name: "Infoboard" }));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [[url, init]] = publicationPatchCalls();
    expect(url).toBe("/api/teams/team-a/team-seasons/season-a/publication");
    expect(JSON.parse(init.body)).toEqual({ infoboardVisible: true });
    expect(screen.getByRole("switch", { name: "Infoboard" })).toBeChecked();
  });

  it("restores the prior header state if the response does not confirm the change", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ publication }) });
    const user = await openHeader();
    const infoboard = screen.getByRole("switch", { name: "Infoboard" });
    await user.click(infoboard);

    expect(await screen.findByRole("alert")).toHaveTextContent("nicht bestätigt");
    expect(infoboard).not.toBeChecked();
    expect(infoboard).toBeEnabled();
  });
});
