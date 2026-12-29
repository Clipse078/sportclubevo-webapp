# CR074 · Removing the final Workspace grant

29 December 2026 · Draft against STAGE 37713ee

## Decision and scope

An empty explicit policy grants no access to ordinary Workspace readers, including users with a broad Workspace management permission. This also applies to folders and documents below that policy. An explicit rule on a descendant cannot override the restriction. Moving a resource from no permitted paths to a readable location counts as widening access.

An inherited root and an actual organisation rule keep their existing behaviour. The existing same-club canonical administrator can restore a rule. No additional permissions are issued. No rows, files, stored references, upload controls or native API contracts change. Existing empty explicit policies may therefore hide previously visible items. Before release identify affected folders and documents and confirm administrator recovery.

## Local evidence

- Three access checks failed on the base revision. A fourth failure appeared when testing moves after changing the resolver. All five regression cases now pass, including restoring a rule and preserving ordinary inherited access.
- `vitest run lib/workspace/access/__tests__ lib/workspace/__tests__ --maxWorkers=2` passed 937 checks across 62 suites. One seeded database check skipped in the unseeded run.
- A separate disposable PGlite rehearsal ran 179 migrations before the first Workspace 08 migration, seeded two synthetic clubs using `scripts/w08-08-seed-pre-upgrade-fixtures.ts` and completed all 371 migrations. All eight tests in `w08-08-acceptance.test.ts` passed with the fixture manifest, including the previously skipped check. The current version, legacy provider and storage URL, exact task and requirement references, tenant separation and scan rows were verified.
- A local integration copy with #1179 used removal of the sole personal grant. All three picker tests passed. The goal download was denied after revocation, no further storage read occurred and the reference remained. Storage and strategic session boundaries were simulated.
- Scoped TypeScript and ESLint passed. The resolver uses the existing in-memory graph and adds no database queries.

## Release checks

Keep this draft separate until the role review, full build, signed-in STAGE checks and owner release decision. Verify real web and native clients, including cached results, direct links, move previews and restoration. No hosted migration was run.
