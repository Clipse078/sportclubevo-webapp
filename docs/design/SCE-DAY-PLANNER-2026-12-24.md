# Tagesplanung · 24 December 2026

Independent STAGE base `7a6c65175624370598c9ccf93dc23d1599df5ec8`. No merge, promotion or business actions. All tests synthetic.

## /dashboard/planner/day

Baseline U / revised U. No completed score without signed-in review of all eight categories.

- Preserve the alternative plan across previous, today and next links only inside the resolved Monday–Sunday week, including New Year. Unknown and ambiguous plans fall back to read-only Standardplan with an explanation. Resolve an already-local civil date without shifting its heading in UTC+14. Clock times remain tenant-local.
- The previous route used cached keys after a live entry check. The draft uses the existing live management permission set for both editor data and controls. Reject mismatched tenant context before loading plans. Standardplan and readers do not load editor resources. Readers no longer receive an alternative-plan creation prompt. Load authorized independent editor data and day projection concurrently. No change to editor implementation or mutations.
- Reuse a time formatter per timeline, preserve semantic conflict markers, wrap long names and resources, use the match icon and keep the selected variant name visible outside the native select. Apply a Copper White-only header gradient, forced-colors fallback, keyboard focus and motion-safe transitions.
- Before fixes 7/9 route cases failed. Revised local run 10/10 incl. Chromium. Current effective reader and three management keys, tenant mismatch, stale rights, denied entry, ambiguous and invalid plans, 23/25-hour Zurich days. Real route and resolver with stubbed session, permissions, tenant, plan, facility and data boundaries. Browser test uses real timeline and selector. Editors, icons, shell slots and navigation are stand-ins.
- Synthetic Chromium at 320, 390, 768, 1180, 1600, 2560, 3440, 5120. CSS 2x at 320, 390, 640, 768, 1180. Initial 390/2x overflow of 21 pixels corrected. Verified empty, two rows with long names, 36-row count, active controls and keyboard, week boundary, reduced motion, dark and forced colors. Reviewed 320 capture. Fixture contrast in Chromium 6.28 match text, 6.84 summary and 11.39 conflict badge. CI separately checks native 200% zoom.
- Synthetic 320 px React update plus layout p75 12.1 → 1.0 ms on the same 36-row Standardplan fixture, 20 warmups and 50 observations per build. This measures a local rendering path. Deployed latency, all tenant themes and authenticated acceptance remain open. Use isolated synthetic data for alternate-plan and editor flows.

## Previous draft

[Tournament Centre #1136](https://github.com/Clipse078/sportclubevo-webapp/pull/1136) `ad43f2a98c261f35eb736d9fb010be803519a57b` READY 5uzewl6ln. CI performance 51523968673, route 51523968671 and design 51523968710 passed, 695 design passed, 2 skipped, 67 navigation passed. Native 200% preview capture of the isolated controls reviewed in artifact 17743385405. Signed-in route acceptance pending.