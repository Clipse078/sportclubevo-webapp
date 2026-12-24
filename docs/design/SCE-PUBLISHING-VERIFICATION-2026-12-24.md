# Publishing overview · 24 December 2026, 01:13 Zurich

[Independent draft #1126](https://github.com/Clipse078/sportclubevo-webapp/pull/1126) on STAGE `7a6c65175624370598c9ccf93dc23d1599df5ec8`. Before this change, `06fb9b808f45f78a613cefd0c350ca60d8b0f932` had three successful runs and [matching READY preview](https://sportclubevo-webapp-stage-e9tuwi692-mds-projects-462da62c.vercel.app). The protected overview GET served application login. No live writes or release.

## /dashboard/website/publishing and GET /api/publishing/overview

The old type parser uppercased lowercase filters and fell back to ALL. The old query excluded view-only sources, computed totals from a truncated merge and did not order ties. The first 100 items were the only reachable page. 12 of 13 new API tests failed at baseline. The browser fixture also found 100 reader edit links with synthetic records.

The page and overview use the effective session actor, live permissions and active tenant membership. Published-only projections require explicit news.view or website.view on the relevant source, hide editorial details and editor links, and count only published rows. Management retains the existing per-type write policy. Existing API mutation checks, navigation, membership and permission assignments are unchanged. No new destination or permission. Review actual tenant and existing role behaviour before release.

The new list uses a 25-item cursor window ordered by change time, news before pages on ties and descending database ID within a source. A cursor only narrows a freshly authorized query. At most 26 records per included source per UI request, plus scoped grouped counts. The legacy mixed-source offset path still materializes a prefix. Data can change between pages. Refresh from page one for a fresh view. Slower cancelled requests cannot replace current results. A failed mutation reports uncertainty and re-reads without repeating the action.

## Evidence and outstanding work

- 16 local API/query cases passed with synthetic auth, rights, tenant, DB and Next response doubles. Included 266 in-scope records, tied timestamps, two foreign records, mixed rights, inactive membership, revoked grants, wrong tenant input, malformed pagination and prior offset support.
- One local Chromium fixture passed against the actual component, isolated Tailwind and stubbed framework, icons and fetch. Reader, news manager and website manager, stale response, loading error recovery, empty result, alert after simulated failed action, keyboard focus, 44 px paging, reduced motion, forced colours and all eight widths from 320 to 5120. Reviewed scoped screenshots at 320 and 1180. At 320 the first title moved from below 700 px to under 590 px. CSS zoom 2× at 768 only. No real write or network.
- Performance budget under 200 ms for a synthetic filter interaction and no material regression. Same isolated headless Chromium, 390×800, reader, 233 synthetic records, network stubbed. Median click through Playwright result detection across ten changes after two warmups was 110.1 ms before and 66.3 ms after. Mounted rows fell from 100 to 25. This includes test overhead and excludes API and database latency. No field INP claim.
- Baseline and revised scores unverified. Native zoom, actual signed-in layouts, real role and tenant isolation, database performance, API p95, CLS, INP, LCP and full contrast matrix remain open. The independent task has no release authority. See the next handoff for the exact result SHA.

## Preview correction · 01:58 Zurich

All four GitHub workflows passed for `ebd5d1b27e85bc1cc2a39592b0b0a5ff8130bf44`, but Vercel failed with TS2339 in PublishingCenter at lines 527 and 531. The API returned nextCursor while the shared response type omitted it. Declare the nullable continuation and readOnly flag, check the GET payload against the same response type, and assert valid intermediate tokens plus explicit null at the end of the 266-row traversal. No change to query cost, controls or access.

Re-ran the 16 isolated API/query tests and the Chromium interaction suite. All passed. A new exact-head Vercel build and signed-in acceptance remain separate gates.
