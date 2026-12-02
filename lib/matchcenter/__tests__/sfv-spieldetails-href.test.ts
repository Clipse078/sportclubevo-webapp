import { describe, expect, it } from "vitest";
import {
  buildSfvSpieldetailsPageHref,
  resolveSpieldetailsBackHref,
} from "../sfv-spieldetails-href";

describe("sfv-spieldetails-href", () => {
  it("builds matchcenter return URL", () => {
    expect(
      buildSfvSpieldetailsPageHref("ev-1", { kind: "matchcenter-resultate", month: "2026-11" }),
    ).toBe("/dashboard/matchcenter/ev-1/spieldetails?from=matchcenter-resultate&month=2026-11");
  });

  it("builds team resultate return URL", () => {
    expect(buildSfvSpieldetailsPageHref("ev-1", { kind: "team-resultate", teamId: "team-a" })).toBe(
      "/dashboard/matchcenter/ev-1/spieldetails?from=team-resultate&teamId=team-a",
    );
  });

  it("resolves back links from search params", () => {
    expect(
      resolveSpieldetailsBackHref({
        from: "team-resultate",
        teamId: "team-a",
      }),
    ).toBe("/dashboard/teams/team-a/resultate");

    expect(
      resolveSpieldetailsBackHref({
        from: "matchcenter-resultate",
        month: "2026-11",
      }),
    ).toBe("/dashboard/matchcenter?tab=RESULTATE&month=2026-11");
  });
});