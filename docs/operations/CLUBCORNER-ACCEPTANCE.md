# Clubcorner isolated acceptance execution

This adapter's write path is disabled by default. Generic CSV and other tenants retain their existing workflows. Production execution is always blocked by this acceptance policy.

## Binding

Use only a dedicated disposable Neon database on the feature preview. Prepare the pending Prisma migration there after confirming the isolated target. No source file or person data belongs in git.

Set server-only branch-scoped configuration:

- VERCEL_ENV must be preview (provided by the platform).
- VERCEL_GIT_COMMIT_REF must be feature/clubcorner-consent.
- SCE_CLUBCORNER_ACCEPTANCE_ENABLED must be true.
- SCE_CLUBCORNER_ACCEPTANCE_TARGET is a JSON object with tenantId, clubNumber, databaseHost and databaseName.
- databaseName must begin sce_clubcorner_acceptance_ and have only lowercase letters, digits and underscores after it.
- DATABASE_URL must use the exact bound Neon hostname and database name.

clubNumber is the separately verified Clubcorner source namespace. It is not the SFV API club ID and is never derived from tenant country. Bind only the dedicated synthetic acceptance tenant. Keep existing production/shared database connections out of this configuration.

No binding, infrastructure change or migration is made by the code itself. Infrastructure configuration is a separate step after CI passes.

## Review and execution

The ordinary preview remains read-only. The final action freshly requires member/person/contact/team and organisation permissions, rejects impersonation through the existing import authorization, and validates files/metadata again. It constructs the graph server-side. Review without a digest cannot create records. Confirmation requires the exact digest of the reviewed source/targets/actor/date and a final atomic recheck. An exact prior committed run can be recovered without duplicate writes.

This increment handles identity, memberships, explicit guardians and team/organisation assignments. Existing profile fields and conflicting status/primary relationships are preserved for review. Additional contact and address fields from the export are not synchronized yet; the confirmation screen states this scope. No users, permissions, invitations or public squads are created.

## Verification

The Clubcorner workflow uses only a disposable localhost PostgreSQL database. It exercises actual CSV parsing, graph construction, review, confirmed commit, replay, fresh permission denial and late-error rollback. It also runs public-action/confirmation UI tests and the expanded typecheck. Deployed synthetic UAT and measured quality/performance acceptance remain separate gates.
