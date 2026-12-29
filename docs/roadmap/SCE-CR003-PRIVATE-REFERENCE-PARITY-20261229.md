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
2. Verify current own-account membership parity of pre-existing picker / mutation paths, role changes, lifecycle locks, and complete native contract coverage; the new download paths require exact live membership.
3. Compare signed-in desktop and mobile strategy/goal/task views with the repository target (actual responsive layout, keyboard navigation, touch, contrast, loading/errors, empty state and long document names).
4. Validate real authorized test references, actual scan lifecycle and revoked permissions end-to-end in STAGE only using existing resources. No new provider, paid subscription or production changes.
5. Reassess quality with measured accessibility, security, performance and acceptance results. No 9.5/10 rating or CR closure is claimed from the current scoped tests.
