import { describe, expect, it } from "vitest";
import {
  buildSfvSpieldetailsPayload,
  isSubstitutionMatchEvent,
  mapSfvSpieldetailsSubstitutions,
} from "../sfv-spieldetails-presentation";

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
    expect(rows[0]?.minuteLabel).toBe("90+2′");
    expect(rows[0]?.playerOff).toBe("A");
    expect(rows[0]?.playerOn).toBe("B");
  });

  it("buildSfvSpieldetailsPayload marks unavailable when every upstream feed fails", () => {
    const payload = buildSfvSpieldetailsPayload({
      players: null,
      bench: null,
      events: null,
      playersError: { code: "SFV_UNAUTHORIZED", message: "token" },
      benchError: { code: "SFV_UNAUTHORIZED", message: "token" },
      eventsError: { code: "SFV_UNAUTHORIZED", message: "token" },
    });
    expect(payload.loadState).toBe("unavailable");
    expect(payload.sectionStatus.starters).toBe("unavailable");
  });

  it("buildSfvSpieldetailsPayload marks empty when SFV succeeds with zero rows", () => {
    const payload = buildSfvSpieldetailsPayload({
      players: [],
      bench: [],
      events: [],
      playersError: null,
      benchError: null,
      eventsError: null,
    });
    expect(payload.loadState).toBe("empty");
    expect(payload.sectionErrors).toHaveLength(0);
    expect(payload.sectionStatus.goals).toBe("empty");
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
    expect(payload.sectionStatus.bench).toBe("unavailable");
  });
});