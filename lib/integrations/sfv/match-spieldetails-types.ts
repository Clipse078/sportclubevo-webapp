/**
 * SFV match-day read model types for inline Spieldetails (OpenAPI v26.6.15.2).
 *
 * Verified endpoints:
 *   GET /api/match/{matchId}/players  → SfvMatchDayPlayer[]
 *   GET /api/match/{matchId}/bench    → SfvMatchDayBenchPlayer[]
 *   GET /api/match/{matchId}/events     → SfvMatchDayEvent[] (substitutions via substitutePlayerId)
 *
 * Unverified / not exposed in Club API OpenAPI:
 *   - Official Spielbericht text or deep-link URL (no field in MatchDetail schema).
 */

/** GET /api/match/{matchId}/players — Player schema */
export type SfvMatchDayPlayer = {
  isHomeTeam: boolean;
  teamId: number;
  teamName: string | null;
  clubNumber: number;
  clubName: string | null;
  personId: number | null;
  playerId: number;
  passportNumber: number;
  jerseyNumber: number;
  name: string | null;
  secondName: string | null;
  firstname: string | null;
  birthDate: string | null;
  positionId: number;
  positionName: string | null;
  assignmentRoleId: number;
  assignmentRoleName: string | null;
  /** Minute index from SFV Player schema — treated as substitution-on only when verified with role context in SCE roster UI. */
  playFromMinute: number;
  playUntilMinute: number;
  totalPlayTime: number;
};

/** GET /api/match/{matchId}/bench — PlayerBench schema */
export type SfvMatchDayBenchPlayer = {
  isHomeTeam: boolean;
  teamId: number;
  teamName: string | null;
  clubNumber: number;
  eventTypeId: number;
  eventTypeName: string | null;
  eventSubTypeId: number;
  eventSubTypeName: string | null;
  roleId: number;
  roleCategoryId: number;
  roleCategoryName: string | null;
  personId: number;
  personName: string | null;
  birthDate: string | null;
};

/** GET /api/match/{matchId}/events — MatchEvent schema */
export type SfvMatchDayEvent = {
  eventId: number;
  exactEventTime: string;
  isHomeTeam: boolean;
  teamId: number;
  teamName: string | null;
  eventTypeId: number;
  eventTypeName: string | null;
  eventSubTypeId: number;
  eventSubTypeName: string | null;
  minute: number;
  seconds: number;
  additionalMinute: number;
  isPlayer: boolean;
  personId: number;
  personName: string | null;
  jerseyNumber: number;
  substitutePlayerId: number;
  substitutePlayerName: string | null;
  substitutePlayerJerseyNumber: number;
};