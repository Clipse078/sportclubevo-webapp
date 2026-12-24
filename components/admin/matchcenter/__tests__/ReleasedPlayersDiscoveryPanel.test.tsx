/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ReleasedPlayersDiscoveryPanel from "@/components/admin/matchcenter/ReleasedPlayersDiscoveryPanel";

afterEach(() => { vi.unstubAllGlobals(); });

describe("ReleasedPlayersDiscoveryPanel", () => {
  it("shows entry button before expanding discovery", () => {
    render(
      <ReleasedPlayersDiscoveryPanel eventId="event-1" variant="match" canMutateSquad />,
    );
    expect(screen.getByTestId("released-players-discovery-open")).toBeInTheDocument();
  });

  it("loads discovery API when opened", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ canRequest: true, players: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <ReleasedPlayersDiscoveryPanel eventId="event-1" variant="match" canMutateSquad />,
    );
    await userEvent.click(screen.getByTestId("released-players-discovery-open"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/matchcenter/event-1/released-players",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  const players = Array.from({ length: 100 }, (_, i) => ({
    releaseId: "r" + i, personDisplayName: "Test " + i, sourceTeamLabel: i >= 97 ? "U18" : "U16",
    releaseReason: "Turnier", maxMinutesLabel: null, validityLabel: "Juni",
    availabilityTone: "success", availabilityLabel: "Verfügbar", suitabilityLabel: "Passend",
    conflictHints: [], canRequest: i !== 98, requestBlockedReason: i === 98 ? "Gesperrt" : null,
    request: i === 99 ? { id: "req", status: "PENDING", statusLabel: "Offen", version: "v3" } : null,
  }));
  const success = { ok: true, json: async () => ({ players, canRequest: true }) };

  it("retries, filters by team, keeps withdrawals versioned and clears denied data", async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce(success)
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({ error: "Kein Zugriff" }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<ReleasedPlayersDiscoveryPanel eventId="t" variant="tournament" canMutateSquad />);
    await userEvent.click(screen.getByTestId("released-players-discovery-open"));
    await userEvent.click(await screen.findByRole("button", { name: "Freigaben neu laden" }));
    const input = await screen.findByRole("searchbox");
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    fireEvent.change(input, { target: { value: "U18" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getAllByRole("button", { name: /^Anfragen/ })).toHaveLength(1);
    const filter = screen.getByRole("button", { name: /Jetzt anfragbar/ });
    await userEvent.click(filter);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByTestId("released-player-request-r97")).toBeInTheDocument();
    await userEvent.click(filter);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await userEvent.click(screen.getByRole("button", { name: /Zurückziehen · Test 99/ }));
    expect(fetchMock).toHaveBeenNthCalledWith(3,
      "/api/tournamentcenter/t/player-release-requests/req/cancel",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ expectedVersion: "v3" }) }));
    expect(await screen.findByText("Kein Zugriff")).toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  it("aborts discovery on event change and keeps view-only rows non-actionable", async () => {
    const fetchMock = vi.fn().mockImplementationOnce(() => new Promise(() => {})).mockResolvedValueOnce(success);
    vi.stubGlobal("fetch", fetchMock);
    const { rerender } = render(<ReleasedPlayersDiscoveryPanel eventId="a" variant="match" canMutateSquad />);
    await userEvent.click(screen.getByTestId("released-players-discovery-open"));
    rerender(<ReleasedPlayersDiscoveryPanel eventId="b" variant="match" canMutateSquad={false} />);
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
    await userEvent.click(screen.getByTestId("released-players-discovery-open"));
    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "U18" } });
    expect(screen.getByText("Test 99")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Anfragen|Zurückziehen|anfragbar/ })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
