# CR023/024/028 · team creation and publication checkpoint

30 December 2026, candidate parent `49dcb822611fda58286b7582fa36bad94897ac30`. Prior exact-head [CI](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52633634495) completed green: 14/14 real Chromium cases in 11 suites (CR084 focus regression corrected), 181/181 adaptive/search/notification, 85/85 Material and 74/74 workspace cases; zero skips within these selected groups. Integrated typecheck/build/native client and seven applicable safeguards green. Two branch-only workflows skipped; do not claim all release gates passed. STAGE and PROD refs matched frozen baselines before this change.

## Functional batch
- New registration accepts an explicit primary only when selected, preserving ordered secondary placements. Wizard submits its chosen first unit explicitly; existing clients with no field retain first-unit behavior. Null is not a new-registration option. Shared transaction write rejects an invalid explicit primary before creation; legacy rollover with null remains supported. Audit records the selected primary.
- Canonical and legacy new-season creation use explicit true only for public visibility; omitted or malformed values remain private. Existing seasons and explicit publication settings unchanged. The separate legacy route still allows historical placement-less creation and requires further canonical lifecycle/authority review; no migration or grants.
- Added focused registration, service and legacy-route tests, and six-suite fail-closed draft-only CI. Local checkout unavailable (DNS); tests have not been executed against this new candidate yet. Prior green counts do not transfer to the new commit.

## HOLD
Full authenticated creation, role/tenant/concurrency and browser journeys, remaining legacy placement, independent 9.5 and final acceptance unresolved. CR084 native/role/accessibility and field performance remain HOLD despite actual component browser pass. No deployment or new paid resource. Original ledger unchanged in count: 28 local automation passes, 35 partial, 19 without recorded verification; 82 original HOLD and CR084 separately HOLD.

## 30 December 02:02 CET — legacy route consolidation

Exact 59305123 CI 52642641315: 173 team registration/placement/publication tests, 14 Chromium, 181 navigation, 85 material, 74 workspace, 0 skips in those groups; build/typecheck/native and seven safeguards green. New draft legacy season route uses live membership and fresh authority, active tenant placement validation, shared canonical write and transactional audit; new cases pending exact-head CI.

- Existing legacy callers may reuse the permanent team's explicitly stored active same-tenant placement if no selection is supplied; missing/inactive/foreign placements fail closed. This compatibility choice does not infer a placement from team names or seasons. Explicit ordered placement overrides the legacy pointer. No change to historical rollover or SFV imports.
- Reuses the existing strict season editor (own active membership, no impersonation), serializable authority transaction, shared writer and atomic audit. Duplicate/serialization conflicts return 409. Existing success response retained, now private/no-store. No extra dependency or schema changes.
- Added regression cases for authority revocation, malformed placement, duplicate conflicts and audit failure. Tests are source-authored, not yet executed; mock audit failure verifies no success/revalidation, not actual rollback. Local checkout unavailable; exact draft CI is required. Authenticated acceptance and 9.5 remain HOLD.

## 30 December — seasonal settings authority checkpoint

Exact 71771241 CI 52651620847: 540 selected passed (14 Chromium, 181 navigation, 85 material, 74 workspace, 186 team), zero skips in these groups; build/typecheck/native and seven applicable safeguards green. New candidate moves competition and organisation reassignment into the same live authority and serializable audit transaction, rejects omitted/malformed assignments, and adds focused no-skip CI coverage. New head verification and signed-in acceptance remain HOLD; deliberate explicit null/empty clear compatibility retained pending full primary-placement lifecycle acceptance.

Existing membership-default action remains on its dedicated authority path. Existing standalone service callers retain their transaction path; route callers provide a transaction and write errors propagate to the outer rollback. No schema, deployment, grant, hosted data or paid resource changes. Local checkout still unavailable due to DNS; authored cases not yet executed. No acceptance status changed.
