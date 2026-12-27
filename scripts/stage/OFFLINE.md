# Offline checks for the club workflows

Run from a checkout with the development dependencies installed and Node 24. These opt-in tests use disposable, in-memory PostgreSQL via PGlite. They do not require a login, database connection, API keys, browser or deployment.

If PGlite 0.4.1 is already installed locally, point `NODE_PATH` at its parent `node_modules` directory. Otherwise provision it once outside the checkout. Only this optional install needs registry access.

```sh
scratch="$(mktemp -d)"
npm install --prefix "$scratch" --no-save --ignore-scripts --no-audit --no-fund @electric-sql/pglite@0.4.1
export NODE_PATH="$scratch/node_modules"
```

In a clean shell without application credentials, run both commands.

```sh
node --test scripts/stage/verify-org-hub-offline.mjs
node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs
```

## Coverage

- The Node suite creates an in-memory database with minimal synthetic dependencies, applies six migrations there and exercises the four fixture scripts. It checks wrong database, tenant, membership, scope, denied and ambiguous roles, duplicate IDs across clubs, replay after manual work, revision conflicts, approval rollback, file constraints and the read-only readiness query. The in-memory name `sce_acceptance` is needed to exercise the guard. No remote database is contacted.
- The Vitest suite runs the application's parameterised SQL against the same migration definitions. Test doubles supply sessions, directory lookups, framework redirects and the scanner response. The suites use separate databases. No file is sent to a service.
- **Cases** cover identical IDs across clubs, current readers, totals, correction access, a mid-read revocation, dated measures, a review, archive, reopening and conflicting writes.
- **Forms and inventory** cover versioned assignments, required fields, acknowledgement, corrections, rejection, resubmission, approval, partial return and a competing issue between validation and commit. The competing issue must leave the request submitted and the other stock movement intact.
- **Website** covers seasonal reviews, primary and secondary assignments, label-only snapshots, stale reviews, independent approval and withdrawal. The projection is internal.
- **Sponsors** cover pending and duplicate files, private downloads, other sponsors and tenants, loss of permission, and an archive during scan or download. A synthetic verdict tests the handshake only.

## Limits

These checks cannot establish hosted routing, authentication, real malware detection, email delivery or live publication. The in-memory transaction tests reproduce specific interleavings. They are not production load tests. Keep access checks, the independent reviewer requirement and quarantine enabled.

The standalone `org-hub-readiness.sql` checks **initial** sample state. A changed balance or additional case revision after a manual exercise can be legitimate. Investigate unexpected results without replaying a migration or fixture. A second-reviewer flag is an explicit-role hint only. See the [German test guide](../../docs/roadmap/SCE-STAGE-TEST-20261226.md) for the isolated STAGE walkthrough.

### Role and membership rehearsal

With the locked development packages, local Prisma engine and generated client installed, run the access suite from the repository root.

```sh
node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/access.offline.test.mjs
```

The suite generates SQL from an empty schema using an isolated Prisma configuration. It applies that SQL and the two scoped-assignment indexes only to a new in-memory PGlite instance. A single in-process stream connects the application Prisma client. There is no listening socket, persistent directory, authentication provider or deployment connection. Fixtures use fictional accounts.

Review the user directory, person editor and club role picker together. They should agree about current club-wide roles. Re-saving these selections must preserve scoped assignments and archived records. Verify rejected stale edits, inactive and foreign accounts, declined delegation, the final active admin, failed audit writes and revocation after preview. A single database session cannot demonstrate simultaneous transaction isolation. Concurrent last-admin changes still need independent PostgreSQL connections and authenticated browser checks on isolated STAGE.

### Roster migration evidence

The offline suite runs `roster-migration-readiness.sql` in a read-only transaction against synthetic databases. It exercises the two checked-in migrations only in memory. The query returns no member data. It is a diagnostic and does not run migrations.

Before any hosted use, independently prove the Vercel project, sole STAGE domain, isolated database endpoint, cost and outbound safeguards. Keep a read-only transaction. Require precisely two rows for the two approved migration names. Missing tables, errors, no results, an unexpected active club or `REVIEW` stop the operation. A mismatch can result from a manual change. Do not replay or auto-resolve it.

