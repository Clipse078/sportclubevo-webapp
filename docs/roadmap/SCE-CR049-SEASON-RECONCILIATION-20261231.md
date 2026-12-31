# CR049 · exact source-season material reconciliation — 31 December 2026

Route: /vereinsleitung/material?sicht=teams and the team's Material cockpit link. Target reference: [team inventory, issue, return and reconciliation](../design/targets/CR048/team-inventory-v1.webp). This is the current outstanding allocation workflow, not a historical inventory reconstruction.

## Functional changes
- Selecting an exact verified season now offers return/reconciliation and handover/rollover for that season; no new issue from a source-scoped booking.
- Source scope survives navigation, the booking screen, validation failure and success. Cleared verified source seasons show an empty balance, not an invalid-season error.
- Server verifies exact source team-season and current authority, filters matching allocation lots before the bounded catalogue limit, and returns only selected-season quantities. It rechecks membership/authority and source identity after reading and within the serializable write transaction. Each submitted allocation must be an exact source-season lot of that holder in the latest article revision. Legacy, foreign, mismatched or missing allocation IDs cannot be consumed by the scoped action.
- Full and partial handover preserve existing stock totals and repair balances; destination still requires an active same-team season, authorized custodian and explicit reason. Keep unassigned legacy reconciliation available via the all-season view. No implicit rollover, no new service, schema, or role grants.
- Existing tenant-wide material/team authority and independently required people authority remain; no trainer, guardian, native or finance privileges added.

## Verification
Baseline STAGE 76dc9a7be9038812aa563d939831500150426889. New exact candidate tests include 101 unrelated rows ahead of the matched season, source-only read, cross-season/legacy write rejection without mutation, partial rollover preserving stock, verified empty balance, scoped link generation, six signed-in widths, keyboard/access smoke and actual source selection isolation. CI pending; no performance score, independent 9.5 or protected STAGE runtime acceptance claimed. Target comparison and measured timings remain outstanding. Existing full lint debt is not suppressed; exact STAGE lint ratchet applies. Native impact: web-only manager controls, no new API or payload. Existing material/CRM, finance, roles, accounting, migration and production remain unchanged.
