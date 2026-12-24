# Material inventory demo · 24 December 2026, 02:03 Zurich

[Draft #1127](https://github.com/Clipse078/sportclubevo-webapp/pull/1127) from STAGE `7a6c65175624370598c9ccf93dc23d1599df5ec8`. Previous head `7101252163cf8d6be51305ce96ff145b9240f7e3` passed three workflows and had a matching READY preview. GET /vereinsleitung/material returned application login. This page remains a read-only demo with 12 synthetic records.

## Changes and evidence

- Removed the unavailable create action and repeated development notices. The demo notice stays visible. Compact shared summary cards give the table more space. Mobile status starts alongside the item name. No new requests, destinations, persistence, assignment, grant or navigation changes.
- Nine access cases through the existing layout, workspace and management checks with isolated identity, membership, permissions and persistence doubles. Covered both manager grants, effective actor, inactive membership, missing tenant/session, foreign tenant, viewer, non-board and club admin with and without permission.
- Persisted Chromium fixture. Actual page, Badge and DashboardKpiCard, Tailwind subset, mocked page frame and domain artwork. Local class-variance helper double. Checked 320/390/768/1180/1600/2560/3440/5120 px, column alignment, no horizontal clipping, Enter/Space, forced-colors focus, reduced motion and 2× CSS zoom at 768. Local screenshots reviewed at 320 and 1180. Table starts at y=1037 → 483 at 320 px and y=419 → 269 at 1180 px. One synthetic disclosure click through layout per compact width took 0.7–2.0 ms before and 0.9–3.9 ms after. Below 100 ms local feedback budget. No INP conclusion.
- Both scores unverified. Pending full authenticated shell, real role/tenant and native browser zoom acceptance, complete semantic contrast and production-like performance measurements. No release.

## Separate Publishing handoff

[Draft #1126](https://github.com/Clipse078/sportclubevo-webapp/pull/1126) fixed the Vercel-only TS2339 regression on `ebd5d1b27e85bc1cc2a39592b0b0a5ff8130bf44`. Replacement `9b43e282d5d06518c957c73630d1a6181b8c23b4` passed runs 51478073930, 51478074007, 51478073947 and 51478073967. Matching [Vercel deployment](https://sportclubevo-webapp-stage-af6zilh0c-mds-projects-462da62c.vercel.app/dashboard/website/publishing) READY. GET returned application login, no signed-in acceptance.
