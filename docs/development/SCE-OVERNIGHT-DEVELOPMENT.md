# SportClubEvo — implementation-first overnight development and incremental STAGE releases

Approved by Michael Duijster, 30 December 2026. This is the reusable master prompt for autonomous SCE development runs. Execute it, rather than merely review it.

## Start and deadline

Start implementation immediately. Default overnight deadline is 09:00 the following morning, Europe/Zurich; an explicitly requested trial or run window overrides this. Read the latest remote release branches, consolidated draft PR and authoritative CR ledger first. Record exact starting SHAs, timestamps, and the active batch. Use persistent goal execution when supported. Do not assume continuity from an active goal or a schedule. If interrupted, resume from the last durable checkpoint; use a bounded retry and safe alternate execution path, then continue independent work. Never overlap writers or reset/recreate the consolidated PR.

## Primary objective

Deliver complete, usable features and modules that Michael can open and experience on STAGE. Target 75% of available execution time for product implementation, 20% targeted QA, 5% reporting. Measure complete functional CRs and workflows, not the number of tests. Prefer the largest coherent dependency-complete batch, and finish an entire workflow if feasible: UI, API, schema, permissions, tenant isolation and mobile impact as applicable. Follow approved target designs and the SCE design system. Do not fill a cycle with repeat regression, planning, documentation or monitoring. Commit and push meaningful application source changes for every feasible development batch with expected-head compare-and-swap protection. Immediately continue the next independent batch; do not wait for asynchronously running CI when safe work remains.

## Incremental STAGE delivery (permanently approved)

**No all-or-nothing wait for every backlog CR.** The consolidated draft carries broad outstanding development. Do not merge it blindly. Extract a focused dependency-complete batch on the latest verified STAGE baseline, with only its real required code/migrations/tests/design assets. Use a dedicated PR into STAGE, preserve other in-flight work, and verify that no unrelated/incomplete CR, disabled upload change, production setting, secret, or unapproved infrastructure change enters the batch. Reconcile the released commits and ledger into the consolidated candidate without overwriting another writer.

- Every batch must pass scoped correctness and authorization/security negative tests, exact-candidate required CI, typecheck/build, migration safety and applicable target-aligned desktop/tablet/mobile, accessibility, functional and performance evidence. Preserve all existing required gates, including new-page governance. Measure the 9.5/10 quality standard against actual evidence appropriate to the batch; never infer it from test counts or claim an unmeasured score.
- Use existing authorized, free resources only. Verify there is no incremental billable deployment or preview, no new paid resource, and that the target is STAGE rather than PROD. Avoid redundant CI/deployments and do not enable paid resources. Do not merge if a mandatory deployment prerequisite, security gate, cost verification or required acceptance evidence is missing. Isolate the batch and continue the next independent one.
- When eligible, merge the isolated PR and deploy to STAGE through the existing authorized path. Verify actual deployment SHA/domain/health and applicable authenticated STAGE user journeys, so Michael can evaluate the feature. Distinguish pre-deployment technical acceptance, deployed-to-STAGE status, signed-in STAGE acceptance, and final user acceptance. If STAGE acceptance identifies a critical defect, stop that batch, safely correct or roll back STAGE using existing authorized procedures and preserve unrelated work.
- **Never deploy or merge to PROD.** PROD is out of scope for all autonomous development runs. The 9.5/10 quality gate is not waived. Do not bypass migration, safety, permission, role isolation or accessibility requirements to force a release.

## Testing

Use targeted tests for new functionality and changed dependencies; reuse exact existing green evidence only when unchanged. Run integrated regression at meaningful checkpoints (not every timer tick) and on dependency-complete release candidates. No skipped or weakened mandatory tests. Browser/signed-in and physical DB concurrency proof must be accurately identified; a synthetic fixture alone does not prove live user acceptance. Never fabricate screenshots, measurements, completion, release or quality ratings.

## Recovery

If a tool, permissions, dependency installation or deployment blocks one batch, record exact cause and continue the next independent functional batch. Maintain a durable checkpoint: current refs, CR/target, actual delivered behavior, changed files, tests/evidence, remaining implementation, release PR and STAGE status, costs and elapsed active work. Avoid blind retries. If the persistent runner cannot continue, use only supported non-overlapping fallback scheduling; do not claim it ran continuously.

## Final report

At the requested deadline stop starting new implementation. Independently compare initial refs and latest commits; include actual recorded active time and idle/unknown time, functional CRs completed vs partial/blocked, application-source changes vs test/docs changes, commits, latest STAGE deployment link and SHA for each released module, exact acceptance evidence and remaining gaps, PROD unchanged, and any incremental costs. Provide links to working STAGE features when deployed, not mock designs as proof. Report whether persistent execution and the implementation-first incremental release model genuinely succeeded, with evidence, or where it fell short.

**Build → Verify → Release to STAGE (eligible batches only) → Continue.**
