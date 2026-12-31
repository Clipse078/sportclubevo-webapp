# CR060 — Stock-first shortage review (increment, HOLD)

- Existing material request form preserves full-stock submission and requires an explicit switch for the exact displayed shortage.
- Reserve only actual free stock; store the initial split in the request revision, no allocation or supplier order. Zero free stock creates only a review request after the same stock revision check.
- Authorised review queue identifies the shortage; approval remains disabled until the full requested amount can be issued. Withdrawal, rejection and return release only the exact own hold.
- Explicit stock changes during review are rejected if the reviewed amount is stale. Existing tenant, actor, team-season, person and independent approval guards remain unchanged.
- Remaining supplier order, receipt/financial variance linkage and independent 9.5/10 design/runtime acceptance are HOLD. This is not a final CR acceptance or a release.

- Dedicated Material → Bestellungen queue from the approved target (responsive searchable/filterable list and stock-first selected-request panel). Exact own/assigned submitted requests only; material, teams and people rights refreshed before/after repeatable read. 500-row hard limit, 25-row pages, latest request and stock snapshot, no custody identity, borrower note or foreign label. No externally dispatched order or new payment. Connector-reconstructed after executor disconnect; exact test/build/browser unexecuted until recovered.

### 31 December, 12:58 CET — queue integrity and current release train

The stock-first queue no longer reports a readiness estimate for an invalid independent review assignment, archived submission, or inconsistent canonical custody/lot ledger. Reviewer identity and private custody data stay on the server; only safe readiness fields are rendered. Tests cover malformed assignments, inconsistent lot quantities and no holder identifier disclosure. Existing exact queue, withdrawal, stock and physical funding checks remain mandatory. Reconcile exact private-preview STAGE source and shared first-six candidate before execution. No new approval, supplier action, purchase or spend. Not tested or deployed while executor is offline.
