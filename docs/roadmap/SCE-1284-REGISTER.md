# SCE-1284 · Finance register · 1 January 2027

[Proposed register target v1](../design/targets/SCE-1284/register-window-v1.svg) covers the filtered final page at desktop and phone widths. Retain the existing shell, date selector and metrics on /dashboard/finance/invoices?register=customers and ?register=suppliers. Reuse the native form switches from CR084. No new navigation, schema, permissions, delivery channel or native API.

One scoped query returns at most 30 account summaries after period, status and literal search filters. Totals cover the active reporting period independently of the search. Opening an account loads only that account's documents, including both roles. The existing source chooser is fetched on explicit contact creation. A successful write reloads the affected account and invalidates the list. There is no cross-request cache.

Before release verify two tenants, explicit denial, active membership, source permissions, multiple currencies, manual invoice separation, period cutoff and page reset. Test desktop and phone focus, touch, no horizontal overflow and cancellation. Compare cold and warm register timing and payload at larger volumes. Full-period aggregates still scan relevant documents. Review the detail history and the contact chooser separately at high volume. No payment, sending or external integration is part of acceptance. Hold until independent 9.5/10 evidence on the integrated candidate.

## Phone follow-up

The [authenticated register capture on 221dc9c](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/53113292993/job/164471819487) showed the wordmark split and no result rows above the phone navigation after a page transition. The second version keeps the identity and settings on one line and focuses the new result range when the pager disappears. Preserve focus on search during typing. Verify [register target v2](../design/targets/SCE-1284/register-window-v2.svg) with real keyboard and pointer transitions at 1440 and 390 px. Use the actual element under the range to detect obscured results.


### 01 January 10:07 CET · exact browser test instrumentation repair (HOLD)

Exact 01fd81e97ebbd4e26ac2dc94b44960def96fb899 / 53116227401 / 164481022019: 5/6 active jobs passed; actual CR083 refresh/priority and first desktop calendar succeeded, then browser register focus geometry test failed before assertion with `ReferenceError: __name is not defined` (tsx emits a named-helper function in Node but Playwright evaluates the callback in Chromium). Keep all focus equality, direct hit-test, bounded 100 animation-frame checks, failure message, wordmark and all actual desktop/mobile assertions; inline the async frame loop without transferring a named helper. No product or permission changes; exact rerun mandatory. Superseded 56b3f334 6/6 green is historical only. No merge, STAGE deployment or independent rating claimed.


### 1 January 10:20 CET — exact overlap functional green, paired navigation required (HOLD)

Exact `5d94821f224bd8b6abf08fcb6a50a2dc5d64db91` against `0c43f5a73b16ed4373040982f33907bdf0606dd1`, run 53117151376, passed all six applicable incremental jobs and six governance checks. Actual signed-in navigation and task/productivity, including the repaired bounded register focus/hit-test, passed. These are not final performance evidence. Reuse the exact guarded CR084 paired lab and comparator from integrated `5f7fd93c5ed1604181f475af9c3b628258ceabd9` in this existing branch's navigation job only, with exact event base/head and independently reset disposable loopback fixtures. No new runner type, fixture, comparison threshold or route implementation; retain all existing actual workflow tests. The paired navigation comparison is not a complete register/calendar/task scale or independent quality assessment; all outstanding scoped release requirements remain. No merge or deployment.


### 1 January — scale evidence preparation (HOLD)

Add an isolated migrated database fixture with 300 supplier accounts and 900 documents in a separate tenant. Compare ten alternating warmed full-register and bounded page reads, recording timings and serialized output sizes; enforce one raw statement per window, at most 30 rows, stable page and search boundaries, unchanged reporting-period currency totals, separate scoped detail, and cross-tenant exclusion. Exact test count increases by one without altering any existing test or target. This is projection/fixture evidence only, not a real network, hosted, concurrent load, or independent 9.5/10 result. Keep the existing browser and paired navigation gates.

### Shared release-train search and paint correction

Reconciles the retained keyboard result by identity with the no-remount search controller, memoized authorized destinations, single mobile dialog scroll owner and conditional underlay dismissal from the adaptive train. No change to access projection, exact result checks or performance limits. Uses the same root stylesheet partition as the integrated train (three universal links, substantial width-only group), proven by serialization/partition tests. Exact success of prior work is not evidence of this new head; run full focused, signed-in and paired gates.


### 1 January 11:11 CET — narrow-screen paint release-train consolidation (HOLD)

Exact b890be97, run 53121271674, passed five of six incremental jobs and six governance checks. Actual task, calendar, permission and register flows passed. Paired navigation retained two hard narrow-screen LCP failures plus nine relative metrics and two lab-95 deficits. Reuse the integrated train's memoized permission-projected surface, explicitly retained inert phone drawer, joined authenticated nav projection, lazy platform-only shell and deferred notification panel; use its three-link root style partition. Keep the overlap-specific calendar/register/keyboard flows and bounded finance fixture. The focused navigation assertion count increases to 118 across twelve suites, including actual retained-drawer, permission-gate and notification intent regressions. Neither a code-object creation nor prior CI constitutes delivery or 9.5/10 acceptance; exact build, zero-warning lint, focused, integrated, security and paired browser gates must pass.


### 1 January 11:24 CET — supplier account projection SQL optimization (HOLD)