- `ABSENT_CHECK_PREREQUISITES` means neither a migration record nor the listed markers were found. Check privileges, base columns, ownership, compatibility, lock budget and recovery separately.
- `PRESENT_CHECK_DEFINITION` means one successful checksum match and the expected catalogue definitions, not merely object names. The classifier compares column types/defaults, B-tree definitions, constraints, trigger and function body/attributes against the expected SQL. PostgreSQL 17 and PGlite exercised exact and same-name drift scenarios. A different PostgreSQL deparser or search path may conservatively return REVIEW; investigate rather than adapting the database or replaying SQL to satisfy the check. Do not apply again. Still compare with the approved migration, verify ownership, privileges, prerequisites and independent acceptance gates.

### Local access editor on mobile and desktop

With an existing local Chromium installation, run the optional browser exercise alongside the database suite. Use the absolute path to your local executable or omit that variable if Playwright's default Chromium is already installed.

```sh
SCE_OFFLINE_BROWSER=1 PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium \
  node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/access.offline.test.mjs
```

The exercise uses a synthetic session and in-process transport to the real access actions and disposable database. It loads the editor and its CSS, blocks network requests, and checks keyboard interaction, stale revisions across two windows, locked accounts, template preview and confirmed admin changes. It does not exercise Next.js routing, login, the complete application shell, hosted data or multi-connection races.

## Temporary access storage rehearsal

Run `node --test scripts/stage/temporary-access.rehearsal.test.mjs` with the existing PGlite dependency. The test creates an in-memory synthetic schema only. The SQL is outside the migration ledger and must not be run against hosted databases.

Keep temporary read grants separate from permanent overrides because legacy editors replace the latter. The candidate view uses the database clock and an explicit read-only allowlist. Membership revision changes deliberately invalidate the grant, even if an unrelated membership edit caused the revision change. An explicit denial suppresses the grant. The view alone is not an authorization decision.

Before activation, review the additive migration, bind the server request to the active membership and actor, revalidate delegation at issue time, audit issuance and revocation atomically, integrate all resolver paths, expire active sessions' cached views and confirm removal of the last access source in authenticated tests. Do not enable deadline controls before these checks.

### Read-only application integration

Run `node node_modules/vitest/vitest.mjs run --config scripts/stage/vitest.offline.mjs scripts/stage/temporary-read.offline.test.mjs` to exercise the server read adapter with a real Prisma client on in-memory PostgreSQL. Only this fixture opts into the rehearsal schema. The tests cover duplicate sources, expiry on the next request, explicit denial, permanent grants, revocation, inactive membership, cross-club isolation and the unchanged authority of the mutation resolver.

The adapter is not enabled on hosted routes. It returns ordinary read keys only. Never pass the output into assignment, delegation, export or write checks. Production activation still requires reviewed persistence, audited issuance, authenticated route integration and session acceptance.

### Temporary read editor rehearsal

The rights editor and the corresponding server action require both the test runtime and the opt-in SCE_TEMPORARY_READ_REHEARSAL value 1. The isolated temporary-read test sets and restores the flag and substitutes a synthetic authenticated session and disposable Prisma client. Never point the test harness at a hosted database. The ordinary access matrix remains available without temporary controls.

The test editor offers one hour, 24 hours or seven days and displays the precise deadline in Europe/Zurich before confirmation. These are editor presets. The rehearsal server caps preview and confirmation at 168 elapsed hours using the database clock and requires the same exact instant for both steps. Permanent rights, sensitive features and explicit denials are excluded. Production activation still requires a migration review, a decision on the maximum duration, read-route integration and authenticated testing.


### Session expiry rehearsal

At the 21:00 Zurich checkpoint, the temporary access snapshot reads epoch milliseconds to avoid a driver-dependent one-hour shift. The test-only admin shell schedules a single refresh for the next effective read deadline, taking the latest overlapping grant per key. Only a relative delay is passed to the browser. Hidden tabs refresh on return. This is a presentation hint with rendering and network latency. The database view independently checks each read. No temporary right is placed in a session, delegated or enabled on hosted routes.

Re-run the temporary-read suite under both TZ=Europe/Zurich and TZ=UTC. Ten disposable Prisma tests passed in each zone. The 45 session and refresh tests include a skewed client clock and unmount cleanup. Hosted authentication, cross-device revocation, approval of the duration policy and authoritative read-route integration remain outstanding. No schema was applied.

