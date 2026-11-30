import type { SfvSpieldetailsPayload } from "@/lib/matchcenter/sfv-spieldetails-presentation";
import { buildSfvSpieldetailsPayload } from "@/lib/matchcenter/sfv-spieldetails-presentation";
import type { SfvMatchDayEvent } from "@/lib/integrations/sfv/match-spieldetails-types";

/**
 * Approved mock shapes for UI / browser tests — field names follow OpenAPI v26.6.15.2.
 * Goal/card classification uses eventTypeName heuristics only (not live-SFV verified).
 */
/** Authoritative final score the full browser fixture uses (`scoreHome` / `scoreAway` = 2:1). */
export const SFV_SPIELDETAILS_FULL_MOCK_FINAL_SCORE = { home: 2, away: 1 } as const;

export const SFV_SPIELDETAILS_MOCK_EVENTS_FULL: SfvMatchDayEvent[] = [
  {
    eventId: 1,
    exactEventTime: "",
    isHomeTeam: true,
    teamId: 1,
    teamName: "Home",
    eventTypeId: 1,
    eventTypeName: "Tor",
    eventSubTypeId: 0,
    eventSubTypeName: null,
    minute: 12,
    seconds: 0,
    additionalMinute: 0,
    isPlayer: true,
    personId: 1,
    personName: "Heim Torschütze",
    jerseyNumber: 9,
    substitutePlayerId: 0,
    substitutePlayerName: null,
    substitutePlayerJerseyNumber: 0,
  },
  {
    eventId: 2,
    exactEventTime: "",
    isHomeTeam: false,
    teamId: 2,
    teamName: "Away",
    eventTypeId: 2,
    eventTypeName: "Tor",
    eventSubTypeId: 0,
    eventSubTypeName: null,
    minute: 34,
    seconds: 0,
    additionalMinute: 0,
    isPlayer: true,
    personId: 2,
    personName: "Gast Torschütze",
    jerseyNumber: 11,
    substitutePlayerId: 0,
    substitutePlayerName: null,
    substitutePlayerJerseyNumber: 0,
  },
  {
    eventId: 3,
    exactEventTime: "",
    isHomeTeam: true,
    teamId: 1,
    teamName: "Home",
    eventTypeId: 3,
    eventTypeName: "Gelbe Karte",
    eventSubTypeId: 0,
    eventSubTypeName: null,
    minute: 55,
    seconds: 0,
    additionalMinute: 0,
    isPlayer: true,
    personId: 3,
    personName: "Gelbsünder",
    jerseyNumber: 5,
    substitutePlayerId: 0,
    substitutePlayerName: null,
    substitutePlayerJerseyNumber: 0,
  },
  {
    eventId: 5,
    exactEventTime: "",
    isHomeTeam: true,
    teamId: 1,
    teamName: "Home",
    eventTypeId: 5,
    eventTypeName: "Tor",
    eventSubTypeId: 0,
    eventSubTypeName: null,
    minute: 88,
    seconds: 0,
    additionalMinute: 0,
    isPlayer: true,
    personId: 5,
    personName: "Heim Torschütze Zwei",
    jerseyNumber: 7,
    substitutePlayerId: 0,
    substitutePlayerName: null,
    substitutePlayerJerseyNumber: 0,
  },
  {
    eventId: 4,
    exactEventTime: "",
    isHomeTeam: true,
    teamId: 1,
    teamName: "Home",
    eventTypeId: 4,
    eventTypeName: "Wechsel",
    eventSubTypeId: 0,
    eventSubTypeName: null,
    minute: 70,
    seconds: 0,
    additionalMinute: 0,
    isPlayer: true,
    personId: 4,
    personName: "Fixture Aus",
    jerseyNumber: 11,
    substitutePlayerId: 22,
    substitutePlayerName: "Fixture Ein",
    substitutePlayerJerseyNumber: 22,
  },
];

export function buildSfvSpieldetailsFullMockPayload(): SfvSpieldetailsPayload {
  return buildSfvSpieldetailsPayload({
    players: [
      {
        isHomeTeam: true,
        teamId: 1,
        teamName: "Home",
        clubNumber: 1,
        clubName: "Club",
        personId: 1,
        playerId: 1,
        passportNumber: 1,
        jerseyNumber: 9,
        name: "Spieler Mit Sehr Langem Nachnamen Für Mobile",
        secondName: null,
        firstname: "Heim",
        birthDate: null,
        positionId: 1,
        positionName: "Sturm",
        assignmentRoleId: 1,
        assignmentRoleName: "Angreifer",
        playFromMinute: 0,
        playUntilMinute: 90,
        totalPlayTime: 90,
      },
      {
        isHomeTeam: false,
        teamId: 2,
        teamName: "Away",
        clubNumber: 2,
        clubName: "Guest",
        personId: 2,
        playerId: 2,
        passportNumber: 2,
        jerseyNumber: 7,
        name: "Gastspieler",
        secondName: null,
        firstname: null,
        birthDate: null,
        positionId: 1,
        positionName: "Mittelfeld",
        assignmentRoleId: 1,
        assignmentRoleName: null,
        playFromMinute: 0,
        playUntilMinute: 90,
        totalPlayTime: 90,
      },
    ],
    bench: [
      {
        isHomeTeam: true,
        teamId: 1,
        teamName: "Home",
        clubNumber: 1,
        eventTypeId: 1,
        eventTypeName: "Bank",
        eventSubTypeId: 0,
        eventSubTypeName: null,
        roleId: 1,
        roleCategoryId: 1,
        roleCategoryName: "Ersatzspieler",
        personId: 3,
        personName: "Fixture Bank",
        birthDate: null,
      },
    ],
    events: SFV_SPIELDETAILS_MOCK_EVENTS_FULL,
    playersError: null,
    benchError: null,
    eventsError: null,
  });
}

export function buildSfvSpieldetailsPartialMockPayload(): SfvSpieldetailsPayload {
  return buildSfvSpieldetailsPayload({
    players: [
      {
        isHomeTeam: true,
        jerseyNumber: 1,
        firstname: "Nur",
        name: "Startelf",
      } as never,
    ],
    bench: null,
    events: null,
    playersError: null,
    benchError: { code: "SFV_UNAVAILABLE", message: "Bench nicht verfügbar" },
    eventsError: { code: "SFV_UNAVAILABLE", message: "Spieltelegramm nicht verfügbar" },
  });
}

/** Successful SFV slices with zero rows — drives empty (not unavailable) section UI. */
export function buildSfvSpieldetailsEmptyMockPayload(): SfvSpieldetailsPayload {
  return buildSfvSpieldetailsPayload({
    players: [],
    bench: [],
    events: [],
    playersError: null,
    benchError: null,
    eventsError: null,
  });
}

/** All upstream feeds rejected — drives retryable unavailable UI (not `empty`). */
export function buildSfvSpieldetailsUnavailableMockPayload(
  code = "SFV_UNAUTHORIZED",
): SfvSpieldetailsPayload {
  const message = "SFV rejected the request.";
  return buildSfvSpieldetailsPayload({
    players: null,
    bench: null,
    events: null,
    playersError: { code, message },
    benchError: { code, message },
    eventsError: { code, message },
  });
}