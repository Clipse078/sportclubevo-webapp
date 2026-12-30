# CR046/055 — STAGE release evidence

30 Dec 2026, 21:50 CET. [PR #1227](https://github.com/Clipse078/sportclubevo-webapp/pull/1227). Tested head `f3a3449601b185ba2245e7bc8fb732c143b24d8a`; STAGE merge `abffff42b1aedd4f1feb1cd77b59da00f79ec2bf`; Vercel deployment `dpl_FRLVghMnwEjBSu8PhebqVKD52tuC`.

## Implementation

- Current team inventory supports verified allocation season filtering and explicitly unassigned/invalid season allocations; no dates inferred as seasons.
- Current filtered stock totals and due-date quantities; authorized aggregate CSV with preparation audit and fresh own-account/tenant/team/material authority. Export excludes custodian details and allocation IDs, guards spreadsheet formulas. No new schema, entitlements or external service.
- 12 files, 169 additions and 22 deletions. CR048 cockpit still separate.

## Exact QA

[Workflow 52835410924](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52835410924): 94/94 focused in 13 files, no skips; 48 route tests; integrated typecheck/build; signed-in real app with disposable migrated PostgreSQL proved issue, mixed return, rollover, persisted revisions, two-account scoped approval, seasonal filter, actual CSV download, unknown-season and denied-role checks, desktop 1440/mobile 390 viewport. [Screenshot artifact](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52835410924/artifacts/18276520953) generated but not independently visually reviewed.

Migration 52835410990, performance safeguards 52835410849, route lifecycle 52835410891 and design-system governance 52835410813 all PASS (1989 passed, two pre-existing skips; 69 additional passed). Alternate branch-specific build workflows skipped; exact integrated build passed.

## Live verification

30 Dec 2026, 21:50 CET: Vercel READY, stage.sportclubevo.com independently resolved to exact STAGE merge abffff42b1aedd4f1feb1cd77b59da00f79ec2bf. /api/health HTTP 200 OK; /api/health/diag HTTP 200 exact STAGE branch/SHA, runtime identity PASS, isolated DB fingerprint f2b339b5eb5271d1, invite DRY_RUN. Protected Material route resolves to application login. No hosted authenticated session used; exact signed-in isolated browser QA passed. GitHub PROD and FCA operational alias unchanged at 37713ee237691d704203c840f2fc1fa5850a32bf.

## Remaining acceptance

Michael approved autonomous STAGE-only actual development and release of remaining CRs after applicable functional/security gates; prior STAGE evaluation exception pattern preserved with exact residual gaps. Independent 9.5/10 and actual full visual parity/manual screenshot review remain open; current outstanding stock by verified season, not historical stock snapshots. CR048 dedicated team cockpit and independent trainer/device acceptance remain separate. STAGE evaluation only, no final quality/PROD acceptance.

Original CR count 34/83 live including one pre-existing Live; 33 evaluation statuses. No additional paid service provisioned, actual deployment charges not independently checked. PROD untouched.