### Actual primary team SQL (isolated only)

Run `node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/roster-primary.offline.test.mjs scripts/stage/roster.offline.test.mjs` with no database environment. The standalone synthetic PGlite fixture applies the primary migration once to a minimal schema; the real functions use Prisma-bound SQL parameters. Checks cover explicit designation, status transitions, failed designation rollback, local/foreign and corrupt records, active tenant/team/person and unchanged secondary memberships. This does not establish concurrent multi-session safety or hosted schema readiness.

### Target-group removal preview only

Run `node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/target-group-removal-preview.offline.test.mjs` for synthetic, disposable Prisma/PGlite checks of explicit deletion authority, tenant/global isolation and linked/nested/archived references. The suite only creates fictional fixtures and **previews** the policy; it executes no permanent removal. The ordinary unit tests use mocked deletion and audit transactions. This does not establish multi-session race safety or hosted auth. Never run this fixture against a hosted database.

### Club operation and consent dispatch authority (disposable only)

Run `node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/club-operation-authority.offline.test.mjs scripts/stage/consent-dispatch-operator.offline.test.mjs` without any hosted database or delivery configuration. These fixtures use the existing isolated PGlite/Prisma adapter and fictional accounts only. They check current tenant/role/individual-denial authority inside a transaction. They do not issue stock, create dispatch jobs, send mail, contact providers or validate hosted routing. Never run rehearsal SQL on STAGE or PROD.

### Canonical access gates without a configured database

Run `node node_modules/vitest/vitest.mjs run --config scripts/stage/vitest.offline.mjs scripts/stage/canonical-access.offline.test.mjs`. This keeps the existing PostgreSQL integration suites intact and uses real Prisma over a new in-memory PGlite schema (no DATABASE_URL or TEST_DATABASE_URL needed). Fixtures establish a canonical Tenant Admin, ordinary scoped/legacy users, a SCE Superadmin, malformed/template assignments and a second fictional tenant. Current membership, exact tenant key/status, actor authority, explicit denies, descendant and foreign/corrupt ancestor boundaries are checked through the application resolvers and workspace gate. This is not proof of hosted session refresh, load/concurrency or live reconciliation.

### Delegated session revocation (disposable only)

Run `node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/impersonation.offline.test.mjs` with database environment variables unset. The synthetic Prisma/PGlite fixture exercises trusted JWT refresh with a real current authorization resolver and target eligibility. It checks revoked actor authority, tenant membership loss, and target invitation, platform identity and membership changes; no hosted impersonation or authentication is exercised.

### Person relation boundaries (disposable only)

Run `node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/person-boundaries.offline.test.mjs`. A synthetic two-club fixture inserts intentionally inconsistent foreign assignment/membership references into the disposable application schema. The real list/detail predicates, API read and denied PATCH/DELETE routes must not reveal or change those rows. The pre-existing null/global unit and team compatibility is tested separately. No historical/live rows are accessed or repaired.

### Vereinsentwicklung incident readiness (27 December)

`node --test scripts/stage/development-migration-readiness.test.mjs` exercises the two immutable order/priority migrations and the exact database/tenant guard using disposable PGlite. The read-only diagnostic recognises only the isolated FCA test tenant and the three exact documented synthetic bootstrap tenant pairs. An unknown active tenant, incomplete migration, checksum mismatch, partial schema or unrecorded object blocks execution. The repair plan is not a seed or a general migration runner: the statements must run as one transaction with a locked ledger, before/after definitions and bounded lock/statement timeouts. Never replay it on an already repaired database or use it on any other environment. No access changes.

### Anonymous development refresh

`development-refresh-source.sql` is a bounded, read-only projection, not a raw dump. It requires independently verified live identity and `SET TRANSACTION READ ONLY`; only approved FCA tenant enumerations, ordinal references, and no personal or free text data leave the source. Private entities are excluded. `development-refresh.mjs` emits a separately guarded additive plan; it does not connect on import. The exact acceptance database/tenant allowlist, namespace collision guard, table locks and atomic postflight protect current STAGE edits. Execute all statements in one transaction only after independent source/destination proof and outbound safeguards. **Do not execute it again for the 27 December snapshot namespace.** Run its disposable unit and SQL projection tests with `node --test scripts/stage/development-refresh.test.mjs`. Never paste production data into checkpoints or source files.

