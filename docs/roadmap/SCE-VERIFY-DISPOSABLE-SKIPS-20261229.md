# 29 December · recover skipped isolated database cases
Existing consolidated draft PR #1210; STAGE and PROD untouched.

Nine formerly skipped cases now pass using opt-in `SCE_DISPOSABLE_MEMORY_TEST=1`. The disposable database replays the actual checked-in migrations and exercises the existing Prisma-backed domain behavior, not a mocked domain service. It uses only synthetic test data, refuses external database URLs, closes the fixture on teardown, and preserves the regular loopback PostgreSQL guard when opt-in is absent.

| Suite | Passed |
|---|---:|
| Individual team-season rollover | 2 |
| Bulk team-season rollover | 5 |
| Public team directory and roster privacy | 2 |
| Total | 9 |

Reproduction in an existing local checkout with dependencies installed:

```sh
env -i PATH="$PATH" HOME="$HOME" CI=true SCE_DISPOSABLE_MEMORY_TEST=1 \
  ./node_modules/.bin/vitest run --maxWorkers=1 \
  lib/teams/__tests__/season-01-c1-team-rollover.test.ts \
  lib/teams/__tests__/season-01-c2-bulk-team-rollover.test.ts \
  lib/website/__tests__/public-team-privacy.disposable.test.ts
```

The previous combined A/B + C/D selected run reported 1,427 passed, 10 skipped, no failures across 97 files. Replacing nine of those skips with today's isolated outcomes gives 1,436 passes, one remaining skip, no failures across the same selected set; this is a rolling evidence tally, not a single full frozen-head run. Missing local Chromium prevents the CR083 actual browser test. Disposable replay is not external PostgreSQL, deployment, native-device, signed-in desktop/mobile or concurrency acceptance.

CR030 advances to local automated pass only; CR026/075 still have partial evidence and CR021 remains a local automated pass. All 82 final acceptance items remain HOLD; no 9.5/10 score asserted. No runtime, database schema, grant, native contract, feature activation, hosting or new paid resource changes.
