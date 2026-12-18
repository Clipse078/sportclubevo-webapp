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


## 2026-12-14 identity persistence foundation (PKG-02 partial)

Implemented an internal, injected-Prisma identity persistence stage. It is deliberately not exposed through a route, server action, or the import UI. It does not yet import memberships, guardian links, contacts or team/staff/organisation assignments and must not be presented as a complete member import.

- Adds tenant/source-scoped PersonExternalIdentity and committed ClubcornerImportRun records.
- Composite tenant/person foreign key prevents external IDs from referencing another tenant's Person.
- Preview/confirmation digest includes the current person/mapping snapshot and actor. Concurrent person changes invalidate the review.
- Existing Person data and account links remain untouched. Creation whitelists only names and validated birth date. No User, role, public squad, consent or email writes.
- Explicit pass-number conflicts, missing/invalid identity, competing records, and same-name existing persons with missing DOB require review.
- Serializable transaction, per-tenant/source advisory lock, bounded P2034 retries, batch inserts and batch missing-pass updates. Audit, run and identity changes share one transaction.
- Source fingerprint prevents repeated identical identity stages creating duplicate people, mappings, runs or audit entries. Failures roll back; separate failed-run history remains outstanding.
- Additive migration prepared at 20261214150000_clubcorner_identity_foundation. NOT applied to acceptance, shared STAGE or production.

Verification: 20 local Node checks passed on Windows / Node 26.13.0 before the workstation disconnected (9 mapping/reconciliation checks and 11 persistence transaction-double checks). This verifies orchestration against a double, not real PostgreSQL rollback, constraints or concurrency. Final checkpoint includes bounded serialization-retry coverage and PostgreSQL integration tests; the exact checkpoint source and these new checks remain pending CI. Source was checkpointed through GitHub after disconnection; it was not fetched into a local feature Git checkout.

Focused GitHub Actions workflow uses a disposable PostgreSQL 17 service on its own runner, validates/generates Prisma, creates only the disposable schema, runs CSV/core checks, actual PostgreSQL rollback/concurrent replay/tenant-FK/pass-fill checks, migration SQL in a rollback-only probe schema, scoped ESLint and a focused TypeScript check. It receives no production or acceptance credentials. CI results must be read before considering the foundation verified. Do not infer schema validation or a full build from the local double checks.

Current blockers: local GitHub/npm DNS still fails; workstation subsequently became unavailable, leaving no selected execution environment. Vercel's connector rejected the known team scope (403); both team-ID and canonical-slug authorization requests returned team-not-found. GitHub's bot reports the *previous* e3de8ae Preview Ready, not a verification of this new checkpoint. Attachment bytes and original CSV counts remain unverified. Continue on the same feature branch/PR when execution returns; first reconcile local snapshot files with the new remote head, then inspect CI.

Quality gates remain Unverified. PKG-01 and PKG-02 remain In progress. No production operations, shared migrations, real consent campaigns or completed-UAT claims.


## CI setup correction — 14 December 2026

Run 49311180521 failed during service initialization before checkout or application tests. Docker received the single-quoted health command as split arguments (`unknown shorthand flag: U`). Changed the Actions service option to a double-quoted command. All test steps in that first run were skipped; none constitute verification evidence. Replacement run pending. Local workstation returned, but direct GitHub DNS and missing dependencies still block full local checks. Existing local snapshot must be reconciled with remote 67ad7d4 before reuse.


## Member-detail planning and CI discovery correction — 14 December 2026

Run 49322692599 on feature revision 1f84c58 passed container initialization, dependency installation, Prisma schema validation, client generation and schema creation in the disposable PostgreSQL 17 service. It then failed because root-level Clubcorner test files did not match the repository Vitest include pattern (**/__tests__/**/*.test.ts). No PostgreSQL integration test ran in that revision. Tests are now relocated under lib/clubcorner/__tests__, with imports and workflow paths corrected. Native checks run before dependency installation; database, lint and type checks can report independently after their respective prerequisites pass.

Pure member-detail review planning added:
- Explicit source category to canonical PersonMembershipType mapping; no membership inferred from player/trainer roles.
- Real source membership start date required. Unknown/ambiguous types, missing/invalid/future dates and conflicting existing memberships require review.
- Identical existing membership links rather than duplicating it. Existing status/history is not overwritten or ended.
- Guardian links require explicit resolution to server-supplied tenant Person IDs. No automatic name splitting, email matching, guardian account creation or assumption that a source contact proves consent-signing authority.
- Reject self/foreign/duplicate guardian targets and preserve existing relationship type and primary-contact choices.
- Parser preserves postal/contact fields, mobile owner and original guardian source slots, including a lone second guardian. These are private source fields only; persistence/contact update policy remains outstanding.
- Planning returns executionReady=false. It remains unconnected to a write route or UI and does not persist membership or guardian proposals.

