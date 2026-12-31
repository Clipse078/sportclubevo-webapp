# CR060 — Stock-first shortage review (increment, HOLD)

- Existing material request form preserves full-stock submission and requires an explicit switch for the exact displayed shortage.
- Reserve only actual free stock; store the initial split in the request revision, no allocation or supplier order. Zero free stock creates only a review request after the same stock revision check.
- Authorised review queue identifies the shortage; approval remains disabled until the full requested amount can be issued. Withdrawal, rejection and return release only the exact own hold.
- Explicit stock changes during review are rejected if the reviewed amount is stale. Existing tenant, actor, team-season, person and independent approval guards remain unchanged.
- Remaining supplier order, receipt/financial variance linkage and independent 9.5/10 design/runtime acceptance are HOLD. This is not a final CR acceptance or a release.

- Dedicated Material → Bestellungen queue from the approved target (responsive searchable/filterable list and stock-first selected-request panel). Exact own/assigned submitted requests only; material, teams and people rights refreshed before/after repeatable read. 500-row hard limit, 25-row pages, latest request and stock snapshot, no custody identity, borrower note or foreign label. No externally dispatched order or new payment. Connector-reconstructed after executor disconnect; exact test/build/browser unexecuted until recovered.

### 31 December, 12:58 CET — queue integrity and current release train

The stock-first queue no longer reports a readiness estimate for an invalid independent review assignment, archived submission, or inconsistent canonical custody/lot ledger. Reviewer identity and private custody data stay on the server; only safe readiness fields are rendered. Tests cover malformed assignments, inconsistent lot quantities and no holder identifier disclosure. Existing exact queue, withdrawal, stock and physical funding checks remain mandatory. Reconcile exact private-preview STAGE source and shared first-six candidate before execution. No new approval, supplier action, purchase or spend. Not tested or deployed while executor is offline.

### 13:40 CET — exact candidate evidence and repair

Exact standalone #1240 (4b284a901b6038e695776aaec649959ebdf5c9af) built and typechecked successfully. 145/146 custody focused cases passed; actual Chromium exposed that the shortage review control had been nested inside the lazy-load error branch. The signed-in physical stock race also stopped at the missing switch. Moved the required control into the normal material fields, using the canonical button switch plus explicit hidden fields only after review. Browser scenarios exercise keyboard Space, aria-checked, amount-change invalidation and exact hidden values. No test waiver. Independent physical PostgreSQL funding case group 9/9 and reviewed funding 92/92 passed. Full repository lint (247 errors, 893 warnings) and new permission review inventory were red; permission review documented, shared lint recovery still required. Repair is not yet verified or deployed.
