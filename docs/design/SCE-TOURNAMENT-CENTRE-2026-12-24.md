# Tournament Centre · 24 December 2026

Independent STAGE base `7a6c65175624370598c9ccf93dc23d1599df5ec8`. No release or shared branch changes.

## /dashboard/tournamentcenter

Baseline U, revised U on all eight rubric dimensions pending signed-in acceptance. This draft leaves edit, publication, match details and data writes alone.

- Before the changes, six server/URL checks failed. A stale manager token reached the creation-menu loader, while newly effective management rights could be missing from the UI. A mismatched active tenant reached list loading. Repeated scope caused a trim exception. An unavailable team silently broadened results and ascending archive order was lost on URL round trip.
- Keep the live any-permission gate. Use its request-scoped effective permissions for optional creation UI. Resolve an explicit team against current active tenant options before loading tournaments. This adds a dependency for valid team links. Unfiltered requests still load independent data concurrently. Unknown teams receive a recovery action and no tournament list. Normalize repeated parameters consistently to the first value. Keep compact mode and sorting on reset. Switching away from upcoming removes the action state.
- Baseline Chromium recorded two navigations for search followed immediately by status change. The draft combines them, cancels delayed searches on reset, history and unmount, and protects a newer draft from late search responses. Keep active team names readable above rows, show matching counts, expose hidden month/action filters and provide a keyboard jump to the same filter rail on narrow screens.
- The synthetic first pass exposed a small weekly planner link. Enlarged it and retested. No change to shared switch or locked control behaviour.

## Verification limits

23 local tests passed including existing navigation and workspace suites. Real permission resolution with stubbed session, rights, team, service and composer boundaries. Chromium runs real list derivation, navigation, switches, rail and toolbar with fixture tokens, utility CSS and synthetic 32-row/empty data. Row details, month widget, shell, router and creation actions are stubs. Tested 320, 390, 768, 1180, 1600, 2560, 3440, 5120 and 2x CSS at 640, 768, 1180, keyboard focus, status change, team, reader, manager, no overflow, reduced motion and gradient fallbacks. Native tab zoom runs separately in CI. Full theme contrast and deployed route performance remain open.

After a control-only run measured 9.1 → 9.5 ms, removed unnecessary date formatter construction and deferred operational row work until after simple filters. A paired baseline/revised run measured 13.5 → 2.7 ms p75 over 50 alternating filtered renders after 20 warmups per build in isolated Chromium, including forced layout. Synthetic timings vary. No real request timing inferred. One formatter keyed by time zone, no cached records. Tested zone changes across year and DST boundaries.

## Prior independent handoff

[Calendar draft #1135](https://github.com/Clipse078/sportclubevo-webapp/pull/1135) `dfcb1d121b5b4c337e8e5d5ea33534aecd1aa536`, Vercel READY 8vi366ly9, route 51522690081, performance 51522689990, design 51522690135 passed. Design 698 passed, 2 skipped, navigation 67 passed. Reviewed native tab zoom capture from artifact 17742353811. Signed-in checks pending for both calendar paths. No promotion.