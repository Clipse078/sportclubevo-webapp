/**
 * @vitest-environment jsdom
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SCE_CLUB_GRID_CLASS } from "../SceClubGrid";
import { SceClubTeamSelectorDialog } from "../SceClubTeamSelectorDialog";

const CLUBS = [
  {
    id: "club-1",
    name: "BSC Old Boys",
    shortName: null,
    alternativeName: null,
    logoUrl: null,
    status: "active" as const,
    teamCount: 1,
  },
];

function jsonResponse(data: unknown): Response {
  return { ok: true, status: 200, json: async () => data } as Response;
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("SceClubTeamSelectorDialog", () => {
  it("shows clubs immediately on open before typing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.startsWith("/api/club-directory/clubs")) {
          return jsonResponse({ clubs: CLUBS, meta: { total: 1, limit: 200, skip: 0, hasMore: false } });
        }
        throw new Error(url);
      }),
    );

    render(
      <SceClubTeamSelectorDialog
        open
        onOpenChange={() => {}}
        mode="CLUB_ONLY"
        onConfirm={() => {}}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("sce-club-team-selector-grid")).toBeTruthy();
    });
    expect(screen.getByText("BSC Old Boys")).toBeTruthy();
    const grid = screen.getByTestId("sce-club-team-selector-grid");
    expect(SCE_CLUB_GRID_CLASS.split(" ").every((token) => grid.className.includes(token))).toBe(
      true,
    );
    expect(screen.getByTestId("sce-club-team-selector-club-scroll").className).toContain(
      "sce-scroll-region-dark",
    );
  });

  it("cancels the previous club's team list and rejects a late or mismatched response", async () => {
    const club2 = { ...CLUBS[0], id: "club-2", name: "FC Basel" };
    const requests: Array<{ club: string; signal: AbortSignal; resolve(response: Response): void }> = [];
    vi.stubGlobal("fetch", vi.fn((url: string, options?: RequestInit) => {
      if (url.startsWith("/api/club-directory/clubs")) {
        return Promise.resolve(jsonResponse({ clubs: [...CLUBS, club2], meta: { total: 2, limit: 200, skip: 0, hasMore: false } }));
      }
      const club = url.match(/\/selectable\/([^/]+)\/teams$/)?.[1];
      if (!club || !options?.signal) throw Error("Expected scoped cancellable team request");
      return new Promise<Response>((resolve) => requests.push({ club, signal: options.signal!, resolve }));
    }));
    const onConfirm = vi.fn();
    const props = { open: true, mode: "CLUB_THEN_TEAM" as const, onOpenChange: vi.fn(), onConfirm };
    const { rerender } = render(<SceClubTeamSelectorDialog {...props} />);
    fireEvent.click(await screen.findByTestId("sce-club-card-club-1"));
    await waitFor(() => expect(requests).toHaveLength(1));
    fireEvent.click(screen.getByTestId("sce-club-team-selector-back-to-clubs"));
    expect(requests[0].signal.aborted).toBe(true);
    fireEvent.click(screen.getByTestId("sce-club-card-club-2"));
    await waitFor(() => expect(requests).toHaveLength(2));
    const team = (id: string, clubId: string) => ({ id, clubId, name: id, shortName: null, categoryLabel: null });
    await act(async () => requests[0].resolve(jsonResponse({ teams: [team("obsolete", "club-1")] })));
    expect(screen.queryByTestId("sce-team-row-obsolete")).toBeNull();
    await act(async () => requests[1].resolve(jsonResponse({ teams: [team("current", "club-2"), team("wrong-club", "club-1")] })));
    expect(await screen.findByTestId("sce-team-row-current")).toBeTruthy();
    expect(screen.queryByTestId("sce-team-row-wrong-club")).toBeNull();
    fireEvent.click(screen.getByTestId("sce-team-row-current"));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({
      club: expect.objectContaining({ id: "club-2" }),
      team: expect.objectContaining({ id: "current", clubId: "club-2" }),
    }));
    rerender(<SceClubTeamSelectorDialog {...props} open={false} />);
    expect(requests[1].signal.aborted).toBe(true);
  });

  it("filters visible clubs when search changes", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.startsWith("/api/club-directory/clubs")) {
          return jsonResponse({
            clubs: [
              ...CLUBS,
              {
                id: "club-2",
                name: "FC Basel",
                shortName: null,
                alternativeName: null,
                logoUrl: null,
                status: "active",
                teamCount: 0,
              },
            ],
            meta: { total: 2, limit: 200, skip: 0, hasMore: false },
          });
        }
        throw new Error(url);
      }),
    );

    render(
      <SceClubTeamSelectorDialog
        open
        onOpenChange={() => {}}
        mode="CLUB_ONLY"
        onConfirm={() => {}}
      />,
    );

    await waitFor(() => expect(screen.getByText("FC Basel")).toBeTruthy());
    fireEvent.change(screen.getByTestId("sce-club-team-selector-search"), {
      target: { value: "old" },
    });
    expect(screen.queryByText("FC Basel")).toBeNull();
    expect(screen.getByText("BSC Old Boys")).toBeTruthy();
  });
});
