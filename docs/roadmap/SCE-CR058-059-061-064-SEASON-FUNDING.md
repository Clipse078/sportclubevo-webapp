# CR058/059/061/064 — seasonal funding and commitment integrity

**HOLD — isolated candidate from exact STAGE adc2bd1a.** Target: [CR058 finance budget](../design/targets/CR058/finance-budget-v1.webp) and existing Finance reference.

## Actual scope

- CR058: from ephemeral preview to explicitly reviewed season funding allocations. Additive plan and line/season slice entities bind to the exact approved annual budget baseline; stable slice IDs on revision, bounded complete-set validation, per-account and per-team annual caps, exact overlap dates and live primary placement. Existing annual baseline is not edited. Draft edits and stale or changed context require a new review. The canonical confirmation is an initially-off labelled switch and a separate save action; no user-facing checkbox.
- CR059/061/064: selectively port previously authored commitment lifecycle, approval policy and supplier bill-evidence transaction changes from the consolidated draft, verifying each source predecessor against adc2bd1a. Keep existing permissions and lifecycle rules; serializable commit/audit, stale state rejection and no duplicate submission. No supplier order or payment dispatch.
- Role/access review: no new permissions or default role grants. Existing finance budget read permissions; manage **and** approve needed for explicit review plus current exact active membership, live role/override snapshot in the transaction. Explicit denials respected; no impersonated writes. Existing commitment and evidence roles retained. No schema reads outside the authorized tenant. A stale reviewed funding plan returns no obsolete slice names/IDs as current.
- No spend authorization, inventory reservation, supplier receipt matching, actual booking, trainer-scoped balance, approved annual version update, new paid service, external data mutation or release. Historical review is preserved until separately revised; no automatic backfill.

## Mandatory validation before release

- Full strict integrated build/typecheck, lint, migration/route/performance/design governance.
- Real migrated isolated synthetic cases for reviewed persistence, stable slice identity, cap/period/tenant/permission isolation, stale context/revision and transaction audit. PGlite is not physical PostgreSQL concurrency evidence. Verify concurrency, transaction rollback and migration on disposable separate physical PostgreSQL clients before acceptance.
- Actual Chromium responsive preview and review-toggle state, reload, no spend entitlement; no skips. Signed-in desktop/mobile plus target comparison and independent measured 9.5/10 remain required.
- Missing receipt/stock reconciliation, material-specific reviewer thresholds, trainer usable totals, and remaining actual procurement integration stay HOLD. Do not count these CRs as accepted or deploy without satisfying all gates.
