# SCE-1284 · Task refresh and calendar continuity

1 January 2027 · Candidate for isolated verification only. Baseline 6b4a792. No new destination, schema, external integration or entitlement.

## Scope

- CR083 keeps the [task card target](../design/targets/CR083/dashboard-desktop-v1.webp) and foreground cadence. Only the server read changes. The database computes signatures on the five ordered preview rows. Full and compact reads share the assignment predicate, counters and ordering. Parent subtitles still require independent visibility. Recheck membership after reading. Only the final opaque revision reaches the browser.
- Overlap 14 covers /dashboard/kalender and the month view of /dashboard/mein-programm. [Proposed error states v1](../design/targets/SCE-1284/calendar-retry-v1.svg) retain successful entries and give a retry for the current month and filters. Full failure suppresses the empty grid. Other consumers retain strict rejection. Both sources use existing permission and tenant scope. No change to writes, exports, mobile API or navigation.

## Acceptance evidence needed

- Compare 100 sequential alternating pairs on the migrated synthetic fixture. Report task statement counts, serialized result sizes, p50, p75, p95 and maximum. This isolates the task window and does not measure wire traffic, active account concurrency, full authentication latency or real-user timing.
- Verify hidden and offline backoff, membership and permission removal, midnight rollover, title, priority, assignment and deadline changes. Repeat cross-device refresh and calendar filter changes at 1440 and 390 px. Check same-day ordering, single and dual source failures, disabled sources, retry scope and keyboard focus.
- Retain separate mobile impact, theme, real-device, accessibility, database pool and paired workload review. Hold deployment until exact-head checks, all affected route evidence and independent 9.5/10 acceptance are complete. Rollback is a forward revert of this change. No data conversion is required.

## Busy-day rendering follow-up · 1 January 2027

Actual candidate `a7be44bd051be8056183799915530e0fb874e58d` isolated 56-task calendar capture showed the whole day agenda. In the desktop month, the day presentation already produces three visible entries, but the previous row builder eagerly formatted the remaining 53 even before opening the overflow dialog. Defer only those hidden formats until the existing dialog renders them; reuse visible entries and cache within each row snapshot, without changing the sort order, displayed counts, details, permissions or native API. A local Node 24 synthetic fixture confirms 53→0 hidden entry builds before opening and 56/56 entries available after opening, with separate snapshot caches. This is an operation-count check, not a measured user latency result. Add one case to the existing calendar suite (99 total cases, no relaxed thresholds), real desktop 56-row agenda and mobile last-link focus/hit-test plus viewport screenshots. Retain all prior source isolation and page checks. Exact integrated, comparative performance and independent 9.5 remain HOLD. No new service or paid runner.
