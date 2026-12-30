# CR080 · Notification Centre — STAGE evaluation release

Date: 30 December 2026. Owner approved the STAGE-only evaluation exception after exact functional/security checks; no PROD promotion, no FCA operational alias change, and no full 9.5/10 or native acceptance.

- Candidate: [58a3f06](https://github.com/Clipse078/sportclubevo-webapp/commit/58a3f06a20ea6c9b502ff79e9bb816b7e622f60e), exact previous STAGE `7a80c3dced2c2305df4cb23db5886fd5e249c20e`.
- [PR #1221](https://github.com/Clipse078/sportclubevo-webapp/pull/1221) merged to STAGE: `295faa927c93cf62e6fd34af11fb91c1bcdb3461`.
- [Integrated QA](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52757484322) passed. Build/typecheck, migrated focused tests, actual signed-in workflow desktop/mobile, all applicable independent governance workflows green. Authenticated artifact [18244578376](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52757484322/artifacts/18244578376); inspected 1440 and 390 assignment controls, direct account settings entry. Synthetic records only.
- Vercel [deployment](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/CaQegZ5t81H4ptEtQitRo2ap4vGU) `dpl_CaQegZ5t81H4ptEtQitRo2ap4vGU`: BUILDING at initial evidence checkpoint; stable alias/runtime acceptance is recorded separately after READY. No live claim yet.

## Migration evidence

The isolated stage project/branch/database was positively identified (same prior documented stage mapping, explicit stage tenant marker), separate from production. 374 successful canonical migration records, zero active unfinished, no prior schema presence for these three. Two historic rolled-back attempts from an older migration were retained untouched. The exact tracked files were applied in a single guarded transaction: fixed search path, lock/statement timeout, ledger lock, stage marker/count/checksum and absent-column preconditions, same-club task backfill, FK/index and ledger postconditions. No grants or provider activation. Local rehearsal on synthetic data demonstrated 377 rows, same-club matching task backfill, foreign task excluded, transaction replay rejected.

| Migration | SHA-256 |
|---|---|
| 20261230113500_notification_inbox_snooze | `cd404da7c3d7aa92620122b483c4f874543713615a0f9e1504a6e4ded5928e51` |
| 20261230120500_notification_task_visibility | `8d499b6fe186e3befaefda3cad02bf07d365731fa58fe6f6dd036e75b6b4bfff` |
| 20261230130000_requirement_change_notice_scope | `d45d7faba8bbfc2b2ab715d232726188b72a4cf7a970c8b5d992f65308efbcee` |

Transaction completed: **377 successful migration records, 0 unfinished**. Independent readback verified each of the three names and exact checksum. Database changes are additive; previous application remains compatible. Do not remove columns or replay a completed migration if an app rollback is needed.

## Performance evidence (lab only)

5 cold server processes and 5 fresh browser contexts per device; 30 warm interactions/reopens. Browser caching enabled in both runs; no external providers. Baseline write benchmark fails actual persisted read intent; candidate persisted read/unread passes. Benchmark results are not field INP or hosted cold-function evidence.

| p75 measure | Baseline desktop | Candidate desktop | Baseline constrained phone | Candidate constrained phone |
|---|---:|---:|---:|---:|
| Cold server LCP ms | 2328 | 3444 | 4728 | 6076 |
| Fresh browser LCP ms | 464 | 504 | 2376 | 2732 |
| Warm reopen LCP ms | 100 | 428 | 488 | 584 |
| Warm transfer bytes | 23285 | 22613 | 23281 | 22614 |
| Unread filter ms | 58.57 | 87.50 | 212.03 | 253.29 |
| Badge API roundtrip ms | 10.81 | 27.14 | 15.08 | 30.81 |
| CLS | 0 | 0 | 0 | 0 |

Some common metrics are slower; independent 9.5/10 not achieved or established. Previous cache-disabled baseline cold constrained LCP 6084ms versus other runner 5376ms, showing runtime variation; candidate 6076ms on current comparison. Do not assert no performance regression or claim score pass. Warm LCP remains below 1s; no known critical functional/security failure on exact CI. Explicit owner STAGE-only evaluation, not quality acceptance. Native inbox/push, grouping/digests, quiet hours and remaining notification family audit stay open. No new service/provider or PROD deployment.

A further follow-up code object `d26a6a140b67c047d1cd5a7f01320fe2218e42d0` was prepared for immediate save feedback, confirmed account settings and linear bulk preferences lookup (23 scoped tests plus strict TypeScript); **not in the merged release**. It must be rebased/verified separately, after live STAGE checks.

## Live verification — 30 December, approximately 14:40 CET

Vercel READY; stable stage.sportclubevo.com alias, /api/health HTTP 200 ok, /api/health/diag exact merge 295faa927c93cf62e6fd34af11fb91c1bcdb3461 ref STAGE, identity PASS; separate expected database host, invitation DRY_RUN, /api/notifications/summary?view=badge HTTP 401 unauthenticated; dashboard/notifications login guard. Actual authenticated live smoke unavailable without signed-in session; exact isolated signed-in QA passed. PROD branch and operational FCA alias remain on 37713ee237691d704203c840f2fc1fa5850a32bf.

**STAGE live evaluation: verified.** No full acceptance claim or PROD promotion.
