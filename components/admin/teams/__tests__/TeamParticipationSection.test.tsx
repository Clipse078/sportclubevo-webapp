/**
 * @vitest-environment jsdom
 */

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import TeamParticipationSection from "../TeamParticipationSection";

const UPCOMING = {
  teamSeasonId: "ts-01",
  events: [
    {
      eventKind: "TRAINING" as const,
      trainingSessionId: "session-01",
      title: "Dienstagstraining",
      date: "2026-08-26",
      eventKindLabel: "Training",
    },
  ],
};

const EVENT_DATA = {
  event: {
    eventKind: "TRAINING" as const,
    trainingSessionId: "session-01",
    title: "Dienstagstraining",
    date: "2026-08-26",
    eventKindLabel: "Training",
  },
  summary: {
    totalPlayers: 2,
    counts: { open: 1, yes: 1, no: 0, maybe: 0 },
  },
  players: [
    {
      personId: "p1",
      displayName: "Leon Muster",
      shirtNumber: 10,
      responseId: "r1",
      status: "YES" as const,
      statusLabel: "Dabei",
      responseSource: "PARENT" as const,
      responseSourceLabel: "Eltern",
      note: null,
      respondedAt: "2026-08-25T10:00:00.000Z",
    },
    {
      personId: "p2",
      displayName: "Luca Beispiel",
      shirtNumber: null,
      responseId: null,
      status: "OPEN" as const,
      statusLabel: "Offen",
      responseSource: null,
      responseSourceLabel: null,
      note: null,
      respondedAt: null,
    },
  ],
};

describe("TEAM-COCKPIT-03A — TeamParticipationSection", () => {
  it("renders participation table with German labels", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => EVENT_DATA,
      }),
    );

    render(
      <TeamParticipationSection
        teamId="team-01"
        teamSeasonId="ts-01"
        initialUpcoming={UPCOMING}
      />,
    );

    expect(screen.getByTestId("team-participation-section")).toBeInTheDocument();
    expect(screen.getByText("Teilnahmen")).toBeInTheDocument();
    expect(await screen.findByTestId("team-participation-player-p1")).toHaveTextContent(
      "Leon Muster",
    );
    expect(screen.getByTestId("team-participation-player-p1")).toHaveTextContent("Dabei");
    expect(screen.getByTestId("team-participation-player-p1")).toHaveTextContent("Eltern");
    expect(screen.getByTestId("team-participation-summary")).toHaveTextContent(
      "2 Spieler · 1 dabei · 1 offen",
    );
  });

  it("shows empty state when no upcoming events", () => {
    render(
      <TeamParticipationSection
        teamId="team-01"
        teamSeasonId="ts-01"
        initialUpcoming={{ teamSeasonId: "ts-01", events: [] }}
      />,
    );

    expect(
      screen.getByText("Keine anstehenden Events für Teilnahme-Rückmeldungen."),
    ).toBeInTheDocument();
  });

  it("allows switching between upcoming events", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => EVENT_DATA,
      }),
    );

    render(
      <TeamParticipationSection
        teamId="team-01"
        teamSeasonId="ts-01"
        initialUpcoming={{
          teamSeasonId: "ts-01",
          events: [
            ...UPCOMING.events,
            {
              eventKind: "MATCH",
              eventId: "match-01",
              title: "Heimspiel",
              date: "2026-08-27",
              eventKindLabel: "Spiel",
            },
          ],
        }}
      />,
    );

    await user.click(screen.getByTestId("team-participation-event-MATCH:match-01"));
    expect(screen.getByTestId("team-participation-event-MATCH:match-01")).toBeInTheDocument();
  });

  it("clears previous responses on a failed switch and retries the selected date", async () => {
    const user = userEvent.setup();
    const success = { ok: true, json: async () => EVENT_DATA };
    const request = vi.fn().mockResolvedValueOnce(success).mockResolvedValueOnce({ ok: false }).mockResolvedValue(success);
    vi.stubGlobal("fetch", request);
    const events = [1, 2, 3, 4].map(i => ({
      ...UPCOMING.events[0], trainingSessionId: "s" + i, date: "2026-12-1" + i,
    }));
    render(<TeamParticipationSection teamId="team-01" teamSeasonId="ts-01" initialUpcoming={{ ...UPCOMING, events }} />);
    await screen.findByTestId("team-participation-player-p1");
    await user.selectOptions(screen.getByLabelText("Termin auswählen"), "TRAINING:s3");
    await screen.findByRole("alert");
    expect(request.mock.calls[0][1].signal.aborted).toBe(true);
    expect(screen.queryByTestId("team-participation-player-p1")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    await screen.findByTestId("team-participation-player-p1");
    expect(request.mock.calls[2][0]).toContain("trainingSessionId=s3");
  });

  it("keeps the latest audience and prevents blank direct sends without blocking reminders", async () => {
    const user = userEvent.setup();
    const request = vi.fn(async (url: string, init: RequestInit) => ({
      ok: true,
      json: async () => url.endsWith("/preview")
        ? (String(init.body).includes("DECLINED_ONLY")
          ? { previewLabel: "0 Absagen", effectiveCount: 0 }
          : { previewLabel: "2 Empfänger", effectiveCount: 2 })
        : EVENT_DATA,
    }));
    vi.stubGlobal("fetch", request);
    render(<TeamParticipationSection teamId="team-01" teamSeasonId="ts-01" initialUpcoming={UPCOMING} canSendEventCommunication />);
    await screen.findByText(/2 Empfänger/);
    await user.click(screen.getByRole("button", { name: "Nur Absagen" }));
    await screen.findByText(/0 Absagen/);
    expect(request.mock.calls.find(([url]) => url.endsWith("/preview"))?.[1].signal?.aborted).toBe(true);
    expect(screen.getByRole("button", { name: "Nur Absagen" })).toHaveAttribute("aria-pressed", "true");
    const input = screen.getByRole("textbox", { name: "Nachricht" });
    await user.type(input, "   ");
    expect(screen.getByTestId("event-comm-send-message")).toBeDisabled();
    expect(screen.getByTestId("event-comm-send-alert")).toBeDisabled();
    expect(screen.getByTestId("event-comm-send-announcement")).toBeDisabled();
    expect(screen.getByTestId("event-comm-remind-no-response")).toBeEnabled();
    await user.type(input, "Training");
    expect(screen.getByTestId("event-comm-send-message")).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Alle Eingeladenen" }));
    await screen.findByText(/2 Empfänger/);
    expect(screen.getByTestId("event-comm-send-message")).toBeEnabled();
    expect(request.mock.calls.some(([url]) => url.endsWith("/send"))).toBe(false);
  });
});
