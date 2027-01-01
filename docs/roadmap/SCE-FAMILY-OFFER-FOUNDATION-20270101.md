# Familienbereich · Family contribution offer foundation

1 January 2027. Isolated development on the requested club workflows branch while overlap #1284 and CR084 remain held. This is a pure preview calculation, not a live finance workflow or an accepted release.

## Tenant workflow and policy proposal

1. Finance selects the season and confirmed household members using existing member/tariff data. A separate authorized payer assignment defines invoice recipients.
2. Separate membership dues from non-eligible charges (e.g. equipment). Explicitly set whether each person is outside the family rank, counts without a rank discount, or is eligible for rank discounts. A zero-dues member counts only if the configured role says so.
3. Configure alternatives within each ordered offer step. For example, tiered sibling rates and fixed sibling discounts compete; the highest actual savings wins, stable offer ID breaks ties. Independent steps combine only when the tenant has explicitly selected them and specified their order. A season cap applies to participating dues; a previously verified credit can apply only to its explicitly approved member scope and remaining dues. A zero cap is an explicit zero-dues cap, not a disabled option. Omit unused steps.
4. Show gross, each competing offer, chosen savings and line-level reductions, non-eligible charges and final total in the same preview. Calculate the household benefit once before grouping authorized recipients. Even split payers never receive another debtor's personal invoice information. Keep unused credit visible in the authorized credit workflow and never consume it during preview.
5. Before issue the server independently rereads membership, tariff/offer revision, tenant, payer grant and credit eligibility. Atomic issue must prevent duplicates, stale revisions and double redemption. Existing QR invoice, ledger, payment matching and reversal remain canonical.

Default modeling choices in this implementation: rank by original dues descending then member key, percentages reduce remaining dues at each selected step, alternatives compare only within a step, and caps/credits allocate rounded cumulative minor units in that stable order. These are proposed defaults for tenant configuration, not retroactive changes to existing invoices.

Example synthetic offer comparison: CHF 400 + 350 + 250 dues, CHF 30 equipment. Tiered 20% / 40% saves CHF 170 versus a CHF 60 per sibling fixed rate saving CHF 120. A CHF 800 dues cap saves CHF 30 more, then an approved CHF 40 credit saves CHF 40. Gross CHF 1,030, total CHF 790, savings CHF 240. The first line is CHF 396.26 including equipment; the other two total CHF 393.74. Rounding is per ordered offer step, not a post-hoc allocation. The example has no actual payer, invoice or credit grant.

## Implemented and checked

- `lib/finance/invoicing/household-offers.ts`: bounded pure quote calculation, integer minor-unit arithmetic, stable ranking and tie-breaking, explicit exclusive groups/stacking, member-scoped credit calculation and per-step/per-member explanation. Invalid amounts, stale keys, duplicate identities, duplicate rank thresholds, duplicate credit references and invalid offer sizes fail closed.
- Seven assertion suites, including 5,184 synthetic quote combinations with conservation, non-negative amounts, no discount of excluded charges and deterministic ordering. Input immutability and field allowlist tested. All passed on Node 24 using the exact suite assertions with only the runner import and module extension adapted; full repository Vitest/typecheck/build not available in this environment. No latency result or independent UX rating claimed.
- No route, caller, schema, tariff persistence, permission, UI or native bridge changed. The existing `calculateFamily`, `quote` and issuance behavior are unchanged. The primitive has no database, session or external calls. It is not yet connected to the tenant pricing preview.

## Integration and acceptance HOLD

- Reconcile #1284 and CR084 first, preserving #1279. No independent release of this foundation.
- Reuse existing tariff resolution, guardian and finance party records; verify tenant-consistent payer grants separately from relationship/consent authority. Imported contact links are navigation-only. Check current payer grant at each read/action. Never rely on a member-key or quote sent by a client to authorize access.
- Connect the calculator to the existing family quotation flow; review whether the legacy single-offer path can be made an adapter without changing established invoice semantics. Preserve current invoice amount and line-count constraints, audited reversal and reconciliation. Never create a second ledger or post the same credit twice.
- Version tenant policy and keep issued amounts and explanations immutable. Test mixed adult/child role, two and three siblings, former members, split households, unrelated staff, former guardians, separately authorized payers, invalidated draft, concurrent duplicate issue, currency, and excluded add-ons.
- UI targets for tenant finance preview and family invoice view must be versioned before UI work, using existing invoice design and canonical labelled toggles only; mobile/native impact and role checks required. Measure actual authenticated desktop/phone workflows and paired performance, full checks, independent 9.5/10 acceptance on exact candidate before STAGE. No production data, real sends, payment transfer, extra cost or PROD deployment.
