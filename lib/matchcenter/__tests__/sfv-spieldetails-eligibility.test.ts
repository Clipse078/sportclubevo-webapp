import { describe, expect, it } from "vitest";
import {
  isSfvSpieldetailsUiCandidate,
  isTeamCockpitSfvSpieldetailsCandidate,
} from "../sfv-spieldetails-eligibility";
import type { MatchcenterMatchSummary } from "@/lib/matchcenter/types";

const BASE_MATCH = {
  teamId: "team-a",
  status: "COMPLETED",
  startAt: new Date("2020-01-01"),
  synchronization: { providerMatchStateName: null },
  source: { provider: "SFV", externalMatchId: 123 },
} as Pick<MatchcenterMatchSummary, "teamId" | "status" | "source" | "synchronization" | "startAt">;

describe("sfv-spieldetails-eligibility", () => {
  it("hides UI when designation is unset", () => {
    expect(isSfvSpieldetailsUiCandidate(BASE_MATCH, null)).toBe(false);
  });

  it("shows UI for the designated completed SFV match", () => {
    expect(isSfvSpieldetailsUiCandidate(BASE_MATCH, "team-a")).toBe(true);
  });

  it("hides UI for another SFV-mapped squad", () => {
    expect(isSfvSpieldetailsUiCandidate(BASE_MATCH, "team-b")).toBe(false);
  });

  it("requires cockpit team to match designation", () => {
    expect(
      isTeamCockpitSfvSpieldetailsCandidate({
        status: "COMPLETED",
        lifecycle: "COMPLETED",
        provider: "SFV",
        externalMatchId: 1,
        designatedTeamId: "team-a",
        cockpitTeamId: "team-b",
      }),
    ).toBe(false);
    expect(
      isTeamCockpitSfvSpieldetailsCandidate({
        status: "COMPLETED",
        lifecycle: "COMPLETED",
        provider: "SFV",
        externalMatchId: 1,
        designatedTeamId: "team-a",
        cockpitTeamId: "team-a",
      }),
    ).toBe(true);
  });
});