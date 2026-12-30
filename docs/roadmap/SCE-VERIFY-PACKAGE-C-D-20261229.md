# Packages C/D · Teams, memberships and finance checkpoint — 29 December 2026

**HOLD; not release acceptance.** Starting exact integrated commit cba0ebfe1. Continue dependency-ordered checks and implementation without competing branches/deployments. Three more CRs advance to local automated passes: 22/82 have local documented automated evidence, 60 remain other implementation/verification HOLD; all 82 final acceptance HOLD.

## Actual source and evidence

- The existing cockpit shell/navigation/overview and role-aware tab source was verified (CR015). Existing independent effective membership periods, inclusive end date/renewal/overlap, category rules and person membership UI were verified (CR040). Existing self-service empty-catalogue setup, explicit intent, audit/rollback, exact tenant authority and repeat rejection were verified (CR042). No duplicated implementation or role adjustment. These are local passes, not UI/UX or performance acceptance.
- CR039/041: finance aggregate preview now scopes its mounted state to the exact tenant, discards abandoned scope display and synchronously deduplicates option, saved-mapping and calculation requests. Existing tenant/contact authorization, explicit family checking, aggregate-only result, stable tariff ID and configuration not altered. Mounted regression explicitly dispatches user-intent toggle, verifies one request, negative scope and stale result. No invoice, payer, amount, charge, grant, fee or data migration is added.
- Reviewed CR041 target image: actual full payer select, family amount/discount, individual reconciliation and completion action are not delivered by the aggregate preview. Keep those explicitly open; no fabricated payment responsibility or invoice issues.
- Additional exact verification for team settings, sport profile, audience, registration, rollover route, documents, competition/programme, membership directory, legacy reconciliation and tariff links. These remain partial as specified in the CR ledger.
- A/B fixture duplicate keys removed; strict scoped TypeScript including all changed runtime/fixtures and finance preview passed. All final affected-file ESLint checks pass without suppression; affected schedule rerun 24/24, finance mounted rerun 4/4. Full repository compiler/lint and complete integrated build remain separate gates.

## Test results

[Latest result per file](SCE-VERIFY-PACKAGE-C-D-20261229.json): **687 passed, 0 failed, 7 skipped across 47 distinct test files**. Initial concurrent run of 43 files: 623 passes, three database setup hook timeouts (30 unexecuted tests) plus seven explicit skips. All three timed-out suites rerun serially with unchanged original timeouts and passed 30/30: membership setup (6), tariff-link schema and actual additive migration (5), tariff preview and family access (19); no weakening of tests. Second group of four files ran 32 passes and one mounted toggle failure; corrected rerun passed 4/4 including a new abandoned-tenant case. Seven rollover DB cases remain skipped because their dedicated loopback database precondition is not established; never supply hosted credentials. No claim of full DB parity or concurrent serializable proof from PGlite. No additional hosted services.

Combined with previous A/B selected latest results: **1,427 passing, 0 failed, 10 skipped across 97 distinct files**; not the entire repository. Previous evidence before this turn is not counted here.

| Area | Local status |
|---|---|
| CR015, CR040, CR042 | LOCAL_AUTOMATION_PASS; actual role/device/concurrency/performance and full acceptance remain open. |
| CR016, 018–020, 023–025, 028–030, 032 | LOCAL_PARTIAL_EVIDENCE; see exact missing criteria in ledger. |
| CR038, 039, 041, 043 | LOCAL_PARTIAL_EVIDENCE; target family payer/amounts and per-person import reconciliation remain incomplete. |

No signed-in browser executable or real device QA was available. Do not infer 9.5/10 from tests or target-file presence. All 82 final acceptance gates must pass before STAGE. PROD untouched. No new paid runner, service, hosted mutation or deployment; persistent goal service retry still unavailable. Prioritize remaining functional gaps in C/D and P0 security before E/F/G, then integrated H.