### Actual isolated roster readiness / repair (27 December)

The exact two checksum-pinned roster migrations are now applied to the isolated acceptance DB, with both postflight definitions verified. **Never replay.** `roster-migration-repair.mjs` is a nonconnecting operator plan that preserves the function's dollar-quoted body and applies both migrations and ledger rows atomically. The read-only readiness diagnostic allows only the four exact synthetic tenant pairs. The disposable `roster.offline.test.mjs` exercises unknown tenant denial, correct fixture allowlist, migration drift, atomic apply and replay refusal. Hosted schema is not hosted auth acceptance.

### Manual-module migration evidence (read only)

`manual-module-schema-evidence.sql` reads public PostgreSQL catalogs for only the seven specified module migrations. No table rows or credentials are queried. `manual-module-reference.mjs` derives canonical table evidence from the immutable checked-in migrations in disposable PostgreSQL and compares against read-only evidence. EXACT_DEFINITION means the compared schema shape matches; it does not prove grants/ownership, runtime authorization, or ledger state. ABSENT is distinct from REVIEW. Never execute migrations again merely because their ledger entries are missing. Run `node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/manual-module-reference.offline.test.mjs`. Historical pre-reconciliation observation: six matched and TenantModuleSender was absent. At 11:06 CET on 27 December the separately authorised, exact isolated reconciliation completed, with all seven definitions/checksums and the empty sender table verified; the full canonical ledger subsequently matched 364/364. **No replay or missing-row repair is authorised.** See `docs/roadmap/SCE-DAYTIME-HANDOFF-20261227.md` for the receipt.

`manual-module-reconcile.mjs` is a separately guarded **offline operator plan**, not authorisation to execute. Its only DDL is the absent immutable sender table, and it records six already-present exact canonical definitions without replay. The checksum-pinned catalog and ledger checks execute inside the transaction; mismatched identity, unfamiliar tenants, prior attempt, drift or replay stop. Run `node_modules/.bin/vitest run --config scripts/stage/vitest.offline.mjs scripts/stage/manual-module-reconcile.offline.test.mjs` locally only. No sender configuration/enablement or private data. The one approved hosted reconciliation is complete. **Use the planner in disposable tests only from now on. Never execute its generated SQL again on hosted STAGE or PROD.** A future mismatch requires independent read-only diagnosis and a new, separate reviewed plan; this is not a substitute for migration gate policy.

### Full-build recovery and bounded compiler diagnosis (27 December)

`feature-build-ci.sh` serves only the exact-head same-repository PR #1165 standard public GitHub runner. It strips inherited deployment/credential variables, refuses app .env files, installs from the lockfile, and uses only a synthetic invalid loopback DB plus disabled delivery policies. The workflow generates Next route types, runs the complete strict TypeScript build-config check and unchanged `npm run build`. It does not deploy, mutate a hosted DB or provision services. The build may download public dependency/font assets. Verify actual workflow SHA, both full command results and build output before release; this is not authenticated acceptance.

For local diagnosis only, `node scripts/stage/typecheck-diagnostic.mjs --list` lists the exact parsed roots; `--run scripts/diagnostics:1` (or another listed ID) invokes a bounded strict compiler partition. Global scripts, declarations and module augmentations are shared, normal import closure preserved. Every original root is assigned, but **partition results do not prove cross-root equivalence or replace the full TypeScript + Next build**. Run `node --test scripts/stage/typecheck-diagnostic.test.mjs scripts/stage/feature-build-ci.test.mjs`.

The manual-module reconciliation now also checks the current operator/core owner, no explicit table/column ACL and no applicable creator default-table ACL before/after DDL. Changed privileges block atomically, no grants are issued. This is narrower than runtime authorization. The completed seven-entry reconciliation is historical evidence, not permission to execute any further hosted SQL.

### Actual scheduled-route denial in isolated Acceptance

