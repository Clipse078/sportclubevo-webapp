# SFV Spieldetails (inline played-match disclosure)

Baseline: STAGE `b6ed01916eedbb88d64d24e95be2d38926391421` (reference).

## Verified Club API contract (OpenAPI v26.6.15.2 — live doc v26.10.20.4)

Field audit: `scripts/sce-spieldetails-sfv-api-audit.ts` → artifact `sfv-spieldetails-api-evidence.md`.

| Endpoint | Purpose | Key fields |
|----------|---------|------------|
| `GET /api/match/{matchId}/players` | Startelf / Spieler | `jerseyNumber`, `firstname`, `name`, `assignmentRoleName`, `positionName`, `isHomeTeam` |
| `GET /api/match/{matchId}/bench` | Bank | `personName`, `roleCategoryName`, `isHomeTeam` |
| `GET /api/match/{matchId}/events` | Spieltelegramm | `minute`, `additionalMinute`, `personName`, `substitutePlayerName`, `substitutePlayerJerseyNumber`, `jerseyNumber`, `eventTypeName`, `eventSubTypeName` |

Substitutions are derived from events where `substitutePlayerId` / `substitutePlayerName` are set.

Goals and cards are derived from the same `events` feed using `eventTypeName` / `eventSubTypeName` **heuristics** (documented in `lib/matchcenter/sfv-spieldetails-events.ts`). Classifier strings are aligned with OpenAPI MatchEvent fields but **not** validated against a live SFV response in Cloud Agent runs.

## Upstream errors and logging

Match-day `GET` calls use the same path pattern and headers as ClubCorner OpenAPI (`X-User-Token`, `User-Agent`, `Accept: application/json`). HTTP **403** maps to **`SFV_FORBIDDEN`** (not `SFV_UNAVAILABLE`). Server logs `[sfv-spieldetails]` / `[sfv-spieldetails-timing]` with `accessMs`, `sfvParallelMs`, `handlerOverheadMs`, `routeOverheadMs`, per-section `upstreamHttpStatus` / `upstreamSubresource`, and safe correlation headers (`x-request-id`, `cf-ray`, …) when present — never credentials, tokens, or response bodies.

When `/events` alone returns 403 while `/players` and `/bench` succeed, load state stays **partial**: Aufstellung is shown; goals, cards, substitutions, and timeline stay **unavailable** (not inferred).

## Unverified (not implemented)

- Official **Spielbericht** text or deep link — no field in the published `MatchDetail` / match sub-resource schemas.
- Live verification against SFV staging failed with `SFV_UNAUTHORIZED` in the Cloud Agent environment (2025-11-30); mapping follows OpenAPI only.
- Preview for match **4405435** (2026-11): players/bench succeeded; `/events` returned **403** — see `/opt/cursor/artifacts/sfv-events-403-support-request.md` for support draft.

## SCE surfaces

- **Dedicated Spieldetails page** (`/dashboard/matchcenter/[id]/spieldetails`) — **both teams** in Aufstellung (desktop side-by-side, mobile switcher); Verlauf for both teams when `/events` is available.
- Matchcenter **Resultate** inline disclosure — optional `ownSide` may scope Aufstellung to club side; events remain both teams when loaded.

Sections report `sectionStatus`: **unavailable** (SFV fetch error), **empty** (successful fetch, zero rows), **available**.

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

## Visual / browser verification

- **Acceptance routes:** `/dashboard/matchcenter?tab=RESULTATE` and `/dashboard/teams/[teamId]/resultate` with `SCE_WHITE_EDITION=1` (DS 2.0 white shell).
- **Not acceptance:** `/sce-preview/matchcenter-resultate-row` and `/sce-preview/team-results` wrap rows in `ScePreviewPitchCanvas` (tactical pitch background). Prior PR evidence used these preview fixtures; that produced a blue/isolated-card appearance unrelated to production layout.
- **Script:** `npm run spieldetails:resultate-browser-regression` (disposable Postgres + credentials login; mocks only the Spieldetails API).

## Substitution direction (OpenAPI mapping)

`events` rows map `personName` → **off** (`playerOff`), `substitutePlayerName` → **on** (`playerOn`). Bench rows use `personName` only (players on the bench; not coaching staff unless `roleCategoryName` indicates otherwise).
## STAGE governance follow-up

The dedicated Spieldetails route was already on STAGE through PR #1033. Its registry evidence references that PR's mocked-SFV Playwright run at 74a2037c5, including the dedicated route, events retry, desktop screenshots and 360 px overflow checks. The shared disclosure keyboard tests use actual HTTP status codes. The deterministic local fixture reuses a compatible active account and requires a fresh disposable database for a mismatched account. Manual visual sign-off and live SFV checks remain separate.
