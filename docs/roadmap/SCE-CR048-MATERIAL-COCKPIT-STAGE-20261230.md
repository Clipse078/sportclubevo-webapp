# CR048 – team Material cockpit STAGE release

- Original CRs live: **35/83** (48 remain).
- PR [#1228](https://github.com/Clipse078/sportclubevo-webapp/pull/1228), exact head `77df4b295da31baf011fc27f8bee610ef649c5f7`, merge `bdd6bdf4706ba6e4f84e902f940f5143e93ebecd`.
- Vercel deployment `dpl_CCJn9rmu8vV6SMTnd37XuFzdiora`, [STAGE](https://stage.sportclubevo.com).
- [Exact QA workflow](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52842650108) / [browser screenshots](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52842650108/artifacts/18279288102).

## Actual feature
Dedicated Material tab plus mobile section picker; selected team before projection, current stock, due dates, per-season and unassigned filter, audited scoped CSV, existing issue/return/handover actions. No broader grants.

## Exact QA
30 Dec 2026 22:29 CET: exact head 77df4b295da31baf011fc27f8bee610ef649c5f7, workflow 52842650108 SUCCESS, 109/109 focused and 49/49 route governance tests (no skips), exact integrated build/typecheck, migration/performance, standalone route and design system PASS. Signed-in Chromium and migrated disposable PostgreSQL verified season-specific issue, mixed return, rollover, persisted revisions, two-account scoped approval, dedicated team stock + season totals, actual scoped CSV, unknown team/season and restricted issue/report/cockpit denial, hidden Material tab, keyboard focus, 1440/390. Screenshot artifact 18279288102 generated; no independent screenshot review.

## Live smoke
30 Dec 2026 22:38 CET: Vercel READY dpl_CCJn9rmu8vV6SMTnd37XuFzdiora; stage.sportclubevo.com resolves to exact STAGE merge bdd6bdf4706ba6e4f84e902f940f5143e93ebecd; /api/health 200 OK; /api/health/diag 200 branch/SHA exact, runtime identity PASS, isolated DB fingerprint f2b339b5eb5271d1, invitation DRY_RUN. Unauthorized dedicated route resolves to application login without stock. No hosted signed-in session used; exact isolated authenticated QA passed. FCA operational alias unchanged dpl_GzN91VcCt4JfRaoKHPQbJFzZY6of and GitHub PROD unchanged at 37713ee237691d704203c840f2fc1fa5850a32bf.

## Evaluation limitations
Independent 9.5/10, full visual target parity/manual screenshot review, broader native/trainer device acceptance remain open. No new trainer permissions granted; Material only available to own-account users with existing active Material and tenant-wide teams rights. Current outstanding stock only, no historical stock snapshots. STAGE evaluation only, PROD untouched.

Existing Vercel preview preflight finance external distribution warning remains fail-closed; not a CR048 release blocker. No protection change or new paid service.
