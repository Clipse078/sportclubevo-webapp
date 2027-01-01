# SCE-1284 · item 11 · directory contact boundary

1 January 2027. Isolated follow-up to `3c821aed23a295b4b3c57ba43e9d6a06544df853` while the navigation/overlap CI is active. This is not authorization to merge or deploy.

## Confirmed issue and change

`/dashboard/persons` requires PEOPLE_VIEW. The page already requires the separate PEOPLE_CONTACT_VIEW grant before fetching family edges, yet its directory data select included email for every person and the client used this field both to search and to display. The detail page independently restricts contact data, so the directory projection was inconsistent with the contact-only boundary.

Resolve the existing contact permission once per request for both directory contacts and family navigation (exact active tenant match). The directory query excludes email by default and includes it only with the explicit grant. The result projection also returns null on denial even if a mock or unexpected source supplies an email. No contact search by email or child names for denied readers. Existing authorized contact search remains unchanged. Add a stable ID tie-break to the directory order; keep the current client filters/window unchanged. Replace the email-specific search placeholder with the neutral existing accessible label. No new permission, account entitlement, imported-relationship authority, route, role or native API.

## Evidence

Node 24 isolated mock-prisma harness exercised the actual query and mapping code, with only imports redirected to local fixture dependencies. Three checks passed: default and explicit denial, explicit grant followed by separate-tenant empty read, 1,600 synthetic rows with identical identities and no denied email disclosure. Serialized JSON, including null email fields, was 456,981 bytes with contact access versus 416,491 without (40,490 bytes less, synthetic only). Two reads for the comparison; no real SQL latency or browser timing measured. There are four repository Vitest cases for this boundary; full Vitest/typecheck/build unavailable in this workspace.

## Acceptance HOLD

- Reconcile into latest #1284 after concurrent CI finishes, using a reviewed forward change. Do not start another duplicate CI while current candidate is active.
- Authenticated synthetic fixtures: people reader without contact rights, authorized contact reader, scoped-only staff, inactive membership, cross-tenant session, split household and unverified/expired import. Verify actual rendered and RSC/network payloads, search, direct detail profile and existing permission gates at desktop and mobile. Verify an authorized contact reader still finds the same email and linked children. No real contact data.
- Item 11 remains partially open. Shared server-filtered pagination across people and consent/guardian review is not implemented here. Guardian review's global ambiguity checks must continue considering all relevant source records; do not page before evaluating ambiguity. Verify 800 and larger fixtures, exact query counts, p50/p75/p95, payload, memory and filter/search consistency. Imported edges remain navigation-only. No native change expected; review native contract separately.
- No layout redesign; versioned visual target/evidence and logged 9.5/10 accepted exact candidate remain mandatory for the combined release. No changes to PROD, live data, sends, payment or paid capacity.

## Related gate

Prior overlap exact `b890be97bdbfe64221702eb15650a6b0264f6898` run 53121271674 / navigation job 164496857944 failed hard 1,000 ms uncached mobile LCP: 390 px baseline 1,236 ms, candidate 1,308 ms; 320 px baseline 1,232 ms, candidate 1,288 ms. The baseline itself misses the absolute budget. Current concurrent #1284 head is separate and must pass without loosening the limits.
