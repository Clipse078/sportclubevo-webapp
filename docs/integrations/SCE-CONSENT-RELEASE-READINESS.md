# Consent release configuration and acceptance - 15 December 2026
## 20 December 2026 — Combined synthetic acceptance and live-runtime boundary

## 22 December 2026 — Accepted CSV snapshot is authoritative; ClubCorner removed as release dependency

Owner explicitly accepted the previously supplied CSV pair as the authoritative membership/contact snapshot and removed the requirement for fresh ClubCorner exports or external ClubCorner revalidation for the consent release. ClubCorner remains an optional import adapter, not an operational dependency after ingestion. New files are only required for actual membership/contact updates or a separately authorized import. This supersedes the earlier 14 December historical-only/fresh-pair release requirement. Preserve source provenance and original accepted bytes securely; no new import, export, deletion, contact rewrite or live delivery is authorized.

Continue internal SCE import integrity, exact tenant/subject/contact binding, duplicate/replay handling and recipient eligibility checks. Individual unresolved, missing, conflicting or ambiguous contacts remain held for explicit correction/review; an accepted CSV does not prove authority or media consent. The Clubcorner import verification CI workflow remains an internal regression suite, not a requirement for a fresh source connection. No waiver of recipient safety or policy checks.

PR #1085 exact head `8af8958a03cc90f8efb3f778ec0c7dae1e000cf3`: all four workflows and Vercel Preview green, 38/38 Vitest files and 224/224 tests. Synthetic responsive lab at 11 CSS widths 320–5120 px passed; click-to-focus + two animation frames 28–66 ms (median 35 ms, lab only). Signed-in isolated acceptance and independent end-to-end score ≥9.5/10 remain release gates; browser origin review timed out. Provider conditionally approved subject to privacy/DPA, actual minimal-access/bounce/retention decisions remain pending. No merge/promote before the release gates; both approved test emails only after clearance. Member distribution, reminders and scheduled sends remain disabled.

Draft #1061 integration baseline `b0be0e93bb92cfbf5964acc7a65a532da1f9d2e3`: all four exact-head CI workflows passed, including 429 native import/planning checks, 205 Vitest tests, 50 composed PostgreSQL checks, additive migration and immutability checks. Receipt download in simulated CI Chromium: 15 observations across 320–5120 CSS px, 25–55 ms, median 40 ms, all below the 300 ms budget. Not hosted or field evidence.

The new live runtime guard requires exact NODE_ENV=production as well as VERCEL_ENV=production, and the same canonical tenant identifier as public receipt verification. The exact combined baseline accepted a missing NODE_ENV; the new regression fails before the change and passes after. 23 related synthetic Node 24.24.0 checks passed (live runtime, invitation runtime, public registry/configuration, synthetic campaign). One generated synthetic tenant, 20 warmups and 200 interleaved valid evaluations per revision locally, no network/DB: baseline median/p75/p95/worst 0.160/0.226/1.478/3.830 ms; candidate 0.158/0.189/0.432/3.640 ms. Service-only budget <5 ms p95, provisional; no final 9.5/10 score.

A syntactically valid dormant configuration is not activation approval. No environment values, provider request, real data, credentials or deployment changes were made.

## Verified checkpoint

PR #1044, feature/clubcorner-consent. d9f074616 passed all three CI workflows, including the audit migration/immutability and real PostgreSQL preparation rollback/concurrency checks. The prior audit fixture failure was PostgreSQL parameter inference in the test INSERT; explicit text casts corrected it. No application constraint was weakened.

Read-only browser inspection reached MD's projects / sportclubevo-webapp-stage even though this connection's Vercel API grant could not. The connector returned 403, team authorization returned 404 and its team list was empty. The existing browser session remained signed in. No access/security setting or secret value was changed/revealed.

The project's filtered SCE_CONSENT_ list contained seven existing branch-scoped synthetic variables: SYNTHETIC_ENABLED, SYNTHETIC_TARGET, DATABASE_URL, CODE_SECRET, SIGNING_PRIVATE_KEY, VERIFICATION_KEYS and SYNTHETIC_INBOX_KEY. Each is in Preview for feature/clubcorner-consent. No live consent/outbox configuration appeared in that project list. Searching SCE_CLUBCORNER returned no results. This is metadata/presence evidence for this project, not a validation of secret values or every Vercel project.

The deployed branch-alias public verification-key endpoint returned SCE-CONSENT-VERIFICATION-KEYS-1 for sce-consent-test-20261215, containing its public Ed25519 key only. The branch alias is mutable; this is a deployed registry smoke check, not revision-pinned signed-in campaign acceptance.

