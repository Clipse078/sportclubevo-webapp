# Website news · 24 December 2026

Independent draft based on STAGE `7a6c65175624370598c9ccf93dc23d1599df5ec8`. Separate from the publishing center draft #1126. No dependencies on Sponsoring or Communication. No merging, promotions, live writes or permission grants.

## /dashboard/website/news

All eight dimensions remain unverified for both baseline and candidate until paired signed-in full-shell review. No score. The approved route register remains untouched.

- The old list fetched 100 rows without page controls. The directory now fetches 25 summaries ordered by updated time and ID. Page controls appear above and below long results. The active filter is announced and retained on refresh. A response from a superseded filter cannot replace the current list. Errors are recoverable. After a last-row removal the current page is clamped to a valid page.
- In fixtures a stale manager session passed a current reader check and could still request drafts on the original GET. Both old and new GET shapes now check current authority. Readers receive published summaries only. The dedicated list never requests notes, full article content or media. Tenant and effective actor come from the session. The UI distinguishes website editing, news publishing and deletion authority. The underlying write handlers are unchanged.
- Local Vitest, real page and GET with isolated authentication and database boundaries, seven of 13 cases failed on STAGE, all 13 passed here. The Chromium test passed with actual list, rows, badges and selected Tailwind utilities. Shell, dialog chrome, navigation and all HTTP actions use fixtures. All network access outside the synthetic origin blocked. No real publishing or deletion.
- Long titles and slugs, 127 results, zero results, read, editor and admin, keyboard paging and filter reset, stale completion, denied reads/deletion, malformed reader payload, lost publish acknowledgement, and last-page recovery. Checked 320 / 390 / 768 / 1180 / 1440 / 1600 / 2560 / 3440 / 5120 px plus CSS zoom 2 at six widths. Manual 320 px inspection caught a missing child selector in the fixture. Restored it and asserted 44 px minimum height. Copper White header only, forced colors, reduced motion, sampled foreground and copper contrast. Native tab zoom is a separate full Chromium check in CI.
- Synthetic cold React mount to first forced row layout p75, same browser, 32 samples per variant after warmup, alternating mounts, 127 available articles. STAGE 100 rendered vs 25 here. 320 px 29.5 → 13.8 ms, 1440 px 29.3 → 15.8 ms, 3440 px 29.6 → 13.5 ms. Excludes Next shell, network and database. Measure authenticated route latency separately before acceptance.

## Separate handoff

At 06:30 CET #1117–1132 had 59 successful runs and 16 matching READY previews. This extends the 40 runs / 13 READY deployments recorded at bd7b6ad93511f6a182aaae5e2e53333e39981516 where the route checks reached login only. No authenticated acceptance inferred.

#1132 `86ccf00b3811cd9c8ff4e51e6e2b42895e4bdec4` passed design 51515982750 (697 passed, two skipped, 67 navigation), route 51515982773 and performance 51515982769. Verified READY 45uhqkw56 matches the SHA. Reviewed the native zoom artifact from 17739743451. Wrapped view controls visible, long team name shortened by native selector. Earlier 768 CSS zoom regression fixed. Still pending full-shell role checks, signed-in latency and independent visual review.
