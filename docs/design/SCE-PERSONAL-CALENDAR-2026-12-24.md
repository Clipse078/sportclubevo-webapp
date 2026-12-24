# Personal calendar and programme · independent verification · 24 December 2026

Draft from STAGE `7a6c65175624370598c9ccf93dc23d1599df5ec8`. No release. The shared route register and communication work stay untouched.

| Route | Baseline / revised | Change and evidence |
| --- | --- | --- |
| /dashboard/mein-programm | U / U | Active view only. Keep calendar source, month and activity/team filters across view changes. Selected teams remain visible when collapsed. Stale IDs are removable without disclosing their values. The task-only view omits sport controls. Test the task return day, manager menu, current assignee, denied tasks and invitation guard. |
| /dashboard/kalender | U / U | Keep Termine in its canonical redirect, normalize invalid months using the tenant time zone and reject a mismatched session before data access. Recovery link for unavailable task scope. |

U means the eight-factor visual rubric is unverified. No score or release acceptance. Both paths keep effective identity and live rights. During impersonation id is normally already the effective account, actorUserId records the operator. Denied task access never broadens to tenant or managed tasks. No invitation response, grant, mail or business write. Only fixtures were changed during tests.

## Checks

- Seven failing route cases against the previous implementation. Revised local run 23 passed across four files, including both URL suites. Real server functions and task projection query construction, with synthetic authentication, tenant, permissions, database, programme loader, month grid and shell dependencies.
- Isolated Chromium with compiled components and Tailwind utilities at 320/390/768/1180/1600/2560/3440/5120, plus 2x CSS at 640/768/1180. Checked no overflow, 44px target height, tab and arrow keys, Enter/Space, touch, selected team outside the collapsed range, duplicate IDs, stale filter removal, empty and 28-team choices, 90-character word, endpoint text contrast on sample light tokens, dark gradient removal, forced colors and reduced motion. Reviewed 320 capture. CI runs native tab zoom with synthetic HTML. Full signed-in shell, actual tenant themes and deployed interaction/performance still outstanding.
- Alternating isolated page calls, 20 warmups then 80 samples per version, p75 ms for tasks 1.63 → 1.43, programme calendar 1.50 → 1.28, combined 0.65 → 0.59, list 0.36 → 0.13. No network or database latency measured. Programme calls fall from 2 to 1 for a calendar with sport, 1 to 0 for tasks only, where team queries also fall from 1 to 0. List remains one load. No claim about production speed.

## Prior independent previews

- [#1132](https://github.com/Clipse078/sportclubevo-webapp/pull/1132) `86ccf00b3811cd9c8ff4e51e6e2b42895e4bdec4` READY 45uhqkw56. All three checks passed. Planner reached login.
- [#1133](https://github.com/Clipse078/sportclubevo-webapp/pull/1133) `df80f7eefeefc46dd0d3c6916773787d6dded08b` READY jgsk5m7jq. Performance 51519775208, route 51519775258, design 51519775184 passed (710 passed, 2 skipped, 67 navigation). Reviewed native zoom. News and Pages reached login. Extra identity-mismatch tests are defensive. Effective account permissions still apply when id matches effectiveUserId.
- [#1134](https://github.com/Clipse078/sportclubevo-webapp/pull/1134) `5d300f4f05abca459d8bd05e8b69d28c821c4f8e` READY d1w0p4u85. Performance 51521222061, route 51521222115, design 51521222139 passed (698 passed, 2 skipped, 67 navigation). Reviewed native 200% capture in artifact 17741243013. Native select clips exceptionally long team names, full card label wraps. Signed-in review pending.

Recheck actual heads, CI and Vercel deployment metadata before further review. Keep all drafts separate. No merge, release or promotion.