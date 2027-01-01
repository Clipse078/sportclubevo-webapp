# CR058/059/061/064 — seasonal funding and commitment integrity

**HOLD — integrated successor of first-six candidate 29794cc3 (includes STAGE a7b68d7).** Target: [CR058 finance budget](../design/targets/CR058/finance-budget-v1.webp) and existing Finance reference. 

## Actual scope

- CR058: from ephemeral preview to explicitly reviewed season funding allocations. Additive plan and line/season slice entities bind to the exact approved annual budget baseline; stable slice IDs on revision, bounded complete-set validation, per-account and per-team annual caps, exact overlap dates and live primary placement. Existing annual baseline is not edited. Draft edits and stale or changed context require a new review. The canonical confirmation is an initially-off labelled switch and a separate save action; no user-facing checkbox.
- CR059/061/064: selectively port previously authored commitment lifecycle, approval policy and supplier bill-evidence transaction changes from the consolidated draft, verifying each source predecessor against adc2bd1a. Keep existing permissions and lifecycle rules; serializable commit/audit, stale state rejection and no duplicate submission. No supplier order or payment dispatch.
- Role/access review: no new permissions or default role grants. Existing finance budget read permissions; manage **and** approve needed for explicit review plus current exact active membership, live role/override snapshot in the transaction. Explicit denials respected; no impersonated writes. Existing commitment and evidence roles retained. No schema reads outside the authorized tenant. A stale reviewed funding plan returns no obsolete slice names/IDs as current.
- No spend authorization, supplier receipt matching, actual booking, trainer-scoped balance, approved annual version update, new paid service, external data mutation or release. Historical review is preserved until separately revised; no automatic backfill.

## Mandatory validation before release

- Full strict integrated build/typecheck, lint, migration/route/performance/design governance.
- Real migrated isolated synthetic cases for reviewed persistence, stable slice identity, cap/period/tenant/permission isolation, stale context/revision and transaction audit. PGlite is not physical PostgreSQL concurrency evidence. Verify concurrency, transaction rollback and migration on disposable separate physical PostgreSQL clients before acceptance.
- Actual Chromium responsive preview and review-toggle state, reload, no spend entitlement; no skips. Signed-in desktop/mobile plus target comparison and independent measured 9.5/10 remain required. 
- Missing supplier receipt reconciliation, material-specific reviewer thresholds, trainer usable totals, and remaining actual procurement integration stay HOLD. Stock reservation work is included but not yet verified. Do not count these CRs as accepted or deploy without satisfying all gates.

## Integrated successor — explicit attribution and reservation

- Reconciles the stock reservation candidate and season-funding changes against the exact first-six source. Existing gate coverage retained; no production changes. Reservations are not physical issues or supplier receipt matching.
- A finance reviewer may explicitly associate existing commitment amounts with reviewed team/season budget slices. Posted actuals are linked separately to their canonical financial evidence; no new actual entry, invoice, purchase, receipt or payment is created. Exact minor-unit split, tenant/year/account matching, baseline and revision checks, source evidence binding, cap enforcement and immutable allocation history. Reserved and posted amounts remain separate to avoid double counting. Missing or inconsistent evidence, changed source amount or stale baseline fails closed.
- Desktop table and mobile cards use a labelled confirmation switch and explicit save; no user-facing checkboxes. Existing role/override checks and financial permission gates remain. No native API changes.
- Additive migration and migrated-fixture tests cover attribution/reserved/posted rollover, partial and excessive amounts, stale revision or baseline, cross-tenant denial and audit. Exact build/typecheck, migration safety, physical DB concurrency, actual signed-in desktop/mobile and independent measured 9.5/10 not yet demonstrated. Target comparison against CR058/CR064 remains required. This is not final acceptance or STAGE delivery.

### Physical fixture (authored, not run)
The existing material-custody authenticated CI job now additionally runs the eight-case funding suite on the already provisioned isolated local PostgreSQL catalog, checks the applied attribution migration, obtains two distinct PostgreSQL backend PIDs, races two individually valid but jointly excessive commitments at the same reviewed revision and verifies exactly one assignment/audit plus 409 for the losing and renewed attempt. PGlite retains its seven sequential cases. No skipped cases are accepted, no new service or runner, no hosted DB use. Real signed-in attribution, full integrated gates and independent 9.5 still HOLD until executed.
