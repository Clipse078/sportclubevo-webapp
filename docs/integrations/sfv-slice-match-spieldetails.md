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

## First-team scope (audit 2025-11-30)

Product copy refers to **first team**, but the codebase has **no** tenant-level `firstTeamId` (not on `TenantSfvConfig`, not on `Team`). Eligibility today is:

| Check | Enforced? |
|-------|-----------|
| Lifecycle `COMPLETED` | Yes (server + UI) |
| `MatchExternalMapping` provider SFV + `externalMatchId` | Yes |
| Active `TeamExternalMapping` for the match's `event.teamId` | Yes |
| Mandant SFV enabled | Yes |
| Match team is the tenant's designated 1. Mannschaft | **No** — any SFV-linked squad with mapping passes |

`NOT_FIRST_TEAM_MAPPED` means **missing SFV team link for the match's assigned team**, not "not first team". If a tenant maps Junioren or Frauen to SFV, completed fixtures for those squads **will** show Spieldetails under current gates. Restricting to 1. Mannschaft needs an explicit designation field or rule in a follow-up.

## Substitution direction (OpenAPI mapping)

`events` rows map `personName` → **off** (`playerOff`), `substitutePlayerName` → **on** (`playerOn`). Bench rows use `personName` only (players on the bench; not coaching staff unless `roleCategoryName` indicates otherwise).