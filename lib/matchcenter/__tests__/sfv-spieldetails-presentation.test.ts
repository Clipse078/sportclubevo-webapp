import { describe, expect, it } from "vitest";
import {
  buildSfvSpieldetailsPayload,
  isSfvSpieldetailsUiCandidate,
  isSubstitutionMatchEvent,
  mapSfvSpieldetailsSubstitutions,
} from "../sfv-spieldetails-presentation";
import type { MatchcenterMatchSummary } from "../types";

describe("sfv-spieldetails-presentation", () => {
  it("detects substitution events via substitutePlayerId", () => {
    expect(
      isSubstitutionMatchEvent({
        substitutePlayerId: 12,
        substitutePlayerName: "Einwechsel",
        personName: "Auswechsel",
        minute: 70,
        additionalMinute: 0,
        jerseyNumber: 9,
        substitutePlayerJerseyNumber: 22,
        isHomeTeam: true,
      } as never),
    ).toBe(true);
  });

  it("maps substitution rows with additional minutes", () => {
    const rows = mapSfvSpieldetailsSubstitutions([
      {
        substitutePlayerId: 1,
        substitutePlayerName: "B",
        personName: "A",
        minute: 90,
        additionalMinute: 2,
        jerseyNumber: 10,
        substitutePlayerJerseyNumber: 7,
        isHomeTeam: true,
      } as never,
    ]);
    expect(rows[0]?.minuteLabel).toBe("90'+2");
    expect(rows[0]?.playerOff).toBe("A");
    expect(rows[0]?.playerOn).toBe("B");
  });

  it("buildSfvSpieldetailsPayload marks partial when a section fails", () => {
    const payload = buildSfvSpieldetailsPayload({
      players: [{ jerseyNumber: 1, firstname: "Max", isHomeTeam: true } as never],
      bench: null,
      events: [],
      playersError: null,
      benchError: { code: "SFV_UNAVAILABLE", message: "down" },
      eventsError: null,
    });
    expect(payload.loadState).toBe("partial");
    expect(payload.sectionErrors).toHaveLength(1);
  });

  it("isSfvSpieldetailsUiCandidate requires completed SFV mapping", () => {
    const base = {
      teamId: "team-1",
      status: "COMPLETED",
      startAt: new Date("2020-01-01"),
      synchronization: { providerMatchStateName: null },
      source: { provider: "SFV", externalMatchId: 123 },
    } as Pick<MatchcenterMatchSummary, "teamId" | "status" | "source" | "synchronization" | "startAt">;
    expect(isSfvSpieldetailsUiCandidate(base)).toBe(true);
    expect(
      isSfvSpieldetailsUiCandidate({
        ...base,
        status: "SCHEDULED",
      }),
    ).toBe(false);
    expect(
      isSfvSpieldetailsUiCandidate({
        ...base,
        source: { provider: "SFV", externalMatchId: null },
      }),
    ).toBe(false);
  });
});