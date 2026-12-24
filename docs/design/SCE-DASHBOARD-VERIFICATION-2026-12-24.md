# Dashboard programme · 24 December 2026, 01:16 Zurich

[Independent draft #1125](https://github.com/Clipse078/sportclubevo-webapp/pull/1125). Parent `decd8cf583e82afb2424badab2287de0bcd8702b` had two successful workflows, a [matching READY preview](https://sportclubevo-webapp-stage-n8xr6hwm6-mds-projects-462da62c.vercel.app) and application login on GET /dashboard.

## /dashboard and shared programme feed

The standalone selected day suppressed its visible heading and its accessible list name. Baseline Chromium found zero lists with the expected day name. Preserve the date label for assistive technologies and give the standalone calendar link a wrapping, focusable target at least 44 px tall. No permissions, server queries, filters, data or routes changed.

One persisted real Chromium fixture passed at 320, 390, 768, 1180, 1600, 2560, 3440 and 5120 CSS px with and without a task panel. Synthetic 1,001 items, exactly five mounted in the dashboard preview, one highlighted row, correct date labels, stable calendar month, full width without tasks, keyboard focus and 44 px target. Empty and unsupported states and the separate single-day view tested. At 768 CSS zoom 2× had no page overflow. The test uses real preview limiting, group markup, workspace shell, routing helper and Tailwind subset. Activity row content, navigation component and translations are doubles. No network. Unsupported is a presentation state, not a role/tenant authorization test.

No new requests or rows. Signed-in shell, native 200% zoom, tenant/role checks, field/lab route latency and full contrast matrix still open. Baseline and revised scores unverified. No release.
