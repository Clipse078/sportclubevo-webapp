// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import TeamSeasonAudiencePreview from "../TeamSeasonAudiencePreview";

const props = { teamId: "team", teamSeasonId: "season", primaryOrgUnitId: "unit" };

afterEach(() => vi.unstubAllGlobals());

it("starts only on user intent, suppresses double submission, and shows only counts", async () => {
  let finish: (response: Response) => void;
  const fetchMock = vi.fn(() => new Promise<Response>(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", fetchMock);
  render(<TeamSeasonAudiencePreview {...props} />);
  expect(fetchMock).not.toHaveBeenCalled();
  const button = screen.getByRole("button", { name: "Team-Zielgruppe prüfen" });
  fireEvent.click(button);
  fireEvent.click(button);
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
    "/api/teams/team/team-seasons/season/audience-preview?primaryOrgUnitId=unit",
    expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }),
  );
  expect(button).toBeDisabled();
  await act(async () => finish(Response.json({ total: 4, viaGuardian: 2 })));
  expect(screen.getByRole("status")).toHaveTextContent("4 erreichbare Konten · davon 2 über Erziehungsberechtigte");
});

it("offers retry after a denial and discards an unmounted season's response", async () => {
  let finish: (response: Response) => void;
  const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }));
  vi.stubGlobal("fetch", fetchMock);
  const view = render(<TeamSeasonAudiencePreview key="previous" {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Team-Zielgruppe prüfen" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("fehlt die Berechtigung");
  fireEvent.click(screen.getByRole("button", { name: "Team-Zielgruppe prüfen" }));
  view.rerender(<TeamSeasonAudiencePreview key="next" {...props} teamSeasonId="new-season" />);
  expect(fetchMock.mock.lastCall?.[1].signal?.aborted).toBe(true);
  await act(async () => finish(Response.json({ total: 4, viaGuardian: 2 })));
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
