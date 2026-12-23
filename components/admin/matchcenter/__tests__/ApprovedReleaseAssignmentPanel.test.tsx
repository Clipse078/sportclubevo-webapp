/**
 * @vitest-environment jsdom
 */

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import ApprovedReleaseAssignmentPanel from "../ApprovedReleaseAssignmentPanel";

afterEach(() => { vi.unstubAllGlobals(); });

describe("ApprovedReleaseAssignmentPanel", () => {
  it("renders approved candidates with Aufbieten action", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ squad: { selected: [] } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const onAssigned = vi.fn();
    render(
      <ApprovedReleaseAssignmentPanel
        eventId="event-1"
        variant="match"
        canMutateSquad
        onAssigned={onAssigned}
        candidates={[
          {
            requestId: "req-1",
            personId: "p1",
            personDisplayName: "SCE Testspieler 01",
            sourceTeamSeasonId: "ts-b1",
            sourceTeamLabel: "Junioren B1",
            statusLabel: "Genehmigt",
            availabilityLabel: "Offen",
            availabilityTone: "muted",
            conflictHints: [],
            canAssign: true,
            assignBlockedReason: null,
            assignWarning: null,
            version: "2026-10-11T00:00:00.000Z",
          },
        ]}
      />,
    );

    expect(screen.getByTestId("approved-release-assignment")).toBeInTheDocument();
    expect(screen.getByText("SCE Testspieler 01")).toBeInTheDocument();
    expect(screen.getByText("Junioren B1")).toBeInTheDocument();

    await userEvent.click(screen.getByTestId("approved-release-assign-req-1"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/matchcenter/event-1/player-release-requests/req-1/assign",
      { method: "POST" },
    );
    expect(onAssigned).toHaveBeenCalled();
  });

  it("pages approved releases and scopes assignment to permitted rows", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const candidates = Array.from({ length: 250 }, (_, i) => ({
      requestId: "r" + i, personId: "p" + i, personDisplayName: "Renée " + i,
      sourceTeamSeasonId: "s" + i, sourceTeamLabel: i >= 248 ? "Süd" : "Nord",
      statusLabel: "Genehmigt", availabilityLabel: "Offen", availabilityTone: "muted" as const,
      conflictHints: [], canAssign: i !== 249, assignBlockedReason: i === 249 ? "Gesperrt" : null,
      assignWarning: null, version: "1",
    }));
    const props = { eventId: "t", variant: "tournament" as const, candidates, onAssigned: vi.fn() };
    const { rerender } = render(<ApprovedReleaseAssignmentPanel {...props} canMutateSquad />);
    expect(screen.getAllByRole("listitem")).toHaveLength(12);
    await userEvent.click(screen.getByRole("button", { name: "Nächste" }));
    expect(screen.getByText("Renée 12")).toBeInTheDocument();
    const input = screen.getByRole("searchbox");
    fireEvent.change(input, { target: { value: "sud renee" } });
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /^Aufbieten/ })).toHaveLength(1);
    expect(screen.getByText("Gesperrt")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Jetzt aufbietbar/ }));
    expect(screen.queryByText("Gesperrt")).toBeNull();
    rerender(<ApprovedReleaseAssignmentPanel {...props} canMutateSquad={false} />);
    expect(screen.queryByRole("button", { name: /^Aufbieten|Jetzt aufbietbar/ })).toBeNull();
    expect(screen.getByText("Gesperrt")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Filter zurücksetzen" }));
    expect(input).toHaveFocus();
    expect(screen.getByText("Renée 0")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
