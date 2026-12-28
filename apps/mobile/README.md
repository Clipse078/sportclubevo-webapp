# SportClubEvo native client

This is the maintained native source under the shared SCE Git repository (CR077), initially the final reviewed 28 December handoff. The webapp at the repository root owns business rules, identity, permissions and data; there is no separate native database. Install native dependencies separately. Development is configured for STAGE, but do not connect a real account or run against hosted data without explicit release/UAT approval.

## Separate verification gates

From the repository root with locked web dependencies and Node 24:

- `npm --prefix apps/mobile test`: offline client contract and mobile-impact tests.
- `bash scripts/stage/feature-build-ci.sh native-client`: above plus mounted React DOM host simulations and strict scoped lint; runs in the existing exact-draft CI job. This does **not** test native devices or the web backend.
- `npm --prefix apps/mobile run test:server`: explicit simulated server-source integration gate, fails when required routes are absent. The three handoff routes remain **proposals**, not part of the running webapp. Do not silently fall back to fixtures.
- `node apps/mobile/scripts/checkpoint.cjs --server /path/to/isolated/review-checkout /path/to/web-dependencies`: explicitly test the preserved proposed routes in a separate review checkout; no hosted requests or permission acceptance. Canonical real database/role/revocation/CSRF/race checks remain mandatory.
- `npm --prefix apps/mobile run verify:expo`: requires locally installed native packages, checks versions/config and exports locally. Missing packages fail this gate; do not substitute DOM tests.

Expo installation and lockfile, native export, authenticated device verification, actual privacy policy acceptance and independent performance/UX remain blocked or pending. No credentials, release, paid build or deployment included.

Every web/native change requires the paired mobile-impact record described in [shared delivery](../../docs/mobile/DELIVERY.md). The original handoff is preserved [here](../../docs/mobile/checkpoints/2026-12-28/README.md).
