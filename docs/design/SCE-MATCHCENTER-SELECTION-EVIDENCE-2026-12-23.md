# Independent design handoff · Matchcenter · 23:37 CET, 23 December 2026

Draft #1129 only, parent `ade078a7f39cb104775f5bb1b283360bed65eba3`. No changes to #1113–1116 or their documentation; no STAGE/PROD promotion, no actual records/permissions/mail/billing. This supplements the independent handoff `bd7b6ad93511f6a182aaae5e2e53333e39981516` and the owner route register. Before next edit re-read actual heads.

## Exact independent PR refresh

At 23:35 all 13 draft heads unchanged, 40/40 reported workflows successful and Vercel READY on all 13 matching meta.githubCommitSha. Earlier full anonymous route probes reached application login only; no actual signed-in acceptance or score.

| PR | Exact head | Workflow runs | Exact deployment |
|---|---|---|---|
| [#1117](https://github.com/Clipse078/sportclubevo-webapp/pull/1117) | `9839447a13bb2487f392ee3ed66db757c55732d3` | 51428872473, 51428872446, 51428872523, 51428872439 (all successful) | [READY](https://sportclubevo-webapp-stage-905yk2lsz-mds-projects-462da62c.vercel.app) |
| [#1118](https://github.com/Clipse078/sportclubevo-webapp/pull/1118) | `869145a9d3870c68e94ba8f4b60a49f71b445542` | 51430291275, 51430291058, 51430291350, 51430291066 (all successful) | [READY](https://sportclubevo-webapp-stage-anoyse0ry-mds-projects-462da62c.vercel.app) |
| [#1119](https://github.com/Clipse078/sportclubevo-webapp/pull/1119) | `c53a668c16a4e85de1e9518e9887b06eded870db` | 51431699863, 51431699951, 51431700041, 51431699899 (all successful) | [READY](https://sportclubevo-webapp-stage-l42va6r9e-mds-projects-462da62c.vercel.app) |
| [#1120](https://github.com/Clipse078/sportclubevo-webapp/pull/1120) | `5961c10c1dfd3b035e0a3ade96e2f3c67ed659d6` | 51433754637, 51433754585, 51433754565 (all successful) | [READY](https://sportclubevo-webapp-stage-5obmv1txq-mds-projects-462da62c.vercel.app) |
| [#1121](https://github.com/Clipse078/sportclubevo-webapp/pull/1121) | `37466fb7dd7073155663307d535e1e1611205ff7` | 51432556097, 51432556154, 51432556092, 51432556063 (all successful) | [READY](https://sportclubevo-webapp-stage-4b9tw3974-mds-projects-462da62c.vercel.app) |
| [#1122](https://github.com/Clipse078/sportclubevo-webapp/pull/1122) | `22b3313c43d21fa45d56e2716fb0c0f4d07ffd88` | 51436209312, 51436209146, 51436209585, 51436209168 (all successful) | [READY](https://sportclubevo-webapp-stage-dh66rh53w-mds-projects-462da62c.vercel.app) |
| [#1123](https://github.com/Clipse078/sportclubevo-webapp/pull/1123) | `ed90afe5420693a57c7405e5ef3b67ca02129dbc` | 51442844457, 51442844489, 51442844436 (all successful) | [READY](https://sportclubevo-webapp-stage-kz13f73rl-mds-projects-462da62c.vercel.app) |
| [#1124](https://github.com/Clipse078/sportclubevo-webapp/pull/1124) | `1b74dd8234a42a941d383981e1747714117c2fc5` | 51440802604, 51440802663 (all successful) | [READY](https://sportclubevo-webapp-stage-p5zqqnojz-mds-projects-462da62c.vercel.app) |
| [#1125](https://github.com/Clipse078/sportclubevo-webapp/pull/1125) | `decd8cf583e82afb2424badab2287de0bcd8702b` | 51441215728, 51441215676 (all successful) | [READY](https://sportclubevo-webapp-stage-n8xr6hwm6-mds-projects-462da62c.vercel.app) |
| [#1126](https://github.com/Clipse078/sportclubevo-webapp/pull/1126) | `06fb9b808f45f78a613cefd0c350ca60d8b0f932` | 51441807752, 51441807703, 51441807698 (all successful) | [READY](https://sportclubevo-webapp-stage-e9tuwi692-mds-projects-462da62c.vercel.app) |
| [#1127](https://github.com/Clipse078/sportclubevo-webapp/pull/1127) | `7101252163cf8d6be51305ce96ff145b9240f7e3` | 51441907426, 51441907342, 51441907370 (all successful) | [READY](https://sportclubevo-webapp-stage-hlq0bap84-mds-projects-462da62c.vercel.app) |
| [#1128](https://github.com/Clipse078/sportclubevo-webapp/pull/1128) | `ade988656581f84c474140c005f2ba987a49c977` | 51442202693, 51442202775 (all successful) | [READY](https://sportclubevo-webapp-stage-dxjjv9d46-mds-projects-462da62c.vercel.app) |
| [#1129](https://github.com/Clipse078/sportclubevo-webapp/pull/1129) | `ade078a7f39cb104775f5bb1b283360bed65eba3` | 51443308065, 51443308145 (all successful) | [READY](https://sportclubevo-webapp-stage-hc4zoa52w-mds-projects-462da62c.vercel.app) |

## Regression corrected

On `/dashboard/matchcenter` the earlier #1129 correctly constrained the write payload to visible IDs, but filtered-out selections could reappear when the old filter was restored. Scope IDs now memoized and deduplicated; selected rows that leave scope are pruned. Manager → reader clears selection and exits selection mode; restoring access cannot rearm old drafts. Empty scope disables selection. Existing pending locks and explicit visible-only confirmation remain. The same backend tenant-write and permission rules remain unchanged. Invalid non-object JSON (null, array, number, string, bool) now gives 400 without write or cache revalidation. No new route or permissions.

## Evidence

30 exact-source local tests passed (29 mocked endpoint cases including the five new malformed inputs, 1 real Chromium component test). Fixture imports actual list/row, shims presentation, shell, toast/router, CSS subset and API; network blocked. At 320/390/768/1180/1600/2560/3440/5120 CSS px, no document overflow and batch targets >=44px. CSS 2× zoom at 768 only, not native browser zoom; keyboard Enter, reader transition and restoration, empty results and pending disabled controls. Synthetic A/B → B/C → A/B confirms A is unselected when returning. Mocked write after A/B→B/C emits exactly B, not A or C. Full CI suite now includes committed regression fixtures (new head pending). No live data. No actual route latency measured; test timings are not UX/INP or real route performance. Native zoom, full integrated actual role/tenant checks, tenant colors, signed-in responsive/visual comparison, performance budgets and remaining 237-route register verification still pending. No 9.5 claim. Keep all releases out of this independent workstream.