## Isolated database update completed

Project sportclubevo-acceptance (crimson-wave-79566060), branch sce-consent-acceptance-20261215 (br-silent-truth-b21et4s2), database sce_consent_acceptance_20261215.

Before the change: exactly one synthetic tenant, two people, no users or tenant memberships; outbox, self-contact routing and campaign audit tables were absent. The database identity and absence of non-synthetic tenants were rechecked inside the migration transaction. Eight exact committed additive migrations, 20261215160000 through 20261215230000, were applied together with bounded lock/statement timeouts. Their source was d9f074616, not a reconstructed schema or db push. The first transaction attempt rejected multi-statement prepared inputs and left no outbox table; the verified retry split statements correctly and committed atomically.

Post-checks confirm the campaign audit and self-contact tables, both preparation columns and enabled append-only/no-truncate audit triggers. No live member import, provider request, production/main acceptance database migration or production environment update occurred. This was the explicitly isolated synthetic database only.

The public runtime uses SCE_CONSENT_DATABASE_URL. Admin sessions and campaigns use the main Prisma DATABASE_URL. Updating the former alone does not isolate or enable signed-in admin acceptance. This database has no staff login/membership fixture yet; do not claim signed-in campaign UAT.

## Code changes for live configuration

The existing verification-key route now supports a strict production tenant/origin-bound public registry. Retained public keys remain available when collection/sending are paused, without requiring or returning private signing keys. Invalid targets, preview contexts, synthetic tenants, private material and non-Ed25519 keys fail closed. The independent receipt verifier and live registry share the existing live runtime's twenty-key bound.

Run the offline configuration inspection in the intended server environment:

```powershell
node scripts/consent/check-release-configuration.mjs TENANT_ID
```

It reports required variable names/presence, binding validity and actual activation states. It neither prints values nor connects to a database/provider, changes variables or activates anything. Configuration validity is not release approval. Missing/invalid configuration exits 1. The missing-settings smoke test did so without exposing secrets.

## Concrete configuration plan

| Area | Settings / required evidence | Activation |
| --- | --- | --- |
| Target and immutable policies | SCE_CONSENT_LIVE_TENANTS: exact tenant, canonical HTTPS origin, approved template/authority IDs and hashes, approval reference; verify against the target database | Prepare only after target/policy review |
| Code verification | SCE_CONSENT_LIVE_CODE_SECRET: independently generated canonical 32-byte secret | Never copy synthetic secrets |
| Receipt signing | SCE_CONSENT_LIVE_SIGNING_KEY_ID, SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY, SCE_CONSENT_LIVE_VERIFICATION_KEYS; retain old public keys as required | Public verification survives collection pause |
| Encrypted invitations | SCE_CONSENT_INVITATION_KEY_ID and SCE_CONSENT_INVITATION_KEYS; retain decryption keys for pending deliveries | Preparation only until sending is approved |
| Provider | Existing verified EMAIL_FROM and RESEND_API_KEY; provider read permission via SCE_CONSENT_PROVIDER_READ_KEY or the existing key; check sender/domain/tracking and suppression/delivery access | No verification email to real members during setup |
| Reminders | SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS, SCE_CONSENT_REMINDER_MAX_COUNT | Separate approval/enabling from original invitations |
| Import adapter | SCE_CLUBCORNER_LIVE_TARGET: exact tenant/database, independently verified Clubcorner namespace, original source hashes and approval reference | Do not infer source club number from SFV API IDs |
| Retention | Defined purge operation/schedule, ownership and key lifecycle for expiring private/encrypted operational material | Still pending; no invented completed schedule |

Keep SCE_CONSENT_LIVE_ENABLED, SCE_CONSENT_LIVE_DELIVERY_ENABLED, SCE_CONSENT_INVITATION_SEND_ENABLED, SCE_CONSENT_REMINDER_SEND_ENABLED and SCE_CLUBCORNER_LIVE_ENABLED disabled until their respective release decision.

## Remaining acceptance and release decisions

1. Configure a genuinely isolated full-app admin Preview with synthetic staff/session fixtures and a compatible synthetic campaign adapter. The synthetic campaign runtime is now implemented; configure the isolated Preview before signed-in checks. Do not spoof VERCEL_ENV or enable real-provider sending to pass Preview tests.
2. Exercise authorized, denied, revoked and foreign-tenant sessions; full import holds/replay; adult/guardian routing; atomic preparation; approval retry/expiry/history; cancellation recovery; selected reminders and provider-unknown states.
3. Run the public mailbox/declaration/Yes-No/withdrawal/receipt journey with synthetic delivery and independently retrieved public verification keys.
4. Measure actual signed-in layouts and performance at the manifest's phone/desktop/ultrawide conditions. The independent 9.5 gates remain Unverified.
5. Resolve the real source exceptions and approve policy/provider/key/retention values, then review the exact shared migration and release plan. No STAGE merge or production promotion is authorized by a passing check alone.

