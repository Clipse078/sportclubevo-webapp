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