`bash scripts/stage/feature-build-ci.sh cron-denial` executes each configured `vercel.json` scheduled route using a fictional cron credential and synthetic Acceptance metadata, first with no provider opt-in and then with unrelated providers opted in. The actual handler must respond 401 without Prisma or fetch access; the fake database is loopback only and all inherited credentials are stripped. This guards against accidentally running any of the existing workers when a credential is copied into Acceptance. It does not exercise hosted scheduling or establish actual effective Vercel configuration. The exact-head CI runs this in addition to (not instead of) strict typecheck and full build.

### Count-only structure-shaped acceptance fixture (operator review before use)

`scripts/stage/structure-shape-refresh-source.sql` is a narrow read-only aggregate projection for the independently verified source tenant (only sponsor and target-group header counts, no names, IDs, rules or private fields). `scripts/stage/structure-shape-refresh.mjs` generates a bounded, isolated-only additive plan; it does not connect. It fills missing volume with clearly labelled fictional sponsor headers and v2 target-group definitions pointing only at existing active target-tenant organisation units. It does not clone source entities or create any contacts, personal selectors, contracts, messages, rights, consent, website publication or delivery settings. Preserve existing STAGE records; same count target is a no-op, a changed count requiring extension must be reviewed before a new fixture version. Do not invoke the plan on hosted data without separately approved scope and proven target. In particular, never use the in-memory identity rewrite or disposable harness on a hosted database.

`bash scripts/stage/feature-build-ci.sh shape-rehearsal` runs six synthetic tests against a fresh Prisma schema in disposable PGlite, including the 44-header/six-group volume case. No network listener or hosted credentials. This proves the fixture mechanics, not actual hosted imports or user-facing acceptance.

`bash scripts/stage/feature-build-ci.sh finance-regression` runs the wider finance unit/component/route regression set (225 files at 10:48) in the synthetic environment. Local 1,750 pass, two browser specs skipped without Playwright's Chromium; browser specs remain governed by the separate design workflow. It exercises the existing behavior rather than certifying actual accounting, sending, payment or hosted acceptance. The full strict compiler and original Next build still run independently.

### Canonical migration-ledger receipt (read-only)

`migration-ledger-audit.mjs` hashes the exact SQL bytes of the checked-in migration chain, including the two frozen legacy directory names. The exported `migrationLedgerReadOnlySql` retrieves only migration name, checksum, finished/rolled-back booleans and applied-steps count. Feed `auditMigrationLedger` the canonical manifest and complete independently verified connector projection (`rows`, `totalRowCount`, `truncated: false`); a partial or overbroad projection fails. It has no connection or write path. `successfulLedgerExact` requires exactly one successful matching record per canonical migration with one applied step and no unexpected or unfinished entries. Older rolled-back checksums are reported separately for review; `ledgerExact` does not silently waive those differences. Neither flag establishes actual database identity, schema equivalence, ACLs or permission to execute.

`bash scripts/stage/feature-build-ci.sh ledger-audit` runs the offline comparator tests. `bash scripts/stage/feature-build-ci.sh communication-regression` runs the existing sponsor/communication directory, sender, attachment, audience and delivery regression suites in the existing credential-free environment. These tests are not actual external delivery, private scanner or authenticated acceptance evidence. Keep the strict full TypeScript and Next build enabled.

The exact-PR workflow also exercises `scanner-protocol` and `scanner-engine` on a standard ephemeral runner with distribution ClamAV and the established synthetic-only marker database. It refuses production freshness proof for synthetic signatures. Local Unix socket restrictions (EPERM) do not justify weakening this test or pretending the private operational scanner is available. No private attachment leaves storage; no real gateway or account is contacted.

### Exact-head effective-rights database suite

The exact same-repository draft #1165 workflow uses the existing standard public runner and disposable PostgreSQL 17 service to run the 12 existing database-backed rights/authentication integration suites. `rights-postgres` is CI-only; it refuses invocation outside the designated pull-request context and strips inherited credentials. It validates the fixed loopback user's database name and empty public schema, generates Prisma and pushes the current schema only into that ephemeral service (not a canonical migration replay, and not a hosted migration). No reset or data-loss override. It never uses actual tenant credentials. Do not redirect it to hosted STAGE. The previous local regression was blocked by the explicit local test DB requirement; wait for actual CI evidence and retain authenticated STAGE acceptance as its own gate.

