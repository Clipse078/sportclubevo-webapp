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
