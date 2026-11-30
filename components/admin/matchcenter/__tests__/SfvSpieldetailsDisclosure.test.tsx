/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SfvSpieldetailsDisclosure from "../SfvSpieldetailsDisclosure";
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

  it("loads on expand and renders starters", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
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

    expect(fetch).toHaveBeenCalledWith("/api/matchcenter/m-1/sfv-spieldetails");
  });

  it("does not render when disabled", () => {
    const { container } = render(
      <SfvSpieldetailsDisclosure matchId="m-1" enabled={false} matchBrief={BRIEF} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("expands on keyboard activation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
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
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(screen.getByTestId("sfv-kb-panel")).toBeInTheDocument();
    });
  });
});