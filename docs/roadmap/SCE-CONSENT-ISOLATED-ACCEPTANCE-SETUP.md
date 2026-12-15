# Isolated consent acceptance

Status: 15 December 2026. Draft PR #1044, feature/clubcorner-consent.

## Approved installation

The user explicitly approved the exact hosted setup after the initial automatic approval rejection. The validated pinned STAGE baseline d3f334363561fef85a876c890fbef88d6c648eae and nine feature migrations were installed atomically: 337 tables. Baseline DDL SHA-256: 8a9d38f988ecc791069d7ef42fe9b6342a1085cc1b254d074b2576cebb6cdbb1.

Target: sportclubevo-acceptance (crimson-wave-79566060), branch sce-consent-acceptance-20261215 (br-silent-truth-b21et4s2), database sce_consent_acceptance_20261215. Restricted runtime role sce_consent_runtime_20261215 has no superuser, role/database creation, replication or neon_superuser membership. Existing databases were not modified.

Two fictional people, Sam Beispiel and Alex Beispiel, a demo template/policy and invitation are installed. The responder uses .invalid. Wording explicitly excludes consent for a real person.

Seven variables are installed as Secret in sportclubevo-webapp-stage, Preview / feature/clubcorner-consent only: SCE_CONSENT_SYNTHETIC_ENABLED, SCE_CONSENT_DATABASE_URL, SCE_CONSENT_SYNTHETIC_TARGET, SCE_CONSENT_CODE_SECRET, SCE_CONSENT_SYNTHETIC_INBOX_KEY, SCE_CONSENT_SIGNING_PRIVATE_KEY, SCE_CONSENT_VERIFICATION_KEYS. Dedicated client and connection isolate tests from the application's DATABASE_URL. No real outbound email or live collection is enabled.

## Observed deployed results

- The invitation fragment is removed before requests; private identity is shown only after mailbox verification.
- Code request writes an encrypted private synthetic inbox entry; verification opens the declaration.
- Explicit guardian/name/authority/intent answers produced an accepted declaration and automatic authority proof without a fictitious staff reviewer.
- Nine purposes started unselected; mixed consent/refusal review displayed the correct mappings.
- The first save returned a retryable failure. Read-only database verification found zero decisions and zero receipts: no partial choice history was committed.
- Revision 1f14f2b4fab91c36dd9dd0d6666e7a257177a8a5 deployed and passed all three workflows. The serializable write transaction now has an explicit 15-second budget; its PostgreSQL regression deliberately delays validation beyond the former five-second default. Safe synthetic-only diagnostics expose only allowlisted Prisma codes and elapsed time.
- The next browser attempt correctly rejected an expired proof instead of saving. A fresh mailbox verification and successful receipt download/verification remain required; do not mark deployed acceptance complete.
- Both Ich bin unsicher options were removed; the deployed preview now offers SELF/GUARDIAN and NO/YES only. Legacy server values remain conservatively handled.
- Deployed input geometry was checked at phone width: 48-pixel control minimum and 16-pixel font. No 9.5/10 quality/performance score is claimed.

## Remaining gates

Complete fresh deployed submission, receipt download, independent verification and tamper rejection; compare saved history to submitted choices. Test inbox encryption is renewed only in this branch-scoped synthetic environment when the private runner key is unavailable; existing expired synthetic messages are not evidence of fresh delivery. Preserve signing keys and their identity across builds. Never publish private keys, tokens, code secrets or database credentials.

Live release still requires approved policy, staff review UI, separate privacy acknowledgment, verification-key distribution, audit permissions/purge scheduling, international onboarding checks and measured quality/performance. No STAGE merge or production release is authorised here.

## Independent synthetic receipt verification

The configured synthetic preview publishes public Ed25519 keys at /api/public/consent/[tenantId]/verification-keys. This route is unavailable outside the configured synthetic tenant, feature branch and exact origin, uses no database and exposes no private material. It preserves the configured signing key identity across builds; the receipt never supplies its own trusted key.

Obtain the registry independently from the known platform origin and retain it with the downloaded receipt. Run on Node 24 or later:

`node scripts/consent/verify-receipt.mjs RECEIPT.json TRUSTED-KEYS.json TENANT_ID`

The command performs no network requests and exits nonzero on invalid/unreadable inputs, wrong tenant, altered contents, duplicate/unknown keys or private key material in the registry. A valid result establishes a platform integrity seal, not a qualified responder signature. Durable production key publication, archival and revocation governance remain a release gate.
