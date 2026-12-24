# Independent redesign · meeting-list regression · 23 December 2026

Scope #1128 only; no sponsor/communication branch edits, live writes, permission changes, mail, billing, merges or promotion. Parent `ade988656581f84c474140c005f2ba987a49c977` was green in 2/2 reported workflows with exact READY preview and earlier application login-only GET. Not authenticated acceptance.

Added persistent actual Chromium fixture for the real grouped and direct meeting list plus tenant date/time and location formatting, grouping, visibility badge and row styling. Navigation shell, domain icon and purely visual status/review badges are synthetic seams, Tailwind subset and isolated CSS variables (no full application shell). All 8 widths 320/390/768/1180/1600/2560/3440/5120. 28 repeated meeting titles across 4 groups, long location, unique date/time-aware open labels, manager 28 edits / reader zero, 44px min targets, keyboard Enter opens exact detail/edit without navigation to live site, 200% CSS zoom at 768 (not native browser zoom), 28-row direct list content visibility and last row keyboard navigation, empty state and no network. 1 local Chromium case passed. Add to CI. Existing data filtering and role gates unchanged; fixture toggles display prop, does not prove server authorization. Actual signed-in route, native zoom, contrast of every status background, baseline/candidate performance and role/tenant matrix pending. No 9.5 claim.

## Refreshed independent exact heads · 23:52 CET

All 13 drafts open on unchanged STAGE base, all 44 reported CI workflows successful and exact preview READY before this test commit. Earlier GET probes only login; do not infer current signed-in state.

| PR | SHA | CI | exact deployment |
|---|---|---|---|
| #1117 | `9839447a13bb2487f392ee3ed66db757c55732d3` | 4/4 | [READY](https://sportclubevo-webapp-stage-905yk2lsz-mds-projects-462da62c.vercel.app) |
| #1118 | `869145a9d3870c68e94ba8f4b60a49f71b445542` | 4/4 | [READY](https://sportclubevo-webapp-stage-anoyse0ry-mds-projects-462da62c.vercel.app) |
| #1119 | `c53a668c16a4e85de1e9518e9887b06eded870db` | 4/4 | [READY](https://sportclubevo-webapp-stage-l42va6r9e-mds-projects-462da62c.vercel.app) |
| #1120 | `5961c10c1dfd3b035e0a3ade96e2f3c67ed659d6` | 3/3 | [READY](https://sportclubevo-webapp-stage-5obmv1txq-mds-projects-462da62c.vercel.app) |
| #1121 | `37466fb7dd7073155663307d535e1e1611205ff7` | 4/4 | [READY](https://sportclubevo-webapp-stage-4b9tw3974-mds-projects-462da62c.vercel.app) |
| #1122 | `22b3313c43d21fa45d56e2716fb0c0f4d07ffd88` | 4/4 | [READY](https://sportclubevo-webapp-stage-dh66rh53w-mds-projects-462da62c.vercel.app) |
| #1123 | `ed90afe5420693a57c7405e5ef3b67ca02129dbc` | 3/3 | [READY](https://sportclubevo-webapp-stage-kz13f73rl-mds-projects-462da62c.vercel.app) |
| #1124 | `b109aff69915708648b1934b0b5dd4430e0aa379` | 4/4 | [READY](https://sportclubevo-webapp-stage-i3wr9gjb0-mds-projects-462da62c.vercel.app) |
| #1125 | `decd8cf583e82afb2424badab2287de0bcd8702b` | 2/2 | [READY](https://sportclubevo-webapp-stage-n8xr6hwm6-mds-projects-462da62c.vercel.app) |
| #1126 | `06fb9b808f45f78a613cefd0c350ca60d8b0f932` | 3/3 | [READY](https://sportclubevo-webapp-stage-e9tuwi692-mds-projects-462da62c.vercel.app) |
| #1127 | `7101252163cf8d6be51305ce96ff145b9240f7e3` | 3/3 | [READY](https://sportclubevo-webapp-stage-hlq0bap84-mds-projects-462da62c.vercel.app) |
| #1128 | `ade988656581f84c474140c005f2ba987a49c977` | 2/2 | [READY](https://sportclubevo-webapp-stage-dxjjv9d46-mds-projects-462da62c.vercel.app) |
| #1129 | `c9409bf6193ae5e055e43a521add759706c30729` | 4/4 | [READY](https://sportclubevo-webapp-stage-rn0ypk08r-mds-projects-462da62c.vercel.app) |

Next: persist dashboard/publishing/material tests, authorized isolated UAT if available; continue remaining non-communication routes independently. No changes to owner register.
