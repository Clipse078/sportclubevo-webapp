# Sponsoring integration handoff

The integration combines organisations and contacts ([PR #1034](https://github.com/Clipse078/sportclubevo-webapp/pull/1034)), contracts ([PR #1035](https://github.com/Clipse078/sportclubevo-webapp/pull/1035)) and internal comments and mentions ([PR #1037](https://github.com/Clipse078/sportclubevo-webapp/pull/1037)). The source branch tips were f18c94bc, e01889ca and 9019e1b9, with STAGE at f9ab75c7. The two sibling branches combined cleanly in the isolated worktree.

Regenerated the route registry to include the two sponsor contract endpoints. Contract invoicing and benefits remain future scope. Contract reminders are covered below.

## Automated evidence

- Combined Prisma schema validation and client generation passed. Both sponsoring migrations applied to a disposable PostgreSQL instance created from the full STAGE schema.
- 61 tests passed across seven sponsor and communication suites. Focused strict TypeScript passed after adding the Vitest matcher type import. The two affected page tests and changed-file lint also passed.
- Design-system governance passed. The route inventory check and all 44 route-governance tests passed using LF worktree text and a longer local timeout. The first run encountered Windows line-ending comparisons and five-second timeouts.

## Release handoff

The initial integration was verified locally. The original PRs and branch heads are unchanged. Before release, verify the integrated Preview on its own revision, verify the intended STAGE migration plan and complete manual UAT for organisation/contact creation, contract save and reload, and internal comments and mentions. No shared migration, merge or deployment was performed.

## Sponsor logos

Managers can drop one PNG, JPEG or WebP file up to 2 MB on the organisation detail page or choose it via the file picker. Sponsor viewers can see the saved logo. The upload checks active tenant ownership and sponsoring manage access before writing to the existing public logo storage. A failed concurrent replacement discards the losing upload and leaves the saved logo intact.

The additional migration 20261211210000 adds a nullable logoUrl to existing sponsor organisations. It passed against disposable PostgreSQL with an existing sponsor row. The upload and drag-and-drop suites passed seven tests. The route registry includes the new endpoint. A shared STAGE migration and live Blob validation are pending before manual upload UAT.

The combined logo revision passed 68 focused tests, strict TypeScript for affected files, Prisma validation and generation, route inventory and design-system governance.

## Contract expiry reminders

Agreed scope. A sponsoring manager configures reminders per contract from the sponsor detail page. Offer 3, 6, 9 and 12 calendar months as shortcuts and allow custom whole-month offsets from 1 to 120. Use one multi-person picker per contract for the recipients of every selected offset. Pick active people in the tenant with a linked user account, email address and sponsoring read access. The number range and shared recipient list are pilot defaults.

Deliver one in-app notification and email per eligible recipient and offset using the existing notification preferences and delivery pipeline. Revalidate membership and sponsoring access at dispatch. Deduplicate by tenant, contract, end date, offset and recipient. Use calendar months with month-end clamping. Do not backfill offsets already in the past when settings or end dates change. Only active contracts with an end date are eligible for dispatch. Clear all offsets to disable scheduling. Make queued work safe to retry and cancel obsolete future occurrences when contract settings change.

Acceptance requires a manager to save and reload several offsets and recipients, an unauthorized tenant/user to be denied, and a disposable fixture to prove two recipients receive one notification each with both delivery channels even after a retry. A changed end date, removed recipient, paused contract and deleted settings must suppress obsolete delivery.

Development log. Implemented on codex/sce-sponsor-contract-reminders from sponsoring draft PR #1039 head 1dfc1eca4 (STAGE ancestor f9ab75c7). The contract editor saves a shared list of up to 25 recipients. It dispatches daily at 07:10 UTC using the Swiss calendar day. Existing notification preferences apply. The existing hourly delivery worker sends emails and rechecks queued sponsor reminders before every attempt. Preview blocks the reminder cron, so UI UAT can save settings without scheduling live sends.

Migration 20261211213000 adds default-empty settings fields, an eligibility date and a notification type. Apply it to the database targeted by the intended revision before opening the reminder-enabled contract list. Preserve the sponsor integration draft as the base for reviewing this change by itself. Shared STAGE requires its own guarded migration authorization.

Verification on the local reminder branch. Prisma validation and generation, focused strict TypeScript, route inventory and lifecycle governance passed. Forty focused tests passed. An additional native disposable PostgreSQL test applied the sponsor and reminder migrations to the STAGE schema, saved two recipients, checked in-app delivery and the actual email worker with a test provider, reran dispatch, revoked one tenant membership and suppressed email after pausing the contract. The recipient's effective Sponsoring read decision and external email provider were test fixtures. Manual Preview settings UAT and live delivery sign-off are pending.

First Preview build surfaced a TypeScript overload for the recipient chip map. Design-system CI flagged raw checkboxes. Replaced them with the canonical SceCheckbox and gave the map an explicit chip type. The isolated Neon branch applied migration 20261211213000 and the Vercel DATABASE_URL override targets only the reminder branch.

## 24 December 2026 — Controlled release detail read scheduling

Exact prior candidate ee68af7045635f674a3dd26e05a9f525d8d7396b; shared FCA authenticated read-only measurement (desktop 1348 × 936, 44 sponsor records): ten paired observations, detail useful navigation baseline median/p75/worst 582.5/1201/1374 ms versus prior candidate 396.5/1212/1251 ms. Candidate p75 remains above the 1000 ms detail budget. Directory candidate p75 328 ms compared with baseline 1319 ms; no final performance score. No live record was edited.

After the tenant route gate and sponsor existence/contract checks, start the independent manager-only campaign authorization and engagement read concurrently. Event options still depend on a non-null engagement read, and view-only users perform none of these manager reads. No new SQL queries, cache, data, access, mutation or sending authority. Four exact local Vitest 4.1.10 tests passed on Node 24.24.0, covering read-only, independent start/dependent events, missing schema and error propagation; the test is added to the performance workflow. Synthetic 20 paired scheduler-only observations using fixed delay callbacks (12/10/8 ms, no SQL/network/browser): sequential median/p75/max 30.74/31.18/38.76 ms, parallel 18.53/18.70/18.99 ms. This demonstrates scheduling, not deployed latency or scale. Re-run exact-head hosted measurements and tenant/access checks before releasing; keep the score unverified. No automatic role grants or deployment promotion.