Local Windows / Node 26.13.0: exact checkpoint identity/core source passed 19 native tests; new member-detail planning passed 8 (27 total). Rechecked 8 planning tests after adding the non-executable-plan flag. Three new parser contact/slot fixtures await Vitest CI; do not count them as passed locally. No dependency installation is possible locally because GitHub/npm DNS remains unavailable. Original CSV bytes/counts still unverified.

Next: inspect the replacement CI results; fix genuine failures; validate real transaction rollback, concurrent replay, composite tenant FK and migration SQL. Then integrate member-detail plans and canonical assignments into one authenticated transaction and the existing import preview. Do not connect the incomplete identity stage directly to a user-facing execution action. Four 9.5 quality gates and acceptance remain Unverified; no shared migration or production operation.


## Green identity foundation and composed member graph — 14 December 2026

**Verified prior revision:** abf2594cc4e584d65bf61aa43f3c37113c916d6d. GitHub Actions run 49324051418 completed successfully. All steps passed: 27 native checks; CSV/reconciliation Vitest fixtures; Prisma validation/generation; disposable PostgreSQL schema creation; real identity-stage rollback, concurrent replay, tenant-composite FK, pass-fill and migration probe; scoped ESLint and TypeScript. These checks are distinct from acceptance or full-app performance/visual ratings.

**New implementation, verification pending:** identity persistence now exposes an internal in-transaction stage while its existing wrapper retains Serializable/P2034 retry boundaries. New persistClubcornerMemberGraph composes identities, canonical PersonMembership, explicit GuardianRelationship links, private PlayerSquadMember rows, TeamStaffAssignment with document/attendance rights false, organisational PersonAssignment rows, and both import/audit history stages in the same transaction. Resolves every target against current tenant/active-season data, checks canonical birth-year eligibility, rejects incomplete role allocations and conflicting existing statuses, preserves existing manual rows, and uses batched writes. Source capacities are set only for newly created people. Complete-source fingerprints and current snapshot digests protect replay and stale confirmations.

The graph worker consumes server-resolved parsed source rows and explicitly reviewed target IDs. It is not a route or permission boundary; no UI/action invokes it. Future authenticated orchestration must re-parse/reconcile both source files, build targets from canonical SFV mappings and explicit reviews, enforce fresh permission/environment rules and retain review-required cases. New guardian-person creation, contact synchronization/update policy, inactive-role synchronization and complete failed-run history still need implementation. Do not present it as a complete user-facing import.

Added a disposable PostgreSQL graph suite: concurrent execution/replay; membership/guardian/player/staff/function writes; private roster and no-access defaults; stale org target rejection; invalid team rejection; SQL-trigger-induced failure after earlier graph writes, asserting every person/mapping/membership/guardian/assignment/run/audit addition rolls back. This suite has not run locally (no dependencies or PostgreSQL installed). CI will run it independently once its database prerequisite passes. Focused type configuration inherits canonical aliases/target; no additional migration this iteration.

Local Windows / Node 26.13.0 after refactor: 27 native tests passed. Graph TypeScript parsed, canonical source imports resolved, and empty-input rejection was checked without entering a transaction. No claim of graph database correctness yet. No shared migrations or production changes. Quality gates remain Unverified.

Next: inspect composed-graph CI and fix failures; then add authenticated upload/preview orchestration with canonical SFV/season target mapping and begin integrating the existing importer interface. Keep source data and credentials out of this public repository.


## Authenticated Clubcorner preview in existing importer — 14 December 2026

**Verified prior revision:** 3c1a46ee1bdf9720939df5f51b3aa73af36f0921. CI run 49326520487 completed successfully, including actual composed-graph concurrent replay, stale-target detection, no-access/private-default checks and a trigger-induced late failure that rolled back identities, memberships, guardian links, squads, staff, functions, run records and audit. All schema/lint/type/native/CSV and identity-stage checks also passed.

**New UI/service increment, verification pending:** existing Mitglieder importer now offers Clubcorner-Dateien alongside the existing CSV template. The two-file flow calls a separately authenticated, read-only Server Action, displays source/role totals, proposed new/existing/review person matches, contact availability, unresolved registrations/assignments, authorised person avatars and 50-row response pages. No execution button or graph mutation is reachable from the preview action.