New registry/preflight code: 19 focused local registry/receipt/runtime checks passed. Full local TypeScript/lint completion was interrupted by workspace disconnection; current-head CI must supply final verification. The existing 278-check audit/campaign checkpoint is already CI green. No new UI markup is included.


## Synthetic campaign runtime checkpoint

Preview campaign preparation/approval can now use the existing strict synthetic runtime without production activation. The main DATABASE_URL must match the synthetic database hostname, port and decoded database name; non-public schema overrides fail closed. Only the configured synthetic tenant, branch and canonical origin are accepted. Add branch-scoped SCE_CONSENT_CAMPAIGN_ACCEPTANCE_TARGET with exactly tenantId, templateVersionId and templateWordingHash; use the approved synthetic template above the database boundary. Existing approved template and authority hashes are rechecked against the database.

The outbox key is derived with HKDF from the existing synthetic inbox key, scoped to tenant/origin and separate from the parent secret. Preparation rejects non-reserved mailbox domains and selections outside 1–25. Both delivery flags remain false; synthetic provider checks return UNKNOWN and delivery throws before any provider request. This checkpoint supports preparation, approval and cancellation acceptance, not simulated invitation/reminder delivery.

Local verification: 19 focused native checks passed, focused TypeScript and changed-file lint passed. Seven new runtime checks are included in CI. No UI markup changed; signed-in visual, performance and manual acceptance remain Unverified. No Preview environment or staff-account change was made. Next configuration requires branch-only main DATABASE_URL/DIRECT_URL to the isolated database, synthetic staff/session fixtures, the exact acceptance policy target and acceptance auth origin. Keep all real sending disabled.


## Full-app Preview isolation setup

User approved configuring the feature/clubcorner-consent Preview. Added branch-only DATABASE_URL and DIRECT_URL for the existing isolated synthetic database, the exact campaign acceptance target, APP_ENV=preview, canonical APP_BASE_URL/NEXTAUTH_URL and explicit false live/invitation/reminder delivery flags. Credentials were transferred with the native clipboard between Neon and Vercel, without logging their values. Production and other branch scopes were not changed.

Redeployment H1ET6dcZsfBjvEDujQ2jLFhJ8tQ3 reached preflight and failed because inherited STAGE identity variables conflicted with the isolated database. Added branch-only PREVIEW data identity and matching data/isolated fingerprints; the inherited STAGE_DB_URL reference is overridden with a whitespace value, normalized to absent by both preflight readers. The existing isolated Preview validator now also accepts the strict synthetic campaign runtime (exact branch/tenant/origin/policy/keys/database and all sends disabled), while retaining independent fingerprint, direct URL and no-shared-STAGE-reference checks. Ordinary Preview/STAGE rules remain intact. Forty focused preflight/public-action checks passed, including eleven synthetic isolation drift rejections. No staff login/membership fixture exists yet; deployed acceptance remains pending the corrected build.


The corrected isolation build 6ubjzAEGeZMxnKA1HbVdaJAcXrak matched the data fingerprint but still rejected the synthetic runtime. Added default-port canonicalization (omitted and explicit PostgreSQL 5432 are the same endpoint), build-time validation when NODE_ENV is not yet supplied before Next starts, and redacted boolean binding diagnostics. NODE_ENV=test/development and non-default port drift still fail closed in campaign runtime. Forty preflight and eight synthetic runtime checks pass locally. Final deployed status must be recorded after the new build.


## Synthetic staff acceptance fixtures

The approved isolated branch/database was rechecked: exactly one ACTIVE synthetic tenant, two people, zero users/memberships before setup. A guarded atomic transaction added two .invalid login fixtures, their linked people, two exact-tenant roles and memberships. Operator permissions are people.view, people.contact.view, consent.link.issue, consent.evidence.verify and consent.audit.view; the restricted account has only people.view. No platform role or real account was created.

Native browser inventory timed out and the in-app browser webview failed to attach. A local attempt to run the actual credential/permission services against Neon failed at connection setup (ENOTFOUND), while the Neon connector remains reachable. These failures are infrastructure limits, not passing acceptance. Both fixture users and memberships were disabled after setup; a guarded query confirms zero active fixture users/memberships and zero platform roles. The temporary credential/connection file and one-off local probe were removed. No login or campaign UI acceptance is claimed.

