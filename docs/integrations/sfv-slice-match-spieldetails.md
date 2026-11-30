# SFV Spieldetails (inline played-match disclosure)

Baseline: STAGE `b6ed01916eedbb88d64d24e95be2d38926391421` (reference).

## Verified Club API contract (OpenAPI v26.6.15.2)

| Endpoint | Purpose | Key fields |
|----------|---------|------------|
| `GET /api/match/{matchId}/players` | Startelf / Spieler | `jerseyNumber`, `firstname`, `name`, `assignmentRoleName`, `positionName`, `isHomeTeam` |
| `GET /api/match/{matchId}/bench` | Bank | `personName`, `roleCategoryName`, `isHomeTeam` |
| `GET /api/match/{matchId}/events` | Spieltelegramm | `minute`, `additionalMinute`, `personName`, `substitutePlayerName`, `substitutePlayerJerseyNumber`, `jerseyNumber` |

Substitutions are derived from events where `substitutePlayerId` / `substitutePlayerName` are set.

## Unverified (not implemented)

- Official **Spielbericht** text or deep link — no field in the published `MatchDetail` / match sub-resource schemas.
- Live verification against SFV staging failed with `SFV_UNAUTHORIZED` in the Cloud Agent environment (2025-11-30); mapping follows OpenAPI only.

## SCE surfaces

- Matchcenter **Resultate** (`SpieleManagementResultRow`)
- Team **Resultate** (`TeamResultRow`)

API: `GET /api/matchcenter/[matchId]/sfv-spieldetails` — tenant-scoped, requires `EVENTS_VIEW` or `EVENTS_MANAGE`, read-only.