/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SfvSpieldetailsDisclosure from "../SfvSpieldetailsDisclosure";
import SfvSpieldetailsSurface from "../SfvSpieldetailsSurface";
import type { SfvSpieldetailsMatchBrief } from "@/lib/matchcenter/sfv-spieldetails-match-brief";

const BRIEF: SfvSpieldetailsMatchBrief = {
  homeName: "FC Allschwil",
  awayName: "FC Gäste",
  homeLogoUrl: null,
  awayLogoUrl: null,
  scoreHome: 2,
  scoreAway: 1,
  halfTimeLabel: "HT 1:0",
  competitionLabel: "2. Liga",
  venueLabel: "Sportanlage",
  dateLabel: "1. Jan. 2026",
  clubSide: "HOME",
};

describe("SfvSpieldetailsDisclosure", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("cancels and isolates a previous match while loading the next one", async () => {
    const calls: {url: string; signal: AbortSignal | null | undefined; resolve: (res: Response) => void}[] = [];
    vi.stubGlobal("fetch",vi.fn((url:string, init:RequestInit)=>new Promise<Response>(resolve=>{
      calls.push({url,signal:init.signal,resolve});
    })));
    const result = (name:string)=>({
      status:200,
      json:async()=>({payload:{
        starters:[], bench:[], goals:[], cards:[], substitutions:[],
        timeline:[{sortKey:12000,minuteLabel:"12'",side:"HOME",kind:"goal",primaryText:name,secondaryText:"Tor",scoreAfterLabel:"1:0"}],
        rosterHome:[],rosterAway:[],sectionStatus:{starters:"empty",bench:"empty",goals:"available",cards:"empty",substitutions:"empty",timeline:"available"},
        officialReportText:null,officialReportUrl:null,loadState:"complete",sectionErrors:[],
      }}),
    }) as Response;
    const view=(id:string)=><SfvSpieldetailsSurface matchId={id} enabled autoLoad matchBrief={BRIEF} />;
    const {rerender}=render(view("synthetic-a"));
    await waitFor(()=>expect(calls.length).toBe(1));
    await act(async()=>calls[0].resolve(result("Previous match event")));
    expect(screen.getByText("Previous match event")).toBeVisible();
    rerender(view("synthetic-b"));
    expect(screen.queryByText("Previous match event")).not.toBeInTheDocument();
    await waitFor(()=>expect(calls.length).toBe(2));
    rerender(view("synthetic-c"));
    expect(calls[1].signal?.aborted).toBe(true);
    await waitFor(()=>expect(calls.length).toBe(3));
    await act(async()=>calls[1].resolve(result("Late previous match event")));
    expect(screen.queryByText("Late previous match event")).not.toBeInTheDocument();
    await act(async()=>calls[2].resolve(result("Current match event")));
    expect(screen.getByText("Current match event")).toBeVisible();
    vi.unstubAllGlobals();
  });

  it("loads on expand and renders starters", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        status: 200,
        json: async () => ({
          payload: {
            starters: [
              {
                jerseyNumber: 9,
                displayName: "Max Muster",
                roleLabel: "Stürmer",
                side: "HOME",
              },
            ],
            bench: [],
            goals: [{ minuteLabel: "12'", scorer: "Max Muster", jerseyNumber: 9, side: "HOME", detailLabel: null }],
            cards: [],
            substitutions: [],
            timeline: [
              {
                sortKey: 12000,
                minuteLabel: "12'",
                side: "HOME",
                kind: "goal",
                primaryText: "Max Muster",
                secondaryText: "Tor",
                scoreAfterLabel: "1:0",
              },
            ],
            rosterHome: [
              {
                bucket: "starters",
                title: "Startelf",
                rows: [{ jerseyNumber: 9, displayName: "Max Muster", roleLabel: "Stürmer", side: "HOME" }],
              },
            ],
            rosterAway: [],
            sectionStatus: {
              starters: "available",
              bench: "empty",
              goals: "available",
              cards: "empty",
              substitutions: "empty",
              timeline: "available",
            },
            officialReportText: null,
            officialReportUrl: null,
            loadState: "complete",
            sectionErrors: [],
          },
        }),
      }),
    );

    render(<SfvSpieldetailsDisclosure matchId="m-1" enabled matchBrief={BRIEF} testId="sfv-test" />);

    fireEvent.click(screen.getByTestId("sfv-test-toggle"));

    await waitFor(() => {
      expect(screen.getByText("Verlauf")).toBeInTheDocument();
      expect(screen.getByText("Aufstellung")).toBeInTheDocument();
      expect(screen.getByTestId("sfv-test-verlauf")).toHaveTextContent("Max Muster");
      expect(screen.getByTestId("sfv-test-header-score")).toHaveTextContent("2:1");
    });

    expect(fetch).toHaveBeenCalledWith(
      "/api/matchcenter/m-1/sfv-spieldetails",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("does not render when disabled", () => {
    const { container } = render(
      <SfvSpieldetailsDisclosure matchId="m-1" enabled={false} matchBrief={BRIEF} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("switches Verlauf and Aufstellung tabs via keyboard", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        status: 200,
        json: async () => ({
          payload: {
            starters: [{ jerseyNumber: 1, displayName: "Lineup Keep", roleLabel: null, side: "HOME" }],
            bench: [],
            goals: [],
            cards: [],
            substitutions: [],
            timeline: [],
            rosterHome: [
              {
                bucket: "starters",
                title: "Startelf",
                rows: [{ jerseyNumber: 1, displayName: "Lineup Keep", roleLabel: null, side: "HOME" }],
              },
            ],
            rosterAway: [],
            sectionStatus: {
              starters: "available",
              bench: "empty",
              goals: "unavailable",
              cards: "unavailable",
              substitutions: "unavailable",
              timeline: "unavailable",
            },
            officialReportText: null,
            officialReportUrl: null,
            loadState: "partial",
            sectionErrors: [{ section: "timeline", code: "SFV_UNAVAILABLE", message: "down" }],
          },
        }),
      }),
    );

    const user = userEvent.setup();
    render(<SfvSpieldetailsDisclosure matchId="m-partial" enabled matchBrief={BRIEF} testId="sfv-tabs" />);
    await user.click(screen.getByTestId("sfv-tabs-toggle"));

    await waitFor(() => {
      expect(screen.getByTestId("sfv-tabs-verlauf")).toBeInTheDocument();
    });

    const mainTabs = screen.getByRole("tablist", { name: "Spieldetails Abschnitte" });
    await user.click(within(mainTabs).getByRole("tab", { name: "Aufstellung" }));
    const aufstellung = screen.getByTestId("sfv-tabs-aufstellung");
    expect(aufstellung).toBeVisible();
    expect(aufstellung).toHaveTextContent("Lineup Keep");

    await user.click(within(mainTabs).getByRole("tab", { name: "Verlauf" }));
    const verlaufTab = within(mainTabs).getByRole("tab", { name: "Verlauf" });
    fireEvent.keyDown(verlaufTab, { key: "ArrowRight" });
    expect(within(mainTabs).getByRole("tab", { name: "Aufstellung" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("retries after a failed load", async () => {
  const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        status: 503,
        json: async () => ({ error: "SFV nicht erreichbar" }),
      })
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({
          payload: {
            starters: [],
            bench: [],
            goals: [],
            cards: [],
            substitutions: [],
            timeline: [],
            rosterHome: [],
            rosterAway: [],
            sectionStatus: {
              starters: "empty",
              bench: "empty",
              goals: "empty",
              cards: "empty",
              substitutions: "empty",
              timeline: "empty",
            },
            officialReportText: null,
            officialReportUrl: null,
            loadState: "empty",
            sectionErrors: [],
          },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(<SfvSpieldetailsDisclosure matchId="m-err" enabled matchBrief={BRIEF} testId="sfv-retry" />);
    fireEvent.click(screen.getByTestId("sfv-retry-toggle"));

    await waitFor(() => {
      expect(screen.getByTestId("sfv-retry-error")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));

    await waitFor(() => {
      expect(screen.getByTestId("sfv-retry-verlauf")).toBeInTheDocument();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("expands on keyboard activation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        status: 200,
        json: async () => ({
          payload: {
            starters: [],
            bench: [],
            goals: [],
            cards: [],
            substitutions: [],
            timeline: [],
            rosterHome: [],
            rosterAway: [],
            sectionStatus: {
              starters: "empty",
              bench: "empty",
              goals: "empty",
              cards: "empty",
              substitutions: "empty",
              timeline: "empty",
            },
            officialReportText: null,
            officialReportUrl: null,
            loadState: "empty",
            sectionErrors: [],
          },
        }),
      }),
    );

    const user = userEvent.setup();
    render(<SfvSpieldetailsDisclosure matchId="m-1" enabled matchBrief={BRIEF} testId="sfv-kb" />);
    const toggle = screen.getByTestId("sfv-kb-toggle");
    await user.tab();
    expect(toggle).toHaveFocus();
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(screen.getByTestId("sfv-kb-panel")).toBeInTheDocument();
    });
  });
});