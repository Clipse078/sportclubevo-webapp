# CR036/037/040/042/044 — STAGE evaluation release

30 Dec 2026, 18:25 CET. PR #1224: exact candidate `3fcdf97d031eab81da1dd2463640a1edbb97f3d5`; STAGE squash merge `04ce1400670b29662ec01f5e874a6e9dcb780e7e`; Vercel deployment `dpl_EvV9dE44i8LKXn53WoQejy7yTVey`.

## Delivered

- Searchable tenant catalogue, scoped usage counts, explicit archive and restore, accessible hex/palette and contrast.
- Dated organisation and exact team suggestions with explicit adoption and independent categories; renewal preserves prior records, inclusive overlap prevention and strict calendar date parsing.
- Editable self-service starter set and duplicate/colour validation; safe concurrent PostgreSQL transaction conflict (409) across membership mutations, catalogue and team defaults.

## Exact QA

144/144 focused tests; exact integrated build/typecheck/governance/migration/performance/lifecycle PASS; real disposable PostgreSQL authenticated desktop and mobile workflows passed incl setup, rename/archive/restore, explicit team/org dated defaults, date edit, renewal, independent periods, concurrent conflicting write 201/409, role/tenant isolation. No PROD or external service mutations.

[Exact CI run](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52799909903) and [signed-in screenshot artifact](https://github.com/Clipse078/sportclubevo-webapp/actions/runs/52799909903/artifacts/18261572287). Earlier isolated run caught 201/500 concurrent write; successful exact revision proves 201/409 instead, with no duplicate and safe message.

## Live verification

30 Dec 2026 18:25 CET: Vercel READY and stage.sportclubevo.com resolved to exact merge 04ce1400670b29662ec01f5e874a6e9dcb780e7e; /api/health HTTP 200 OK; /api/health/diag HTTP 200 exact STAGE commit, identity PASS, expected isolated DB fingerprint f2b339b5eb5271d1, invitation DRY_RUN. Browser requested /dashboard/org-units?view=mitgliedschaftstypen and correctly redirected to app sign-in; no live authenticated session, but exact isolated desktop/mobile authenticated functional/security workflows passed. FC Allschwil PROD alias unchanged at 37713ee237691d704203c840f2fc1fa5850a32bf.

## Evaluation exception and remaining gaps

Michael agreed to proceed with STAGE only after functional/security gates passed. Independent 9.5/10 not verified; no claim of exact full visual targets or formal acceptance. PROD untouched.

- CR036: Full target catalogue visual differences including tariff context; independent 9.5/10 and alternate-theme quality not independently verified.
- CR037: Effective date organisation and exact team default suggestion, override and explicit acceptance passed; full target creation-settings/IA and independently assessed 9.5/10 remain open.
- CR040: Actual UI editing, renewal, independent categories and concurrent overlap denial (201/409) passed; full cross-module financial/tariff integration and independent quality rating remain open.
- CR042: Actual tenant self-service setup, repeat rejection, catalogue lifecycle and role/tenant denial passed; initial setup two-request concurrency separately evidenced by scoped service tests, not explicitly raced in signed-in workflow. Full target design and independent quality remain open.
- CR044: Actual custom hex palette with computed profile color and both responsive widths passed; exhaustive directory/theme contrast behavior and independent 9.5/10 remain open.

Original ledger: 27/83 live (26 evaluation, 1 accepted/live). All others retain their existing status.