Exact 3c821aed / 53123936899 / 164505247333: 100 focused cases passed. The 300-account/900-document migrated PostgreSQL comparison recorded output 379,520→6,547 bytes (98.3% less) but warmed database p75 26.74→54.55 ms; it is not a latency or hosted acceptance pass. Suppliers need only their own stored tenant party identity; skip the empty directory/full join and unnecessary latest-document sort for ordinary supplier accounts. Preserve the legacy single-key number by bounded key-filtered aggregate, customer latest-contact semantics, date/status/search/period totals and one statement. Add an exact regression for linked supplier identity regardless of people/sponsor grants, foreign identity exclusion, and legacy single-key parity; focused task/finance count increases to 101. Repeat the same ten alternating scale measurements and all prior functional, security and signed-in comparison gates. No change to invoices, payments, delivery, permission scope or acceptance thresholds.


### 11:38 CET — shared navigation gate follow-through

Exact predecessor `3c821aed23a295b4b3c57ba43e9d6a06544df853` retained completed functional/permission/browser checks, but its paired navigation comparison failed 2 hard, 25 relative and 2 lab-9.5 rows. 390px repeat uncached LCP was 1372ms versus 1236ms baseline, and the last 27.7KB blocking root link completed at 984ms; late Inter reflow at 2542ms was recorded. Reuse the integrated release train's smaller universal root stylesheet ranges (previously measured 904ms mobile nav LCP), preserving rule and conditional order. Keep identical Inter and use its metric-adjusted fallback for a slow first paint rather than late reflow; repeat or cached requests keep Inter. Consolidate the live Vereinsleitung materialized club-admin / VL alternatives into one membership-constrained role probe without changing any private-row, platform, archived tenant, delegated or scoped grant policy. Eight direct unit checks and seven live migrated PostgreSQL authorization cases run in the existing navigation jobs; all earlier focused/browser/performance assertions remain. This is an unverified corrective successor, including the separate supplier-register optimization in its ancestry. No release or final score claimed.


### 11:47 CET — exact critical stylesheet invariant correction

The prior coarse deterministic fixture could not preserve four critical links and the 22k cap simultaneously at indivisible group boundaries (17.45k + 17.44k cannot fit together; 17.44k + 2.916k + 5.183k also exceeds cap; the conditional link separates the two final 14k groups). The splitter now further cuts an oversized splittable fragment at safe existing rule boundaries, retaining every byte and exact cascade. The coarse example must make five critical links, and a new granular equal-byte fixture proves four when possible; an individually oversized rule remains intact. All nine deterministic assertions passed in the JS isolate, exact Node CI still mandatory. No measurement thresholds, permissions or acceptance checks changed.
Exact cd5891aa focused job164513489967 hit the same root cap assertion; subsequent independent 118 actual Chromium navigation cases passed without skips. Live role and register evidence and paired nav remain active; no release acceptance.


### 11:50 CET — bounded monetary aggregation follow-through

The exact `cd5891aab993fda7bbf38dd14319633a71ca3aa0` scoped run now passed 101 cases and real 1440/390 register page/filter/detail/switch/cancel, but the 300-account/900-document warmed alternating read still measured p75 51.16→71.67ms (bounded serialized bytes 379520→6547; one raw read). Preserve the exact no-widening, permission and search semantics, narrow unused scoped columns and avoid constructing title strings without search, and compute per-account/per-currency unpaid/overdue balances once for both window rows and total money metrics. Add one real migrated multi-currency case for paid exclusion, mixed deadlines, archived accounts, zero-hit search and out-of-period metrics; 102 exact scoped cases. Re-measure with same fixture, no performance or acceptance threshold changed. The prior bounded CSS correction is included in this ancestry; no release asserted.


### 11:57 CET — actual PostgreSQL scale parity

The previous warmed comparison used PGlite through a network-free pg protocol stream, not native PostgreSQL nor hosted latency. Continue exact PGlite cases and metrics; supplement with the same eight register cases on the existing already-migrated PostgreSQL 16 service after signed-in workflow completion, with server stopped and exact CI/local/operation authorization/loopback verification DB guard. Log database kind alongside both measurements and enforce actual paired p75 <=110% of former whole-register projection; no skip or extra runner. PGlite remains an additional diagnostic comparison, not substituted for actual PostgreSQL/hosted acceptance.


### 1 January 12:37 CET — native register scale regression follow-through (HOLD)

Exact `bb41392313d99b4a62683d5331eaa474f272a6d7` / run 53131479454 / job 164528764704 failed the actual PostgreSQL16 paired p75 requirement: former 12.952ms vs bounded 15.210ms (+17.4%, threshold <=14.247ms). Seven of eight actual DB cases passed, transmitted projection still 379520→6547 bytes (98.3% reduction, one raw read). Predecessor c422bbbb passed native p75 12.625→12.378; this subsequent exact run is not a pass. The ordinary no-search register can use one grouped key/currency calculation for counts, deadlines, approvals and unpaid/overdue amounts, then aggregate the row balances once instead of a correlated balance scan for each visible row. Keep separate original globally ordered search-term aggregation when text search is requested. Counts include paid/void docs, balances exclude them; archived accounts remain excluded only from global totals, and tenant/period/search/zero-hit semantics, one statement and all eight test cases remain. Extend existing exact paid-only and mixed-currency search parity assertions. After the unchanged ten alternating timed samples, emit sanitized PostgreSQL EXPLAIN ANALYZE plan operations/timings, never row content or query arguments, before the original 10% assertion. No new service or runner, no weaker benchmark or release assertion.
