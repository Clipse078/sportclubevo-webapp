# Package F · CR050–051 atomic multi-item custody, 29 December 2026

**Local automation checkpoint, not release acceptance.** Original release of 82 remains independently gated. Candidate PR #1210 only. Existing [CR048 visual target](../design/targets/CR048/team-inventory-v1.webp); the new batch action implements the issue/return interactions in the current Material workspace and selected-team view, not the complete season cockpit.

## Implemented

- One explicit team or person holder, bounded article search (100 results and a refine-search notice), 25 movement rows maximum, selected quantities and due date; selection survives search refinements.
- Multi-item issue or return in one serializable transaction, validation before writes, exact latest revision and common batch correlation; a single collision rolls back every article, not merely the conflicted one.
- Split returns of the same article by intact/damaged/missing condition; exact due-date lots before FIFO, required reason for damage/loss, one article revision with auditable movement details, correct remaining custody. Inactive existing holders can return, never receive new issues.
- Explicit confirmation, invalid quantity/lot and reason prevention, pending lock and recoverable error. Existing Material and team/person scope only; account, tenant, holder existence and live authority enforced server-side. No broader assignment grant, private fields or foreign inventory returned.
- Bounded selected-article write query and one multi-row INSERT; no additional schema/table, service, storage, or paid dependency. Actual hosted latency and load not measured.

## Local evidence

Eleven selected Vitest files: **85 passed, zero failed/skipped**. Includes 10 new batch parser/migration-backed SQL tests, existing single-item actions, workflows, access, selected-team isolation/view/reader, stock report query/CSV and mounted download. Synthetic isolated migrated databases only; database authority and session seams are separately covered by existing access tests. Focused strict TypeScript check passes. Candidate-only CI requires the 11 Material files and 85 or more green cases, ten Chromium suites (including the new batch interaction and existing shared field/picker controls), workspace regressions, typecheck, build and native-client gate. The new real-browser suite checks 320/390/1440/1920px, duplicate pending submission, quantity/date constraints, split returns and person lookup. Local executable unavailable: subsequent exact-commit CI and signed-in acceptance are still required.

## Remaining gates

- CR050: local automation pass for issue to one explicit authorized holder. CR049 exact TeamSeason and simultaneous team + named responsible person allocation, CR048 complete scoped cockpit, mixed real-role/device journeys remain open.
- CR051: local automation pass for the canonical quantity return/reconciliation path. Exact seasonal handover/rollover and actual concurrent role revocation, authenticated responsive journey and design parity remain open.
- No new native permission or API. Real native role/device regression, integrated candidate, signed-in STAGE acceptance and evidence-based 9.5/10 quality remain HOLD. Never infer seasonal custody from legacy holdings. No STAGE or PROD deployment or hosted mutation.
