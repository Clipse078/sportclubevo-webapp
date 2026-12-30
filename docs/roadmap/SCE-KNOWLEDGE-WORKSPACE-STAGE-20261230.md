# CR067/068/070 — Knowledge workspace release checkpoint (not live)

30 Dec 2026 18:47 CET. [PR #1225](https://github.com/Clipse078/sportclubevo-webapp/pull/1225), STAGE base `04ce1400670b29662ec01f5e874a6e9dcb780e7e`, exact candidate `08c85f9f2a77398588392e45273290dcf4339f8b`. STAGE remains on the previous release. PROD untouched.

## Development delivered

- CR067: fresh effective permissions used for Knowledge module links and controls. Restricted documentation ancestor metadata is removed for details and historical published views; a directly discoverable child appears without the hidden parent's ID/title.
- CR068: compact searchable root folder/file directory, canonical authorized active root document query, type/size/date and direct-link access; no change to upload scanner policy.
- CR070: read-only, searchable directory of accessible pages with bounded parallel reads; no auto-redirect or implicit initialization; explicit own-account manager setup remains permission-gated.

## Exact validation

[Previous run 52804093442](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52804093442) for `218db48`: 20 focused tests passed with no skips; exact integrated typecheck/build, route lifecycle, performance, migration safety and design-system governance passed. Authenticated root-file browse/search/direct-link passed; browser timed out on published handbook visibility. Published audience rules support CLUB/ORG_UNIT (not PERSON); corrected the test to use real active org-unit memberships and retain restricted parent/space fixtures. Added signed-in manager setup and actual folder creation on a separate disposable empty tenant. [Current exact CI #52806079956](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52806079956) pending. No lowered authorization or scanner checks.

## Release hold

Wait for exact functional/security CI, then confirm STAGE merge/deployment and runtime identity. User indicated proceed toward 30 CRs live on STAGE; document full design/independent 9.5/10 limits and no PROD changes. CR071, CR073, CR074 are separate and not closed. No hosted authenticated session has been verified yet. Original ledger still 27/83 live.
