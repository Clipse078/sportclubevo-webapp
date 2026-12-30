# SCE integrated release execution · 29 December 2026

**HOLD — no STAGE or PROD deployment.** [Authoritative CR register](SCE-CHANGE-REQUEST-REGISTER.md) · [Machine-readable release ledger](SCE-RELEASE-EXECUTION-20261229.json) · [Versioned design targets](../design/targets/README.md) · [Per-CR evidence template](../design/targets/QA-EVIDENCE-TEMPLATE.md)

## One integration candidate, one roadmap

- Pinned baseline: STAGE source `909eadbe0028c045d3abf51404c3564bd411ec28`; PROD review baseline `37713ee237691d704203c840f2fc1fa5850a32bf`.
- Reconciled 36 open drafts as of this checkpoint: 21 source-equivalent three-way merges, four integrated source branches (#1208, #1184, #1179, #1182), four overlap reviews, two historical/register-only reviews, four separate holds and one excluded PROD review. Source equivalence does not close a CR. No originals deleted, closed or overwritten.
- The named consolidation branch has automatic Vercel deploys disabled through its exact branch-only config. STAGE and PROD are not changed. Keep cloud CI deferred until allowance and exact-candidate gates are ready.
- Prioritize the newest canonical implementation where drafts overlap. Compare one pinned tree, not time-of-day or number of commits. Do not duplicate code already in the candidate or overwrite newer lifecycle/permission tests.
- One named candidate branch and durable commits; no hourly rebuild of identical code. Original drafts remain available as evidence. A newly found change is added to the relevant package and the register, not a second competing release branch.

## Eight packages, 82 outstanding CRs

| Package | Scope | CRs | Dependency |
|---|---|---:|---|
| A | Tenant, document, team and publication safety | 6 | First |
| B | Club development, meetings, live tasks, notifications | 15 | A |
| C | Team/season/sport, roster and registration | 20 | A |
| D | People, membership, finance tariffs, family and person preview | 10 | A, C |
| E | Knowledge and global search | 8 | A |
| F | Material inventory and team custody | 12 | A, C |
| G | Team budgets and procurement | 10 | D, F |
| H | Web/native lifecycle | 1 | All other packages |

Every CR appears exactly once in the machine-readable ledger; related features share target images and QA journeys. Optional CRs are included, not silently dropped. CR004 is separately verified live. Counts and scope are derived from the ledger, not from draft counts.

## Execution loop

1. Inspect current candidate and design references; reconcile all source branches before editing. Use `node scripts/sce-release-reconcile.mjs --classify --base=origin/STAGE` after fetching desired source refs. No automatic merge or PR closure.
2. Work by dependency package. Fix real gaps, preserve existing permission paths, build reusable UI components/queries and use the target gallery. Scope commits and mobile-impact evidence by CR.
3. Run a shared integrated local regression pass per package; include exact changed tests plus adjacent permission, mobile, design-system and migration coverage. Isolated disposable DB only; no external tenant data. Cache dependency install and build locally, never schedule duplicate paid builds.
4. Retain actual results (revision, test name, pass/fail/skip, viewport, roles, screenshots, performance). Every impacted CR requires the evidence template; technical-only exemptions must be justified. Missing design/QA or blocked tests are HOLD, not green.
5. Run full strict build/typecheck, migration replay, comprehensive tenant isolation, race/revocation, authenticated desktop/mobile review and applicable native-device checks for the exact combined revision. Record scoring dimensions and measured outcomes; 9.5/10 is a target, not an unmeasured claim.
6. Deploy only once every acceptance gate is proven green, no additional spend, and isolated STAGE target verified. After deployment repeat authenticated smoke/access checks. PROD remains untouched; no activation of uploading/scanner, payments, external email or privacy collection.

Do not use the ledger to infer that a draft or CR is accepted. It intentionally records all 82 outstanding items as HOLD at this checkpoint.

## Preliminary integrated local verification

- One affected-suite run: 26 test files, 24 passing and 2 skipped; 248 test cases passed, 0 failed, 4 skipped. A disposable schema database exercised the task snapshot and publication/search/reference behavior. The skipped database and actual-browser tests are not green. This preliminary run started during branch overlap inspection; final acceptance must rerun against the frozen exact candidate.
- `node scripts/sce-release-reconcile.mjs`: pass (83 unique tracked requests, 82 HOLD, eight dependency packages).
- `node scripts/mobile-impact.cjs origin/STAGE`: pass; reported branding, membership, module-review, schedule.
- Full strict build/typecheck, full migration replay, overlap reviews, signed-in responsive QA and measured 9.5/10 sign-off are still outstanding.

## Package A active checkpoint · 29 December 2026

| CR | Current candidate progress | Remaining gate |
|---|---|---|
| CR003 | Consolidated exact-membership private reference delivery; migrated local parity evidenced | Signed-in role/scan/revocation, actual responsive and performance |
| CR021 | Seasonal channel and approved Infoboard source integrated | Effective signed-in/public/Infoboard settings and performance |
| CR026 | Roster/staff/relationship corrections already represented in STAGE source | Reconcile exact current role, roster and guardian authority; test real journeys |
| CR074 | Workspace explicit revocation/version scope plus private link checks | Complete actual file/page ACL, performance and browser acceptance |
| CR075 | [New guarded native club/work read foundation](SCE-CR075-NATIVE-WORK-READ-20261229.md), existing web team-season protection | Verified general guardian rights, native command integration, cross-role responsive and device acceptance |
| CR076 | Native privacy route on candidate, approved policy read disabled by default | Real club legal approval, exact isolated runtime config and device checks |

All remain HOLD. Package B user journeys and subsequent dependencies use the same candidate; do not launch another release branch or hosted deployment for an unverified slice.

Local checkpoint evidence: 13 real native route/database/client tests passed; 105 native offline client unit checks passed; route governance has zero blocking findings/debt. Broader Package A baseline: 127 tests passed; six suites failed during fixture setup timeouts, 201 tests skipped, one suite skipped. Run failed suites serially against isolated fixtures, separate from type checking and build. No acceptance, activation or hosted release inferred.

### Package A follow-up — serial database fixtures and confirmed own-player RSVP

- The six previously timed-out fixture suites reran serially: **199/199 tests passed, six suites green, 220.49s total** on the previous checkpoint (1f0e16e8; no assertions or timeouts weakened). The one separately skipped baseline suite and full frozen-candidate regression remain HOLD.
- `npm run test:package-a:db` now provides the reproducible serial suite including real native route tests. Run it separately from memory-heavy full TypeScript/build work; do not repeat completed suites for every small edit.
- CR075/077: shared own-player reply command candidate; existing native API contract, exact actor/tenant/team scope, effective date, strict live deadline, stale response version and audit transaction. A second independent switch is default off. [Technical checkpoint](SCE-CR075-NATIVE-WORK-READ-20261229.md). No grant, activation, migration, hosted deploy, or CR acceptance.

Follow-up checks: actual native route/database/client suite 17/17 passed; offline client 105/105 passed; scoped ESLint and route governance (zero blockers/debt) green. Full frozen-candidate strict build, combined acceptance, device and measured quality remain HOLD.

### Package A/B/H follow-up — confirmed shared assigned-task completion
- CR075/077 and CR083 additive native work task confirmation uses the canonical task status, transaction, audit and web-dashboard invalidation; exact own membership, permission, direct assignment and live organisation scope. Third independent default-off switch; no UI/provisioning/deployment, new grant or task-comment notification. Existing web flow unchanged.
- Actual native route/database/client integration test suite **21/21 passed**. [Technical scope and evidence](SCE-CR075-NATIVE-WORK-READ-20261229.md). All 82 acceptance items remain HOLD, including real concurrency, commands outside this narrow scope, general guardian authority, authenticated responsive/device QA and measured 9.5/10 quality.
- The actual fully migrated CR083 database suite **4/4 passed**, including the canonical live web count/urgency after native completion, single audit and invalidation callback. This is service-level read-on-refresh evidence, not active-tab/cross-device SLA acceptance.

## Verification-first batch · all 13 originally marked Verify now locally checked

[Per-CR evidence and exact suite map](SCE-VERIFY13-20261229.md). 88 suites, 475 distinct tests passed after targeted serial recovery (including real migrated membership/roster and real documentation access). Explicit `implementationVerification: LOCAL_AUTOMATION_PASS` on CR002/007/008/011/012/013/014/035/036/037/044/067/070, separate from `acceptance: HOLD`. These are component/unit/local database outcomes; do not present as 13 complete CRs or claim 9.5/10. Actual signed-in screens, remaining end-to-end cases, cold/warm load, integrated build and UAT outstanding. Next: grouped Vereinsentwicklung partial workflow (CR005/006/009/010/078/079), then the remaining package dependencies. No hosted changes.

### Subsequent partial module batch · Vereinsentwicklung
[Grouped evidence](SCE-VERIFY-PARTIAL-CLUB-20261229.md). CR010 parked-task status interaction fixed; existing goal/sprint/active status path validates exact returned task identity/state and redirects, no new role/backend. CR079 existing rich description implementation locally verified. 60/60 distinct tests across nine suites, including 31/31 targeted rerun of the three changed suites; selected verification and partial-reviewed statuses recorded separately. 15 CRs now have LOCAL_AUTOMATION_PASS, 67 other HOLD. CR005/006/009/078 remain partial with explicit gaps; all 82 final acceptance HOLD. No hosted changes or deployment.

### Packages A/B and selected D/E dependents · next checkpoint

[Evidence and limitations](SCE-VERIFY-PACKAGE-A-B-20261229.md) · [latest distinct test results](SCE-VERIFY-PACKAGE-A-B-20261229.json). CR021 public current-week authority and CR078 assignment scope fixed; three previously reported hierarchy lint findings addressed. CR003/021/076/078 advance to local automated passes. 740 passed / 0 failed / 3 explicitly skipped across 50 selected files, including migrated fixtures; 19 CRs have local automated passes, 63 other HOLD; all 82 acceptance HOLD. Continue by dependency with C and D, then E/F/G and H, respecting outstanding security/browser/device/build/performance gates; no STAGE/PROD actions or new paid resources.

### Package C/D · second larger local batch

[Selected evidence and remaining criteria](SCE-VERIFY-PACKAGE-C-D-20261229.md) · [latest test results](SCE-VERIFY-PACKAGE-C-D-20261229.json). CR015/040/042 advance to local automated passes. Finance CR039/041 preview scoped to tenant and duplicate requests prevented; actual payer/amount target stays partial. 687 passed / 0 failed / 7 explicit loopback skips across 47 files; 30/30 serial rerun after setup contention. Combined current run A/B + C/D: 1,427 passed, 10 skipped, 0 failures across 97 files. Scoped compiler and lint green. Local automation passes now 22, other outstanding 60; all 82 final acceptance HOLD. No hosting or PROD actions.

### Package A/C · isolated skipped-case recovery

[Reproduction, evidence and limitations](SCE-VERIFY-DISPOSABLE-SKIPS-20261229.md). Nine formerly skipped cases pass with opt-in actual migration replay: individual (2), bulk (5) and public roster privacy (2). Updated rolling selected-set tally: 1,436 passed, zero failures, one Chromium-dependent skip across the same 97 files. CR030 local automation green; 23 CRs now locally automated green, 59 other outstanding, all 82 final acceptance HOLD. No hosted or native app release actions.

### Packages F/G · stock reports and existing procurement foundations

[Scope, QA and limitations](SCE-VERIFY-PACKAGE-F-G-20261229.md) · [selected counts](SCE-VERIFY-PACKAGE-F-G-20261229.json). New bounded authorized CSV for current article balance and selected Team custody, using existing canonical ledger and live Material/Teams scope; no raw holder/private audit data. CR046/055 advance to local automation pass: 25 locally verified, 57 other outstanding, all 82 final acceptance HOLD. 150 distinct selected F/G cases passed across 20 files, no failures or selected skips; rollover privacy defaults type correction reran 2/2. Existing procurement foundation verified but actual reservation, funding persistence, purchasing journey and receipt matching remain. Actual browser gate missing, no 9.5 assertion, no STAGE/PROD or paid resource actions.

## Package E and actual Chromium recovery · 29 December 2026
[Selected Knowledge Workspace implementation and verification](SCE-VERIFY-PACKAGE-E-20261229.md) · [actual Chromium gate](SCE-CONSOLIDATED-BROWSER-QA-20261229.md). 26 CRs have local automation passes / 56 others, all 82 final acceptance HOLD. 189/189 selected cases (26 files), including fully migrated private discovery and mounted UI. Current-folder search/sort/filter, bounded tenant/user ACL favorites/recent, parent privacy, stale data and retry changes. Free existing public-repo GitHub standard runner completed 8 actual Chromium cases, zero skips, and full build/typecheck/native-client on previous proposed commit 897e25c0. Exact final rerun includes workspace browser and migration checks. No deployed authenticated/device QA, full 9.5 approval, STAGE/PROD or paid resource changes.

Follow-up CR071/074: root/child Documentation creation rejects hidden space and cross-space/inactive parents, atomic page+draft creation and duplicate submit prevention, private/no-store error responses and independently permitted parent/space label. 23/23 selected schema-only DB/tree/mounted cases. Original eight browser cases green again on 7e925cde but exact browser gate rejected missing sixth test due to Vitest extension, corrected to supported test naming with six confirmed discovered. Latest exact-head CI mandatory; counts remain 26/56 and 82 final HOLD.
