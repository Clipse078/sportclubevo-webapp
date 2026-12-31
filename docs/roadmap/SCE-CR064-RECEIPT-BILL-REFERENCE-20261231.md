# CR064 · Receipt and approved supplier bill reference — STAGE candidate

## User-visible increment
In Material → Teambedarf → Wareneingang und Rechnungsbelege, select the actual already-attributed physical receipt (including reviewed and completed historical carts). Search the canonical approved/paid supplier bills by number or supplier. Compare the original delivery note and independently approved bill, record a reviewed delivery reference and explicitly match. The saved record shows the live bill status, including subsequent void with retained documentary history. No invoice amount is assigned to a team or interpreted as an actual. One immutable match per physical attribution; a bill can document more than one attribution without duplicating its value.

## Exact candidate verification
Focused identity/approval/shape checks and a signed-in disposable PostgreSQL browser fixture exercise partial physical receipt attribution and handoff, pending/foreign paths, self-approval unit rejection, stale void, previously rendered action with revoked Finance access, duplicate concurrent submission, trainer and Finance read isolation, immutable link and later void history, unchanged stock/cart/finance data, desktop/mobile. Actual results to be recorded before merging.

## Integrity and limitations
- Same tenant and current Material, Teams, People, Finance VIEW/ADMIN required for each read/write. Fresh denial and absence of impersonation enforced.
- Documentary association in existing append-only ClubOperation request table; reserved namespace and dedicated type, no generic form ownership and no trainer cart body change. No migration.
- Exact cart revision and canonical physical quantity receipt validated; exact current bill approval timestamp, status, independent approver and same-tenant record checked inside serializable transaction, locking the bill. No stock/finance ledger changes.
- Bounded initial register (200 carts / 500 links, 30 bill-search results); oversized receipt history fails closed pending pagination.
- Full CR064 attributable actuals, amounts/allocation, correction/reversal workflow and independent 9.5/visual acceptance are open. No financial reconciliation claim. No hosted protected runtime assertion.

Targets: [desktop](../design/targets/CR064/receipt-bill-reference-v1.svg) · [mobile](../design/targets/CR064/receipt-bill-reference-mobile-v1.svg).
