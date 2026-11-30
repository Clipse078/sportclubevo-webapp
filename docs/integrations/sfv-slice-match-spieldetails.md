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

## Designated team (`TenantSfvConfig.spieldetailsTeamId`)

Configured under **Admin → Integrationen → SFV / ClubCorner** (`TENANTS_MANAGE`). Stores canonical **`Team.id`**. Null = Spieldetails off.

| Check | Enforced? |
|-------|-----------|
| `spieldetailsTeamId` set | Yes — null hides UI and denies API (`SPIELDETAILS_TEAM_NOT_CONFIGURED`) |
| `event.teamId === spieldetailsTeamId` | Yes (`NOT_DESIGNATED_SPIELDETAILS_TEAM`) |
| Team Resultate: route `teamId === spieldetailsTeamId` | Yes (UI) |
| Lifecycle `COMPLETED` | Yes |
| SFV `MatchExternalMapping` + active team mapping | Yes |
| SFV enabled | Yes |

## Substitution direction (OpenAPI mapping)

`events` rows map `personName` → **off** (`playerOff`), `substitutePlayerName` → **on** (`playerOn`). Bench rows use `personName` only (players on the bench; not coaching staff unless `roleCategoryName` indicates otherwise).