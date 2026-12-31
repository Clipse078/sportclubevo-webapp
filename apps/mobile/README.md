# SportClubEvo native client

This is the maintained native source under the shared SCE Git repository (CR077), initially the final reviewed 28 December handoff. The webapp at the repository root owns business rules, identity, permissions and data; there is no separate native database. Install native dependencies separately. Development is configured for STAGE, but do not connect a real account or run against hosted data without explicit release/UAT approval.

## Separate verification gates

From the repository root with locked web dependencies and Node 24:

- `npm --prefix apps/mobile test`: offline client contract and mobile-impact tests.
- `bash scripts/stage/feature-build-ci.sh native-client`: above plus mounted React DOM host simulations and strict scoped lint; runs in the existing exact-draft CI job. This does **not** test native devices or the web backend.
- `npm --prefix apps/mobile run test:server`: canonical integrated source gate: actual work HTTP handler and snapshot service with synthetic transaction fixtures, existing disposable branding and privacy suites. The work route intentionally advertises read-only capabilities; former commands must return 405. Missing dependencies, tests or routes fail; no hosted access and no silent proposal fallback. The separate signed-in disposable PostgreSQL script `scripts/stage/mobile-member-work-authenticated.ts` remains mandatory for real authentication/relational access checks.
- `node apps/mobile/scripts/checkpoint.cjs --legacy-proposal /path/to/isolated/proposal-checkout`: original preserved proposed writable work contract, with all its assertions unchanged. This is not the integrated API or release authority. Do not use its successful commands as acceptance of the deployed read-only contract. An explicitly selected canonical checkout can use `--server /path/to/canonical-checkout /path/to/web-dependencies`.
- `npm --prefix apps/mobile run verify:expo`: requires locally installed native packages, checks versions/config and exports locally. Missing packages fail this gate; do not substitute DOM tests.

Expo installation and lockfile, native export, authenticated device verification, actual privacy policy acceptance and independent performance/UX remain blocked or pending. No credentials, release, paid build or deployment included.

Every web/native change requires the paired mobile-impact record described in [shared delivery](../../docs/mobile/DELIVERY.md). The original handoff is preserved [here](../../docs/mobile/checkpoints/2026-12-28/README.md).
