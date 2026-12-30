# CR003 — Private strategy, goal and task document references

Status: **HOLD / scoped implementation checkpoint**. Candidate based on STAGE `909eadbe0028c045d3abf51404c3564bd411ec28`. PROD `37713ee237691d704203c840f2fc1fa5850a32bf` untouched. No deployment, new paid infrastructure, or migration.

The goal path already verifies exact-version positive malware scan, business access and Workspace ACL. Strategy and task references previously used the ordinary Workspace link, whose delivery enforcement can be legacy permissive. This change adds the same positive-clean requirement to their respective search, exact version selection, presentation and dedicated parent-bound content download, without changing the general Workspace policy. It is additive to the web API and reuses existing storage and malware gate. Exact historical clean versions remain available even if a later version is pending. Non-clean or unauthorized links have a generic unavailable presentation; the pinned record is preserved. Download requires a current exact own-account active membership, current business visibility, current Workspace ACL and a positive clean verdict at delivery. Response is private/no-store, attachment-only, nosniff. Do not use a reference ID as an authorization credential.

## Verification

- `lib/workspace/__tests__/cr003-private-reference-parity-db.test.ts`: 3 passed against disposable PGlite with actual checked-in migration SQL, real Prisma and ACL/role resolution, actual strategy/task link services, parent-bound HTTP handlers and a fake storage provider. The suite verifies clean historical selection, pending and unscanned rejection, unrelated/foreign parent and query tampering, no storage calls when blocked, scan revocation, ACL revocation, membership deactivation, and retention of existing references. No live data, external storage or scanner invocation.
- 70 passed in five existing focused files: task document service, AUFGABEN-06D acceptance, Workspace document access, strategy document session, and goal document route.
- `components/admin/club-development/__tests__/CR003PrivateReferenceLinks.test.tsx`: 2 passed in jsdom. Confirms both components' scoped download target, generic restricted label, 44 px link target class, and absence of link when parent ID is unknown. jsdom does not measure layout.
- Scoped TypeScript and ESLint passed; route inventory/governance reports zero blockers and zero tracked debt.
- Existing visual target: [development details](../design/targets/CR006/development-details-v1.webp), as mapped by the target manifest.

## Remaining release gates

1. Reconcile with the other CR branches, especially ancestor archive and target document changes; rerun integration, full build and all required checks on the exact combined candidate.
2. The picker/mutation membership parity checkpoint below addresses the local web boundaries. Verify role changes, concurrent revocation, lifecycle locks, render entry points and complete native contract coverage on the combined candidate.
3. Compare signed-in desktop and mobile strategy/goal/task views with the repository target (actual responsive layout, keyboard navigation, touch, contrast, loading/errors, empty state and long document names).
4. Validate real authorized test references, actual scan lifecycle and revoked permissions end-to-end in STAGE only using existing resources. No new provider, paid subscription or production changes.
5. Reassess quality with measured accessibility, security, performance and acceptance results. No 9.5/10 rating or CR closure is claimed from the current scoped tests.

## Follow-up — exact own-account membership at every private reference command

The previous checkpoint protected strategy and task downloads, but strategy search and versions, goal reads and downloads, and task server actions still accepted some substituted or stale session membership states. All three hierarchy paths now resolve the precise live membership from the authenticated own-account session, reject actor/tenant mismatch and impersonation, recheck membership before metadata disclosure or storage delivery, and recheck the session membership in the actual link/unlink transaction. Goal delivery reuses the same attachment-only helper. The strategy editor's picker requires the existing `targets.manage` right; read-only links retain their existing visibility/Workspace gates. Task unlink retains the existing business edit rule and never deletes the Workspace file. No new rights, route, database migration or paid service.

### Evidence and role review

- Six new goal/strategy route assertions reproduced the old gap. After correction, 25 route cases passed.
- Final regression: 78 passed in six files (goal/strategy routes, task document service, AUFGABEN-06D acceptance, Workspace access and mounted synthetic UI); 6 passed in the expanded disposable migrated-database suite (84 distinct checks). Actual task actions and strategic handlers run with real Prisma, current membership, role and Workspace authorization; strategic session context and storage are synthetic. Includes a separate transaction-level stale-membership case and authorized unlink without file deletion.
- Access matrix: own active manager + existing business/Workspace capability retains link/picker rights; permitted reader retains private reads, not strategy picker; guest/missing membership/inactive membership/foreign membership/substituted actor denied; no automatic role grants, platform admin still requires the object's exact club membership, no impersonated private document commands. Embedded strategy/task display entry points remain subject to combined candidate role and render review; no claim of native device acceptance.
- This follow-up changes authorization/response behavior, not layout or navigation. The existing approved CR003 visual target remains authoritative; actual signed-in responsive QA for the CR is still required. Preserve existing public/ordinary Workspace behavior.
- Performance budget: linked-record reads remain bounded and exact; add a constant indexed membership predicate before disclosure, at most one additional transaction membership probe for session-bound writes. No per-row membership scan, extra storage roundtrip or hosted dependency. Disposable tests use a single protocol stream; they do not establish concurrent production latency. Cold/warm p75, realistic concurrency, query measurements and signed-in UI checks remain unverified against `909eadbe`. No provisional numeric 9.5 score.

**Release status: HOLD** — prior draft's route, design-system and performance CI succeeded; full feature build and integration skipped. All exact combined candidate and STAGE gates remain open. PROD and STAGE release refs unchanged. No new native route, storage provider or paid infrastructure.
