import { describe, expect, it } from "vitest";
import {
  resolveMatchcenterResultateDetailsNavigation,
  resolveTeamResultateDetailsNavigation,
} from "../resultate-details-navigation";
import type { MatchcenterMatchSummary } from "../types";

const BASE_MATCH: MatchcenterMatchSummary = {
  id: "match-1",
  teamId: "team-designated",
  status: "COMPLETED",
  startAt: new Date("2026-11-21T15:00:00.000Z"),
  homeAway: "HOME",
  source: { provider: "SFV", externalMatchId: 4405435, eventSource: "SFV" },
  synchronization: { providerMatchStateName: "Played" },
} as MatchcenterMatchSummary;

describe("resultate-details-navigation", () => {
  it("routes designated SFV completed match to spieldetails page", () => {
    const nav = resolveMatchcenterResultateDetailsNavigation(
      BASE_MATCH,
      "team-designated",
      { kind: "matchcenter-resultate", month: "2026-11" },
    );
    expect(nav?.mode).toBe("sfv-spieldetails");
    expect(nav?.label).toBe("Spieldetails öffnen");
    expect(nav?.href).toContain("/spieldetails?");
  });

  it("routes junior completed match to local record", () => {
    const nav = resolveMatchcenterResultateDetailsNavigation(
      { ...BASE_MATCH, id: "junior-1", teamId: "team-junior" },
      "team-designated",
      { kind: "matchcenter-resultate", month: "2026-11" },
    );
    expect(nav?.mode).toBe("local-record");
    expect(nav?.label).toBe("Resultat anzeigen");
    expect(nav?.href).toContain("/dashboard/matchcenter/junior-1");
    expect(nav?.href).toContain("from=matchcenter-resultate");
  });

  it("routes team cockpit junior to local record", () => {
    const nav = resolveTeamResultateDetailsNavigation(
      {
        eventId: "junior-ev",
        status: "COMPLETED",
        lifecycle: "COMPLETED",
        sfvProvider: "SFV",
        externalMatchId: 99,
      },
      "team-designated",
      "team-junior",
      { kind: "team-resultate", teamId: "team-junior" },
    );
    expect(nav?.mode).toBe("local-record");
    expect(nav?.label).toBe("Resultat anzeigen");
  });
});