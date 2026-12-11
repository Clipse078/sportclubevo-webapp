# Fussballschule development log

## 2026-12-11 · Intake and cohort visibility

- Base: verified GitHub STAGE `f9ab75c7b57241ebcacedc237d49a97d541d68a0` (PR #1033). Work branch: `codex/fca-fussballschule-intake`.
- Reuses the public tenant registration endpoint and existing staff inbox. Adds a dedicated registration type, server-owned cohort label and a nullable unique tenant intake key for retry protection. The migration is additive.
- Sponsoring preview comparisons identified Prisma schema as the shared surface. This branch adds its own migration and avoids the shared communications and notification changes.
- Next slice: staff offers, confirmations and roster. Website integration must keep the UUID stable across retries and deduplicate acknowledgement delivery if email is added.
- Local verification: 28 tests passed across six Vitest suites, including the API tenant guard, cohort validation and a simulated database uniqueness race. Prisma schema validation and diff check passed. Changed-file ESLint reported zero errors and 16 existing unused-import warnings.
- Pending: full TypeScript check and migration execution on a disposable database. Local Prisma Client generation did not finish on Node 26 or 24 and was stopped. No shared migration, deployment, Preview or manual sign-off was performed.

## 2026-12-11 · Release checks

- Prisma Client 7.7.0 generated from the feature schema. The feature migration passed against a disposable PostgreSQL database instantiated from the full Prisma schema at verified STAGE. The check covered preservation of legacy rows, same-tenant uniqueness and reuse of the same key by another tenant.
- A clean replay of the historical STAGE migration chain stopped at migration 20260518130000 because the baseline lacks WorkflowDomain at that point. The full STAGE schema snapshot was used for the migration check.
- Broader registration test run: 183 passed, 4 failed and 3 unhandled mock rejections. The four page failures and all three waiting-list rejections reproduced on the verified STAGE archive.
- The Vercel Preview uses the shared STAGE database. Manual intake UAT requires the pending migration via the guarded STAGE procedure in docs/deployment/stage-preview-migration-runbook.md. Shared schema and data were not changed by this check.
- Focused strict TypeScript passed with the generated client and project declarations after consolidating a duplicate API contract property. The separate TypeScript 5.9 API contract check and all 28 focused tests passed. Whole-repository TypeScript did not finish locally.

## Summer pilot revision

Shifted the eight-session pilot to July–September 2027. Keeping the 10:00 Saturday start gives a 10:00–11:30 slot. The intake accepts summer-2027-saturday, and previously saved spring entries keep their existing inbox label. There is no database migration for this change. The website retains its disabled public launch flag.
