/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import SfvSpieldetailsDisclosure from "../SfvSpieldetailsDisclosure";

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
            timeline: [],
            sectionStatus: {
              starters: "available",
              bench: "empty",
              goals: "available",
              cards: "empty",
              substitutions: "empty",
              timeline: "empty",
            },
            officialReportText: null,
            officialReportUrl: null,
            loadState: "complete",
            sectionErrors: [],
          },
        }),
      }),
    );

    render(<SfvSpieldetailsDisclosure matchId="m-1" enabled testId="sfv-test" />);

    fireEvent.click(screen.getByTestId("sfv-test-toggle"));

    await waitFor(() => {
      expect(screen.getByText("Startelf")).toBeInTheDocument();
      expect(screen.getByText("Max Muster")).toBeInTheDocument();
      expect(screen.getByText("Tore")).toBeInTheDocument();
    });

    expect(fetch).toHaveBeenCalledWith("/api/matchcenter/m-1/sfv-spieldetails");
  });

  it("does not render when disabled", () => {
    const { container } = render(<SfvSpieldetailsDisclosure matchId="m-1" enabled={false} />);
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
    render(<SfvSpieldetailsDisclosure matchId="m-1" enabled testId="sfv-kb" />);
    const toggle = screen.getByTestId("sfv-kb-toggle");
    await user.tab();
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(screen.getByTestId("sfv-kb-panel")).toBeInTheDocument();
    });
  });
});