`organisation-regression` runs broad organisation, team, people, roster and effective-access tests with disabled delivery and a deliberately unreachable placeholder DB. Only the explicit Person/User linking integration suite is excluded and assigned to the guarded `rights-postgres` job (13 suites after this revision); no skip is counted as a passing check. Local browser/DB-dependent skips still require explicit evidence from those environments. The preceding 12-suite exact SHA `0a993c6d` completed 126/126 in the actual ephemeral PostgreSQL CI service. New candidate still requires its own full strict CI and no external delivery.

### Connected management Finance baseline (offline only)

`bash scripts/stage/feature-build-ci.sh finance-regression` additionally runs `finance-connected.offline.test.mjs`. The dedicated fixture owns an in-memory, schema-only PGlite database from `accessDatabase()`; it cannot accept a caller's DB connection, tenant, credentials, or real source data. Never run the schema or seed against a hosted database. Two fictional tenants (CHF and EUR), each with 2025/2026 years, four accounts, approved/draft budgets, superseded/current forecast versions and independently measured actuals exercise the existing setup, structure, budget, actual, forecast, overview, P&L and report readers. The test blocks global Prisma/auth use and has no invoice, banking, delivery or publication workflow.

The baseline independently asserts minor-unit totals (CHF current year: approved 150000/90000/60000 income/expense/result, actual 97000/43000/54000, forecast 170000/95000/75000), cutoff boundaries, empty months remaining unknown rather than fabricated zero, version isolation, closed years, foreign-year refusal, explicit measure-denial propagation and unchanged source counts on repeat reads. Eleven new tests pass in Europe/Zurich and UTC; 22 total across this, the existing identity and subview suites in Europe/Zurich. This is neither a financial accounting audit nor 14-route browser acceptance. Actual invoice/fee/bank-to-management posting, partial payments, migration/routing gates and authenticated acceptance remain separate.

### Connected operational Finance baseline

The dedicated `finance-operational.offline.test.mjs` fixture uses a second disposable schema-only memory database, not an existing data source. No client, connection URL, tenant, credential or record input is accepted. All names, contacts, invoice/statement references and non-PDF bytes are fictional; instruments and connector permission placeholders are deliberately invalid. The application services only receive a read-only Prisma facade (no raw SQL, write methods or transactions). Provider discovery is a fixture stub; no provider connection, import, invoice issuance, approval, settlement, bank transaction, email or publication is invoked. Pure credit matching only.

The two isolated tenants deliberately reuse local party IDs, invoice numbers and references at different amounts. Actual contacts, invoice ledger, register data, existing register grouping, household pricing and stored banking evidence readers verify tenant boundaries, deduplication, active membership, multi-membership, explicit Finance denials, approval self-separation, masked latest known balance, unknown-balance absence, open versus closed documents, CHF/EUR separation, and exact-credit rejection of duplicate, partial, foreign-amount, dispatched, previously booked or wrong-account cases. Repeated reads do not create entries or events. The actual approval/transaction/migration/connector and partial-payment workflows are not exercised. The CI script invokes this opt-in suite independently of management-accounting fixtures.

### Read-only register browser baseline

The existing mandatory Chromium CI step also runs `finance-register-render.offline.test.mjs` with a separate schema-only synthetic memory fixture. A real `PartyRegister`, shared CSS, `SeasonProvider` and current source readers render 20 list/detail viewport combinations. Fixture-only role switch is not the product navigation. All browser network requests are blocked; link, routing and mutation stubs fail closed. No real invoice, download, approval, payment, email or provider action is called. Local command: invoke the opt-in Vitest config with this file, an installed Chromium (optional `SCE_TEST_CHROMIUM_EXECUTABLE`), and the same isolated synthetic environment as the other fixtures. `SCE_SYNTHETIC_SCREENSHOT_DIR` may point to an existing local diagnostic directory for fictional screenshots (not hosted data).

The baseline asserts current-season/all-period totals, mixed currency separation, keyboard navigation, no wrong-tenant label, source-link identity, second-approver separation, no horizontal overflow/clipping/non-disclosure controls below 44px, no browser error/network. Actual disclosure controls currently measure 21px, explicitly logged as an unresolved mobile design gap. No local browser availability skip is counted as CI proof: the existing browser step independently requires an installed Chromium launch. It is not authenticated STAGE or financial sign-off.