Added lib/consent/__tests__/staff-access.postgres.test.ts to the existing PostgreSQL CI suite. It exercises actual password authentication, exact session permissions, consent actor attribution, restricted and foreign-tenant denial, impersonation rejection, immediate membership revocation and inactive-account rejection, then verifies its entire fixture transaction rolled back. It accepts only explicit local clubcorner_test URLs, never Neon/STAGE/production. Local lint passes; the test skips locally because no disposable PostgreSQL URL is configured. CI must supply execution evidence.

Remaining roadmap: signed-in deployed staff/campaign checks; public consent/withdrawal/receipt journey; source exception decisions; live policy/provider/key/retention setup; measured layout/performance and user final acceptance; exact release approval before import or sending activation. Real sending remains disabled.


Staff fixture CI correction: the initial negative-password test appended text beyond bcrypt's 72-byte input boundary (two concatenated UUIDs already totalled 72 bytes). The fixture now uses one UUID and changes its prefix for the negative case. Rollback handling preserves original assertion stacks. This is a test-fixture correction; no authentication rule was relaxed. Browser control briefly recovered, but its transport closed during synthetic login and the workspace became unavailable; no login outcome was verified. The Neon connector re-disabled both fixture accounts/memberships and confirmed zero active users/memberships. Current-head CI must verify the corrected scenario.


## 20 December — Pending retention and provider acceptance decisions (no approval inferred)

A valid configuration check does not establish a retention policy or authorize provider access. Record decisions with an accountable owner, exact tenant and effective policy/version, written approval reference, evidence and review date. Do not use synthetic operational durations as a real retention period.

