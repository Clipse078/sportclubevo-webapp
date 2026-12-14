# Clubcorner and digital consent continuity

Updated 2026-12-14. Workstream: feature/clubcorner-consent. Canonical STAGE observed: d3f334363561fef85a876c890fbef88d6c648eae. Feature baseline: 2f164deb0beb759e93ff272e07ce83c77e57f8f6 (8 commits ahead, 0 behind). No merge, production writes, or real email campaign authorised by this package.

## Verified implementation increment

Reusable indexed assignment mapper replaces repeated full team/function scans. Preview builds indexes once. Unknown external IDs remain unresolved even when a name matches; blank mapping targets cannot silently assign unnamed roles. Existing-person date matching trims surrounding whitespace. Canonical Person, membership, guardian and seasonal team models were inspected; persistence is not implemented.

Node v26.13.0, Windows, synthetic data: `node --test lib/clubcorner/import-core.node-check.mjs` passed 9 tests covering explicit subteam grouping, duplicate assignment suppression, unknown/ambiguous mappings, independent roles, identity conflicts, invalid dates and competing pass numbers. The synthetic 10,000-member / 1,000-team loop completed in approximately 22 ms on the first run. This is a local core-function measurement, not an API, database or full-app performance claim. Re-run after checkout; test requires Node with native TypeScript stripping (22.18+).

## Roadmap and honest status

| Package | Status | Remaining work |
| --- | --- | --- |
| PKG-01 infrastructure/source verification | In progress, blocked | Original CSV bytes and full execution environment |
| PKG-02 import/persistence | In progress | External identity storage, transactional adapter, rollback, concurrent idempotency, audit/history, guardian reconciliation |
| PKG-03 member UI | Planned | Integrate canonical people workflow, permissions, upload/preview/review/pagination |
| PKG-04 consent | Planned | Templates, guardian verification, expiring links, evidence, withdrawals; authoritative Swiss legal review |
| PKG-05 email | Planned | Resend queue, deduplication, previews, retries, reminders |
| PKG-06 media permissions | Planned | Minimal authorised projection and filters |
| PKG-07 quality | In progress | Full lint/types/tests/build, tenant/security/database tests, browser and performance verification |
| PKG-08 acceptance | Blocked | Verified runtime and synthetic acceptance deployment |
| PKG-09 production | Awaiting future approval | UAT, wording/processing approval, production release and campaign approval |

## Environment blockers

The existing local source checkout is on another workstream's branch and was left unchanged. An isolated source snapshot was extracted from the exact locally available STAGE commit and Clubcorner modules retrieved through the authenticated GitHub connector. It is not a complete Git checkout of the feature head. Direct git fetch fails DNS resolution for github.com. No node_modules are installed and npm's offline cache lacks Vitest. Managed Node execution reports `Managed execution requires a usable CODEX_CLI_PATH`. The selected-attachment reader could not reserve a workspace directory and instructed not to retry. Library text extraction cannot read the two CSV attachments. Do not claim the preliminary member counts have been validated.

Next environment requirement: working execution with GitHub/npm network access, managed execution and attachment materialisation. Then fetch the existing feature branch, install locked dependencies, validate CSVs privately, inspect canonical person services and implement the real transactional adapter. Never commit CSVs, source records or credentials.

## Quality register

Visual design, UX, application performance and overall product quality: **Unverified** (target >=9.5 each). No rendered UI or acceptance deployment exists for this workstream. Native core tests are a limited verification increment, not completion of PKG-01/02 or acceptance. Full Vitest, ESLint, typecheck, Prisma validation, database rollback/concurrency, integrated CSV preview, browser/accessibility and deployment checks remain unexecuted.
