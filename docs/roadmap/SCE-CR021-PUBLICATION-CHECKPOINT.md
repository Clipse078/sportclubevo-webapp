# CR021 · Infoboard publication boundary checkpoint
Date: 29 December 2026. Base of this slice: `5c0bc44cb63c9d51a2589b77c62aa6151650e018`, existing draft [#1182](https://github.com/Clipse078/sportclubevo-webapp/pull/1182). Separate audited seasonal setting writes stay on [#1202](https://github.com/Clipse078/sportclubevo-webapp/pull/1202). No automatic grants, approval, backfill, deployment or new infrastructure.

## Scope and owner-approved target
CR021, effective internal / website / Infoboard visibility. [Approved Team settings target](https://github.com/Clipse078/sportclubevo-webapp/blob/909eadbe0028c045d3abf51404c3564bd411ec28/docs/design/targets/CR023/team-settings-creation-v1.webp). This is technical-only enforcement on the canonical Screen 1 and 2 source, not a UI redesign or new destination. The approved settings UI, selection and API DTO stay intact. Internal Weekplanner resolution is unchanged; the public channel must apply authority independently of the internal planning list.

- Fresh event metadata requires same active tenant and approved/published review stage, independently of status and existing event and team/season channel flags.
- Missing policy rows do not reach mapping or enrichment. Foreign planning items are removed before policy queries. Explicitly disabled event flags still use the existing downstream policy.
- A persisted canonical team-season must agree with any supplied compatibility Team and Season pointers. A missing compatibility pointer remains supported; a conflicting pointer is denied rather than interpreted as authorization. Both Infoboard team and seasonal flags, and tournament-only match suppression, remain in force. No widening for club-wide events.
- A training session requires its same-tenant unarchived approved parent series (shared published training predicate), active tenant/team/season and existing Infoboard flags, plus agreement of session, series and Weekplanner item IDs. Website visibility remains independent. Staff planning does not consume this stricter publication predicate.
- No mutation, migration, public API schema change, native endpoint, permission key, role template or runtime storage change.

## Verification / rights review
Public viewers, including users with member/guardian/staff/admin accounts who use the kiosk feed, get only the authorized public channel view. There is no grant from account identity, role, website flags, draft planning, or a mismatched owner; the internal authenticated planning and write permissions are unaffected. The fixture uses fictional clubs, seasons, users none, and synthetic events/training. PGlite with real Prisma generated schema and local protocol adapter, no hosted connection, not a full migration replay. The planning source is injected; the policy reads are real. Screen 1/2 use the same canonical source.

The five initial acceptance tests failed against baseline (draft/submitted/rejected review, ownership conflicts, draft/archived/inconsistent training, inactive tenant including club-wide records, withdrawal on next read). Candidate five pass; two additional tests cover stale projection and independent website flags plus both Infoboard switches. Existing screen2 and integration tests were stale due to unrelated changed reads (active Wochenplan definition, resource aliases, defaults, tenant and crest context). Correct their synthetic DB fixtures, retain real plan resolver, assertions and existing tests. No actual authorization exception to make tests green.

## Impact matrix
- Discovery, design, copy and client API shape: unchanged; no new UI/control. Recheck integrated display with normal/withdrawn records at both screen sizes and mobile/desktop settings route against approved target.
- Identity/access, domain/storage: narrower read boundary only. No role reconciliation or data migration. Existing DRAFT legacy imports must be reviewed through existing workflow, never automatically approved. Read proof assumes same snapshot at query time; no claim of atomic revalidation after enrichment or offline cache withdrawal.
- Adjacent workflows: both Infoboard screens share the source. Existing public event / direct link checks remain separate. The canonical public current-week Wochenplan still requires separate audit and scope parity, including published training, public season ownership and team-label summary leakage; do not claim CR021 complete.
- Integrations/operations: no outbound work, external requests, paid resources, hosting configuration or release. Exact draft checks and isolated STAGE remain required.
- Verification: local schema fixture, focused unit/integration/technical assertions, benchmark as recorded below. Full build/integrated acceptance and actual alias checks pending. No UI/UX/workflow/overall/performance 9.5 score inferred.

## Paired performance evidence
Exact old loader and owner helper from 5c0bc44c versus revised source on the same disposable Prisma/PGlite schema. Warm read of 120 permitted synthetic activities (60 team-owned approved tournaments and 60 matching approved training sessions) from a single day with fixed planning projection, no network, on a shared executor. Confirmed byte-equivalent source result for all paired calls, 4 warmups per variant and 30 alternating measured samples per variant. This measures source policy, data access and projection only, not full Weekplanner query, route, device paint, network, concurrent demand or field performance. Applicable ordinary API p95 target ≤300 ms; these subpath samples are provisional, not an endpoint score.

| Source | p50 ms | p75 ms | p95 ms | worst ms |
| --- | ---: | ---: | ---: | ---: |
| Baseline | 36.56 | 40.30 | 87.03 | 115.11 |
| Candidate | 42.95 | 51.01 | 74.19 | 84.09 |

The median is approximately 17.5% higher (6.39 ms); the p95 is approximately 14.7% lower. Additional live review/tenant predicates and parent-series ownership projection are necessary; the source still issues the same three logical policy reads on this workload, but the actual SQL wire count was not instrumented. Investigate relative regression and field/end-to-end latency before scoring. No cold samples or actual screen/network traces in this comparison.

Raw samples in measured order, milliseconds, rounded to 2 decimals:
- Baseline: 36.11, 45.92, 115.11, 39.00, 42.99, 43.19, 37.00, 42.99, 39.06, 36.02, 35.18, 40.30, 38.89, 39.05, 37.12, 35.22, 87.03, 34.84, 31.57, 31.22, 34.06, 33.88, 32.16, 48.70, 37.04, 35.97, 30.61, 30.41, 28.94, 33.43
- Candidate: 49.59, 44.52, 51.01, 51.39, 41.84, 43.55, 51.01, 54.26, 84.09, 59.83, 42.95, 42.80, 43.91, 39.05, 41.46, 29.35, 74.19, 56.41, 35.85, 38.37, 36.20, 36.85, 42.96, 43.45, 43.06, 39.15, 30.53, 40.22, 34.00, 36.94

Final combined run: 174/174 tests passed across 12 suites, including 7 live-schema policy cases, canonical planning/Screen 1 and 2 regression, existing public event/season/detail and team/match query checks. Scoped production TypeScript and changed-file ESLint passed; mobile impact module-review/schedule recorded. No build/preflight or hosted environment action.

## Release
HOLD. The full CR remains outstanding; reconcile the two drafts alongside other CRs, complete integrated regressions, actual desktop/mobile signed-in QA, access and performance evidence. STAGE only after all checks and independent 9.5/10 gates; PROD untouched. No extra infrastructure costs incurred by this local run.
