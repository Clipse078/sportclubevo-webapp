# Separate migration and permission authority · 24 December 2026

## Incident prevention

Baseline STAGE `7a6c65175624370598c9ccf93dc23d1599df5ec8`. Sponsoring stack #1113–#1115; communication #1116 at `2e24cd0f0ba24bc810783dbdd38c153bd9ef3af1`. Read-only recheck at 07:27 CET on the documented STAGE endpoint. 20 discovered Club Admin roles, 158 expected catalog keys, 80 missing pairs: exactly 20 each of `consent.link.issue`, `consent.media.view`, `consent.evidence.verify`, `consent.template.approve`. All five finance publication keys exist. This is potential authorization expansion, not evidence of unauthorized access. The prior automatic hook set all three reconciliation calls to write mode and ran after every successful Prisma command, including deployments with no pending migrations.

The sponsor-only pending SQL adds nullable infoboardVisible and non-null websiteVisible (false default). It does not declare role grants. The production gate remains independent. No live migration, permission changes, business writes, email, seeds, or promotions performed.

## Candidate behavior

The canonical guarded runner invokes exactly the Prisma command and retains existing intent, runtime classification, operational/Acceptance checks, independent PROD approval, direct connection behavior, and nonzero/terminated exit propagation. No automatic post-deploy reconciliation. Retire the old script so accidental direct invocation fails without a database connection. Keep the existing explicit role editor and reviewed permissions workflows. Do not change previously authorized assignments. Review any actual migration SQL touching authorization as its own approval scope.

No new dependencies, schema changes or permission definitions introduced by this corrective PR. Runbook and runtime contract updated, dedicated CI guard added.

## Verification

- Local regression: baseline 4 failing, 26 passing, confirming the unsafe second subprocess. Candidate 31/31 tests pass in 4 suites (local Vitest, real runner + environment policy, Prisma process mocked, unused password helper substituted with throwing stub). Explicit STAGE, approved PROD, isolated Acceptance, Preview rejection, unapproved PROD rejection, failure and termination, old sync flags, old script direct invocation.
- Disposable PostgreSQL-compatible PGlite fixture executed the actual sponsor migration SQL from #1116. 20 synthetic roles, 158 permissions, 3,080 assignments, 80 intentionally absent consent grants and 500 sponsors. All assignment and sponsor checksums unchanged, all 500 newly added channel fields had expected defaults. SQL execution 2.36 ms locally, not real server latency. The runner unit test independently proves no extra process was spawned. CI and a real reviewed database migration are still required.
- Read-only STAGE access snapshot (counts only) at 07:31 CET: Role 149, Permission 168, RolePermission 3,619, UserRole 71, UserPermissionOverride 5, TenantMembership 58, SponsorOrganisation 44. RolePermission pair digest `8c83184c0c2047fe9cfc7ccbb8cfecec`. Sponsor migration absent. Six full authorization-row digests captured separately; re-snapshot immediately before and after actual release rather than assuming they remain stationary during concurrent operations.

## Release checklist

1. Verify exact candidate CI and independently reviewed diff. Resolve any concurrent branch changes without overwriting work.
2. Verify designated database and backup/restore readiness. Confirm the release revision and complete pending migration list (no unreviewed permission/data changes).
3. Only use the repository-approved runner from the approved fixed revision. Record before/after permission and membership snapshots, schema and sponsor row counts. No role reconcile or seed.
4. Verify signed-in sponsor manager/reader/admin behavior, real route performance, attachments and external communication security separately. Do not activate sending. No production approval implied by this fix.
5. If all required gates and explicit release scope are approved, carry the exact verified implementation through STAGE and PROD. Otherwise remain pending.

## Role simplification follow-up

A product-level simplification may reduce pilot role presets while preserving tenant isolation, separate consent and administration authority, existing assignments, and the underlying authorization checks. Review roles and dependencies before any changes. Role cleanup is a separate work item and cannot be performed by the migration runner.