| Material | Current technical boundary | Required decision and rehearsal |
| --- | --- | --- |
| Email challenges, mailbox sessions and rate buckets | Code/session expiry and invalidation limit use; rate buckets have expiry. Expiry alone is not deletion. The proposed returning-mailbox authority protection (#1058) uses historical verified challenge records; a missing historical binding must require fresh review. | Decide separate short-lived operational and retained verification-evidence periods. Confirm dependencies and re-review consequences; test deletion only in disposable synthetic data. |
| Invitation links and delivery envelopes | Links expire/revoke; delivered or safely cancelled envelopes are cleared; retry/uncertain states require evidence and manual review. | Approve pending/uncertain resolution and encrypted-envelope/key retirement rules; never destroy the ability to resolve uncertain attempts by an unreviewed purge. |
| Provider checks and delivery/approval audit | Exact original and latest recipient/delivery/suppression evidence is required before reminders. Provider access and activation are not approved by a key's name. | Verify domain/sender, approved minimal read permissions, actual documented response contract, suppression, event retention and provider-side deletion separately. No live calls or credentials in synthetic tests. |
| Authority declarations, decisions and sealed receipts | Subject/actor/policy/wording/choice proof chain is linked; signed receipts contain verified email and identity evidence. Historical signatures need matching retained public keys. | Approve retention and deletion rules for each evidence class, disputes/legal holds, access and backup recovery, public key lifetime. Rehearse referential constraints and receipt verification; avoid unapproved alteration of immutable evidence. |
| Encrypted receipt audit metadata | Optional capture uses explicit retention expiry and decryption rejects after expiry; expiry checks are not a scheduled purge. | Decide collection need, period, authorized readers, deletion verification, backup/key lifecycle and owner. Do not invent IP capture approval. |
| Current and archived import contact snapshots | Current contacts-only provenance requires exact reviewed source associations (#1054); unlinked old snapshots/held identities grant no route. | Approve source file/snapshot retention, raw contact access and removal of stale provenance with independent route re-review. |
| Synthetic acceptance fixtures | Isolated, fictional-only temporary access is revoked after tests; previous passwords and connections may not be reused. | Verify cleanup at the end of each authorized isolated test and remove test artifacts according to approved QA policy. |

**Release still blocked:** no retention periods, deletion schedule, provider permissions, exact live configuration, owner policy approval or operational release is supplied by this draft. Before any purge, prepare a redacted count-only plan from an expressly authorized target, preserve hold/current-evidence dependencies, pin migration and code SHAs, rehearse on a disposable synthetic clone, obtain separate approval, and verify cleanup without exposing identities. No schedule or database deletion is added here.

The provider adapter now limits each response to 262144 decoded bytes, cancels oversized streams and rejects malformed UTF-8 before interpreting evidence. It retains the exact previous suppression, original/latest single-recipient, no-CC/BCC and event requirements. These synthetic regressions do not establish the actual provider response shape or grant read/send permission.

Provider evidence must also be unambiguous at the JSON source level, as with receipt verification. Repeated object members (even when escaped to the same key) make the bounded response UNKNOWN; no suppression absence, single-recipient or confirmed delivery can be established from ambiguous JSON. No provider credentials or network acceptance were used to test this safeguard.

## 22 December — Provider retention boundary and consent release decision (approval pending)

Resend's published [data storage and retention information](https://resend.com/security/gdpr/) states that transactional email content and logs on standard Free/Pro/Scale plans are retained for 30 days; Enterprise retention may differ. It reports US data storage, independent of the chosen sending region, and describes Swiss transfer terms. The live team plan, DPA and approval reference must be verified by the accountable owner; no legal sufficiency or live account setting is inferred. Provider-side early deletion is not a normal individual-email API capability. Do not put real consent evidence, raw contacts, personal identifiers or secrets in repository records.

The published [API key scopes](https://resend.com/changelog/new-api-key-permissions) are sending-only and full access; a variable named SCE_CONSENT_PROVIDER_READ_KEY is not proof of a read-only credential. Do not create or broaden a key to pass acceptance. Verify the actual least-privileged available access with the owner, including the blast radius of full access and a team isolation decision if needed. Keep existing provider flags unchanged and reminders/distribution disabled. No live provider access, suppression changes, mail or credentials were used for this review.

Provider [suppression behavior](https://resend.com/docs/dashboard/emails/email-suppressions) applies at team level to hard bounces, complaints and manual holds. Preserve suppression, no automatic removal, no inferred replacement address. Delayed, sent-only, absent/malformed, restricted, rate-limited or unavailable records remain UNKNOWN; no automatic resend or send-attempt consumption. Existing provider handoff verification requires the exact original and latest available reminder, one To address, empty CC/BCC and known delivery events. A later delivered reminder cannot substitute for an unavailable original. A 404 or 410 is not proof of why the record disappeared, nor proof of delivery. If either record becomes unavailable due to log expiry or otherwise, hold the reminder for accountable review. Do not extend the provider-dependent campaign reminder lifecycle beyond independently verified evidence availability without a separately reviewed durable event-evidence design.

### Required decisions before live distribution or reminders

- Provider owner: exact authorized team, verified sender/domain, transfer/DPA review, retention plan, tracking settings, minimal access and synthetic account test evidence. Reject scope expansion until separately approved.
- Bounce and complaint owner: hold hard bounces/complaints/suppressed and uncertain results; update source contact only after human review, never automatically clear provider holds; document escalation and suppression-removal authority. No real-member messages or corrective suppression operations in QA.
- Retention owner: agree a data-class inventory, explicit retention trigger/period and accountable owner for operational challenges, verified proof dependencies, outbox/uncertain attempts, receipts/audit/keys, import snapshots, provider records, backups and disputes/holds. Expiry is not deletion. Before a purge, document redacted count-only dry-run, exclusion of still-needed verified authority evidence and unresolved deliveries, restore/receipt verification, disposable synthetic rehearsal, explicit approval and after-count evidence. No deletion schedule, new collection or irreversible operation is authorized by this draft.
- Isolated acceptance: verify current provider documentation contract against an expressly approved synthetic provider account before opening any live sending gate. A simulated response is not operational provider acceptance. Owner release and independent performance gates stay separate.

### Synthetic regression evidence

Exact STAGE baseline cac71296ff48079cc845d262228ff086474152da. Node 24.24.0, offline fixed-origin adapter with injected synthetic fetch only. All 25 provider tests passed, including a new eight-case matrix of original/latest message 404/410 with not-found or valid-looking delivered JSON; every case returns UNKNOWN and makes only bounded GET calls. Neither original nor latest evidence can be replaced by a different record. Runtime implementation, request counts and dependencies are unchanged; this added test is not a hosted or independent performance score. No member data, network, provider key, email, database or config change. CI and operational provider approval remain pending. The PR #1085 signed-in/independent performance and release hold remain separate.

Owner decision, 22 December: Resend conditionally approved in principle, explicitly subject to the club privacy/DPA review; no broader key, no reminders/distribution activation. Prepare only a [count-only retention proposal](SCE-CONSENT-RETENTION-PROPOSAL.md); no purge or collection change. The 14 December CSV pair is authoritative under the subsequent owner decision; fresh exports are not a software-release dependency. Operational provider acceptance, actual plan/scope, binding approval, final periods and release remain pending.
