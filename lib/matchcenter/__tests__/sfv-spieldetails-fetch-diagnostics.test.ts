import { describe, expect, it } from "vitest";
import {
  isRetryableSpieldetailsFailureCode,
  userFacingSfvFailureSummary,
} from "../sfv-spieldetails-fetch-diagnostics";
import type { SfvSpieldetailsPayload } from "../sfv-spieldetails-presentation";

const EMPTY_PAYLOAD: SfvSpieldetailsPayload = {
  starters: [],
  bench: [],
  goals: [],
  cards: [],
  substitutions: [],
  timeline: [],
  rosterHome: [],
  rosterAway: [],
  sectionStatus: {
    starters: "unavailable",
    bench: "unavailable",
    goals: "unavailable",
    cards: "unavailable",
    substitutions: "unavailable",
    timeline: "unavailable",
  },
  officialReportText: null,
  officialReportUrl: null,
  loadState: "unavailable",
  sectionErrors: [{ section: "players", code: "CONFIGURATION_MISSING", message: "SFV_TOKEN_URL is not configured." }],
};

describe("sfv-spieldetails-fetch-diagnostics", () => {
  it("surfaces plain German setup copy for CONFIGURATION_MISSING", () => {
    const text = userFacingSfvFailureSummary(EMPTY_PAYLOAD, {
      accessMs: 1,
      sfvParallelMs: 0,
      sections: [],
      primaryFailureCode: "CONFIGURATION_MISSING",
      operatorHint: "SFV_TOKEN_URL",
    });
    expect(text).toContain("noch nicht eingerichtet");
    expect(text).not.toContain("SFV_TOKEN_URL");
  });

  it("marks configuration failures as non-retryable", () => {
    expect(isRetryableSpieldetailsFailureCode("CONFIGURATION_MISSING")).toBe(false);
    expect(isRetryableSpieldetailsFailureCode("SFV_TIMEOUT")).toBe(true);
  });
});