# Website news and pages · 24 December 2026

Independent draft based on STAGE `7a6c65175624370598c9ccf93dc23d1599df5ec8`. Separate from the publishing center draft #1126. No dependencies on Sponsoring or Communication. No merging, promotions, live writes or permission grants.

## /dashboard/website/news

All eight dimensions remain unverified for both baseline and candidate until paired signed-in full-shell review. No score. The approved route register remains untouched.

- The old list fetched 100 rows without page controls. The directory now fetches 25 summaries ordered by updated time and ID. Page controls appear above and below long results. The active filter is announced and retained on refresh. A response from a superseded filter cannot replace the current list. Errors are recoverable. After a last-row removal the current page is clamped to a valid page.
- In fixtures a stale manager session passed a current reader check and could still request drafts on the original GET. Both old and new GET shapes now check current authority. Readers receive published summaries only. The dedicated list never requests notes, full article content or media. Tenant and effective actor come from the session. The UI distinguishes website editing, news publishing and deletion authority. The underlying write handlers are unchanged.
- Local Vitest, real page and GET with isolated authentication and database boundaries, seven of 13 cases failed on STAGE, all 13 passed here. The Chromium test passed with actual list, rows, badges and selected Tailwind utilities. Shell, dialog chrome, navigation and all HTTP actions use fixtures. All network access outside the synthetic origin blocked. No real publishing or deletion.
- Long titles and slugs, 127 results, zero results, read, editor and admin, keyboard paging and filter reset, stale completion, denied reads/deletion, malformed reader payload, lost publish acknowledgement, and last-page recovery. Checked 320 / 390 / 768 / 1180 / 1440 / 1600 / 2560 / 3440 / 5120 px plus CSS zoom 2 at six widths. Manual 320 px inspection caught a missing child selector in the fixture. Restored it and asserted 44 px minimum height. Copper White header only, forced colors, reduced motion, sampled foreground and copper contrast. Native tab zoom is a separate full Chromium check in CI.

## Separate handoff

At 06:30 CET #1117–1132 had 59 successful runs and 16 matching READY previews. This extends the 40 runs / 13 READY deployments recorded at bd7b6ad93511f6a182aaae5e2e53333e39981516 where the route checks reached login only. No authenticated acceptance inferred.

#1132 `86ccf00b3811cd9c8ff4e51e6e2b42895e4bdec4` passed design 51515982750 (697 passed, two skipped, 67 navigation), route 51515982773 and performance 51515982769. Verified READY 45uhqkw56 matches the SHA. Reviewed the native zoom artifact from 17739743451. Wrapped view controls visible, long team name shortened by native selector. Earlier 768 CSS zoom regression fixed. Still pending full-shell role checks, signed-in latency and independent visual review.

## /dashboard/website/pages and shared controls

#1133 first head e87000ecf14c0b83abcfc5cd607684c14d4a8136 was READY on 2izdk2cu9. Route 51518949555, performance 51518949573 and design 51518949479 (700 passed, 2 skipped, 67 navigation) succeeded. Reviewed the native 200% capture from artifact 17740866620. Local and CI rendered the same late UTC timestamp on different dates, so both fixtures now use Europe/Zurich and check the local day. Application date interpretation stays unchanged.

- The two directories share status, action, loading, paging and recovery controls. Website pages keep their builder and the website.manage gate. Server checks use current tenant and effective actor. No new permission, grant, migration, navigation entry or write handler. During impersonation the directory no longer shows the operator's delete control. Session/tenant mismatch fails closed. Only the old manager endpoint without directory mode retains the original larger projection.
- Four of ten additional cases failed on STAGE, including the actor and tenant regressions. All 23 access tests plus the combined Chromium test passed locally. Verified all widths above including four row controls at 320 px, bottom pager by keyboard, correct builder URL on the next page, duplicate row rejection and recovery. Pages also checked with 2× CSS at 640 and 768 px. The full-browser test covers both at native 200% zoom.
- In the isolated Chromium fixture, Archiviert measured 2.48:1 before the correction. Both badge components now use the secondary text token at full opacity with a dashed border for archived records. All five sampled statuses pass 4.5:1 in both light and dark for News and light for Pages. Full theme integration and third-party tenant overrides remain unverified.
- Discard the preliminary News performance comparison because deletion controls differed. Repeated synthetic React mount to forced layout, identical admin controls on both versions, 127 available records, 100 vs 25 rendered, warmed browser, 32 measurements per variant and width in alternating order. These are component timings in milliseconds, excluding Next shell, auth, database and network.

| Route | 320 p75 | 1440 p75 | 3440 p75 |
| --- | ---: | ---: | ---: |
| News | 39.6 → 14.9 | 42.4 → 17.0 | 46.1 → 17.7 |
| Pages | 42.0 → 19.6 | 44.6 → 20.7 | 51.1 → 20.9 |

Pages remains unverified across all eight dimensions before and after. Require exact-head CI, authorized two-tenant review including real dialog focus, reader, editor and deletion roles, plus signed-in before/after latency. No write against a preview or real data.
