# Planning handoff · 23 December 2026

Base STAGE 7a6c6517. Preview only. No grants, writes to business records or releases. Score unverified.

Local Chrome with synthetic React fixture, limited Tailwind utilities and a stubbed shell. No document overflow at 320, 390, 768, 1180, 1600, 2560, 3440 and 5120. Repeat with the real shell, 200% zoom, keyboard traversal, semantic contrast, tenant branding and authenticated isolated role fixtures. Performance budget is no additional database queries and no interaction regression. Verify with traces before acceptance.

/dashboard/events · 1b55d39b. Synthetic permission doubles denied empty and import-only overview access. Reader saw no action links, reader with import saw two, manager saw six. Checked selected-season count against one out-of-season match fixture (other category). Verify live effective user and tenant cache isolation, inactive membership and API denials separately. No destination gate changes.

## 24 December 2026 · 02:33 CET · [#1123](https://github.com/Clipse078/sportclubevo-webapp/pull/1123)

Parent `ed90afe5420693a57c7405e5ef3b67ca02129dbc` passed runs 51442844436, 51442844457, 51442844489 and had a matching READY preview. The Events path returned the login form. Current draft replaces eager retrieval of all scoped event fields with one grouped query in parallel with the existing season query. Same tenant and related team scope. The selected season now shows total events and included vacation periods. One authorized import action remains. No new route, permission, grant or write path.

- 13 local checks passed. Nine persisted page cases cover reader, importer, tenant and platform manager, effective actor, tenant change, rejected gate, season selection, unknown key, missing seasons and holidays. Two existing query tests passed. Persisted headless Chromium test exercised both reader and manager at 320, 390, 768, 1180, 1600, 2560, 3440 and 5120 px. Measured links at least 44 px tall, no document overflow with long names, source badge text contrast at least 4.5 to 1, keyboard focus in forced colors, reduced motion and 2× CSS zoom at 768. Locally reviewed 320 and 1180 screenshots. Real season component, partial styles, stubbed page shell, icons and authorization.
- Local PGlite comparison on 12,000 synthetic rows across two tenants, including missing seasons and mismatched teams. Two warmups then 12 paired, alternating samples with a reduced SQL model. Confirmed every group against full rows. 9,231 rows → 20 groups, 2,974,247 → 933 JSON bytes, median 154.7 → 6.3 ms, max 214.7 → 8.5 ms. No additional DB request. This is a query model only. No remote database, browser latency or field metrics inferred.
- Recheck exact child CI and deployment. Pending full signed-in shell, native browser zoom, all contrast combinations, real authorization, ORM query traces and route performance. Both ratings unverified. No release.

### Theme correction · 24 December

Parent `f8de8636e98b57944fab71f2698fee1ff7df735f` passed design 51483497220, route 51483497284 and performance 51483497262. The [matching deployment](https://sportclubevo-webapp-stage-n8467lca3-mds-projects-462da62c.vercel.app/dashboard/events) was READY. GET reached application login. The first fixture targeted the legacy light selector. The follow-up targets the actual Copper White root and tests icon gradients on white, absent in dark and forced colors. Local 10/10 passed. Recheck child deployment and CI before review.
