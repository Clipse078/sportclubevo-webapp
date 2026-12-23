# SportClubEvo · independent redesign handoff · 23 December 2026

Scope is draft review only. No releases or live business writes. #1113–1116 and the communication engine remain with the owning chat. Treat this as a supplement to the owner's route register. Re-read heads and deployment state before relying on this snapshot.

## Browser evidence

GitHub design-job logs confirm the focused Chromium cases actually ran on #1117–1122. Teams covered search, channel preservation and 44 px rows. Membership covered status, pagination and row height. Finance retained recipient selection through paging and filtering. Roles checked assignment dates and navigation. Tasks preserved search, view, deadline and anchor. The #1118 CI case used 320 only. A local Chrome replay of that head's RegistrationResults and synthetic 65-row case checked focus and visibility after Enter on rows 31 and 61 across all eight widths.

Local width matrix in CSS px was 320, 390, 768, 1180, 1600, 2560, 3440 and 5120. Local tests used synthetic component fixtures, utility CSS and test doubles for shell or services. No signed-in visual acceptance or runtime authorization claim.

| Draft | Change and verification |
| --- | --- |
| #1123 Events | Season counts, denied entry, actor, scoped create/import and tenant change. Six Vitest cases passed locally and in CI. Authorization dependencies mocked. |
| #1124 Match preparation | Chevron Enter/Space, 44 px minimum height, zero reduced-motion transition and long details. Integrated card and readiness review open. |
| #1125 Dashboard | Programme spans available width when tasks absent. Day headings and list names checked in paired and single layouts. |
| #1126 Publishing | Reader, news-only and website controls checked. Fixed reader refresh overflow at 320 under 2× CSS zoom. Verify actual content workflow and API scopes. |
| #1127 Material demo | Matched location header and cells at 1180. Native detail disclosure and column alignment across eight widths. Demo data only. |
| #1128 Meetings | 28 repeated titles, long locations, labelled groups and 0 vs 28 edit links in reader vs manager render. |
| #1129 Matchcenter | Keyboard scope, manager loss, pending locks and filtered payload. Synthetic A/B → B/C sent only B to a local stub. Browser network blocked. |

#1125–1128 had no document overflow at 1× and 2× CSS zoom in the final scoped fixtures. Native browser zoom remains outstanding. Copper White token contrast on white / surface-2 was 5.65 / 5.40 for copper, 7.13 / 6.81 for success, 6.47 / 6.18 for danger and 6.70 / 6.41 for info. Check actual badge backgrounds, gradients and tenant overrides separately.

## Remaining gates

- Preview GETs returned an application login form. Use authorized isolated test sessions for reader/manager/admin checks, inactive membership, cross-tenant denial, billing eligibility, locked controls and original branding. Do not load the documentation hub against live data as it can initialize a default space.
- Repeat keyboard and native zoom in full layouts, including empty, loading, error and dense states. Check reduced motion throughout. Capture approved before/after screenshots and compare API/query budgets and latency. No score assigned.
- Keep all 237 visual entries in scope until individually accepted. Do not count a shared component as acceptance of every host. Continue other planning, publishing, administration and club workspaces while preserving ownership boundaries.
- Confirm exact SHA against Vercel metadata. A successful GitHub status can represent an ignored build. Use the repository preview marker for intended builds.

## Exact-head evidence · 22h session (Zurich)