- Reuses importAccess: active tenant and the existing membership/person/contact/team permissions; denial occurs before reading either file or loading data.
- Combined multipart files bounded to 750,000 bytes beneath the existing Server Action body limit; both CSV layouts remain strict, UTF-8/Windows-1252 supported. 1–2,000 members and at most 12,000 supplemental player rows. This limit accommodates the supplied exports by their attachment sizes; their original contents/counts still have not been validated.
- Read snapshot loads only existing tenant-scoped Person, active TeamSeason, TeamExternalMapping and SFV configuration tables. No pending identity migration is required to use source preview. Provider, active flag, external season, team ID, seasonal link and tenant must all match. No team creation or guessed F/G consolidation.
- SFV API clubId must never be inferred to be the Clubcorner source club number. Until a distinct source namespace is configured, person matches are conservative name/DOB proposals; no stored external-ID match or import readiness is claimed.
- Same-name existing people with missing/conflicting birthdate are reviewed. Response rows omit private addresses, emails, guardian contact names, birthdates and AHV; contact presence is represented as a boolean/count. Source bytes are held only for processing; not persisted or logged.
- Each pagination call repeats authorization and source validation. Client edits clear stale previews. Missing/error/loading/populated states and recoverable denials are implemented. Existing CSV import behavior and navigation are retained.

Local: existing 27 native checks remain green and new service TypeScript syntax parses. New preview, snapshot-scope, Server Action authorization and jsdom file/pagination/source-switch/error tests are added but have NOT run locally because dependencies remain unavailable. Focused CI now includes all Clubcorner __tests__ and scoped lint for changed UI/action files. Existing Vercel build is the single application build path; no additional local build claimed.

Visual/UX/performance/product assessments: **Unverified**. No rendered browser/responsive inspection or acceptance of this UI yet. Existing style/component conventions were reused. The local packaged Next.js agent guide is absent with node_modules; existing server-action patterns and the official current Next.js use-server/authentication documentation were reviewed as fallback. The framework documentation does not constitute rendered verification.

Entry path after its associated Preview is ready: /dashboard/mitglieder?import=1 → Clubcorner-Dateien. Do not present an older Preview as verification of this revision. Next inspect CI/Vercel, correct failures, render the actual phone/desktop/ultrawide flow with synthetic files, then implement explicit role/member/guardian mapping and reviewed execution. Contact persistence, new guardians, source namespace configuration, original-data validation, complete synchronization/history and consent remain open. No shared migration, member import, campaign, or production operation.


## Explicit team review choices — 14 December 2026

**Verified baseline c864f66:** Clubcorner verification run 49330539762, route governance 49330539914 and design-system governance 49330539686 all succeeded. Vercel commit status succeeded with deployment AHG1YVjyM8pkiuBK2gt3z6Dsgoo3. The browser opened the intended member-import URL and reached /login; no authenticated page or responsive state has been inspected. Do not turn the green build/component checks into a visual or performance rating.

**New code, CI pending:** unresolved player, trainer and staff source team IDs/labels now have explicit current-tenant active-TeamSeason choices in the existing preview. Choices are parsed only after authentication and file-set checks, bounded to 500 items and 100 KB, checked against the current unresolved source catalogue and current active target IDs on every request. Unknown/foreign/inactive/duplicate/stale choices are rejected. Authoritative SFV matches cannot be replaced through these controls. Canonical provider mappings, permissions and profiles are never modified.

Explicitly reviewed a/b team grouping can propose one canonical team without duplicate assignment rows; original player registrations and external IDs remain intact. Trainer/staff kinds remain independent and original staff function is retained for further role review. Source team names are displayed alongside IDs when supplied. The catalogue displays up to 500 source groups and reports its total; blank-source, organisational, membership, guardian and staff-role reviews remain unresolved. No choices are stored as permanent mappings or carried across file/tenant changes.

Client changes mark the shown preview as stale until rechecked. Pagination submits the current review choices. File replacement clears them; reset is available. A stale server mapping resets the review choices rather than silently selecting another team. This still remains a read-only preview: no execution control is exposed.

Local Windows / Node 26.13.0: 34 native tests passed (previous 27 plus 7 explicit mapping cases); source-choice tests rechecked after improving labels. Preview/mapping TypeScript syntax parses. New UI submission/recheck and action/input-size cases were added and await CI; no local dependencies or app build available. Actual rendered visual/UX/performance/product ratings remain Unverified.

Browser authentication is now the concrete blocker to rendered review: the in-app preview has no signed-in session. Request normal user sign-in rather than changing credentials or granting access. Continue the actual source preview/phone/desktop/ultrawide inspection after sign-in. Next product work remains explicit membership/staff/function/guardian resolutions and distinct Clubcorner source configuration, then confirmed execution on an authorised isolated acceptance target. No shared migration, real import, email campaign or production operation.