| PR | Commit | Successful / reported | Vercel | Anonymous route probe |
| --- | --- | --- | --- | --- |
| [#1117](https://github.com/Clipse078/sportclubevo-webapp/pull/1117) | `9839447a13bb2487f392ee3ed66db757c55732d3` | 4 / 4 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1117/checks) | [READY](https://sportclubevo-webapp-stage-905yk2lsz-mds-projects-462da62c.vercel.app) | `/dashboard/persons` → login |
| [#1118](https://github.com/Clipse078/sportclubevo-webapp/pull/1118) | `869145a9d3870c68e94ba8f4b60a49f71b445542` | 4 / 4 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1118/checks) | [READY](https://sportclubevo-webapp-stage-anoyse0ry-mds-projects-462da62c.vercel.app) | `/tenant/fc-allschwil/cockpit/registrations/warteliste` → login |
| [#1119](https://github.com/Clipse078/sportclubevo-webapp/pull/1119) | `c53a668c16a4e85de1e9518e9887b06eded870db` | 4 / 4 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1119/checks) | [READY](https://sportclubevo-webapp-stage-l42va6r9e-mds-projects-462da62c.vercel.app) | `/dashboard/mitglieder` → login |
| [#1120](https://github.com/Clipse078/sportclubevo-webapp/pull/1120) | `5961c10c1dfd3b035e0a3ade96e2f3c67ed659d6` | 3 / 3 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1120/checks) | [READY](https://sportclubevo-webapp-stage-5obmv1txq-mds-projects-462da62c.vercel.app) | `/dashboard/finance/invoices` → login |
| [#1121](https://github.com/Clipse078/sportclubevo-webapp/pull/1121) | `37466fb7dd7073155663307d535e1e1611205ff7` | 4 / 4 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1121/checks) | [READY](https://sportclubevo-webapp-stage-4b9tw3974-mds-projects-462da62c.vercel.app) | `/dashboard/administration/roles` → login |
| [#1122](https://github.com/Clipse078/sportclubevo-webapp/pull/1122) | `22b3313c43d21fa45d56e2716fb0c0f4d07ffd88` | 4 / 4 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1122/checks) | [READY](https://sportclubevo-webapp-stage-dh66rh53w-mds-projects-462da62c.vercel.app) | `/dashboard/aufgaben` → login |
| [#1123](https://github.com/Clipse078/sportclubevo-webapp/pull/1123) | `ed90afe5420693a57c7405e5ef3b67ca02129dbc` | 3 / 3 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1123/checks) | [READY](https://sportclubevo-webapp-stage-kz13f73rl-mds-projects-462da62c.vercel.app) | `/dashboard/events` → login |
| [#1124](https://github.com/Clipse078/sportclubevo-webapp/pull/1124) | `1b74dd8234a42a941d383981e1747714117c2fc5` | 2 / 2 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1124/checks) | [READY](https://sportclubevo-webapp-stage-p5zqqnojz-mds-projects-462da62c.vercel.app) | `/dashboard/events` → login |
| [#1125](https://github.com/Clipse078/sportclubevo-webapp/pull/1125) | `decd8cf583e82afb2424badab2287de0bcd8702b` | 2 / 2 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1125/checks) | [READY](https://sportclubevo-webapp-stage-n8xr6hwm6-mds-projects-462da62c.vercel.app) | `/dashboard` → login |
| [#1126](https://github.com/Clipse078/sportclubevo-webapp/pull/1126) | `06fb9b808f45f78a613cefd0c350ca60d8b0f932` | 3 / 3 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1126/checks) | [READY](https://sportclubevo-webapp-stage-e9tuwi692-mds-projects-462da62c.vercel.app) | `/dashboard/website/publishing` → login |
| [#1127](https://github.com/Clipse078/sportclubevo-webapp/pull/1127) | `7101252163cf8d6be51305ce96ff145b9240f7e3` | 3 / 3 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1127/checks) | [READY](https://sportclubevo-webapp-stage-hlq0bap84-mds-projects-462da62c.vercel.app) | `/vereinsleitung/material` → login |
| [#1128](https://github.com/Clipse078/sportclubevo-webapp/pull/1128) | `ade988656581f84c474140c005f2ba987a49c977` | 2 / 2 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1128/checks) | [READY](https://sportclubevo-webapp-stage-dxjjv9d46-mds-projects-462da62c.vercel.app) | `/vereinsleitung/meetings` → login |
| [#1129](https://github.com/Clipse078/sportclubevo-webapp/pull/1129) | `ade078a7f39cb104775f5bb1b283360bed65eba3` | 2 / 2 · [checks](https://github.com/Clipse078/sportclubevo-webapp/pull/1129/checks) | [READY](https://sportclubevo-webapp-stage-hc4zoa52w-mds-projects-462da62c.vercel.app) | `/dashboard/matchcenter` → login |

The registration slug was a probe path only. #1124 used the Events entry as a sign-in probe. No rendered match disclosure was inferred from that response.
