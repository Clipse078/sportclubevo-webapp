# Public consent route checkpoint

## Registered entry points

- Page: /public/consent/[tenantId]#token=INVITATION_TOKEN
- API: POST /api/public/consent/[tenantId]

The page consumes and removes the fragment before its first API request. It does not use browser storage or a token query string. The API derives policy/subject/responder scope from server-owned configuration and verified records; the existing strict HTTP journey boundary controls JSON, origin, throttle, session and choices.

## Default state and acceptance-only runtime

All tenants are unavailable by default. This checkpoint supports isolated synthetic acceptance only. There is no live-mail provider or configuration value that enables real-member collection.

Activation requires every condition:

- SCE_CONSENT_SYNTHETIC_ENABLED=true.
- VERCEL_ENV=preview and VERCEL_GIT_COMMIT_REF=feature/clubcorner-consent. Production and the test process environment are rejected.
- Tenant ID begins sce-consent-test- and matches the single configured target.
- The dedicated runtime SCE_CONSENT_DATABASE_URL names an explicitly matching Neon host and a database named sce_consent_acceptance_*. No shared database was created or changed by this checkpoint.
- SCE_CONSENT_SYNTHETIC_TARGET is a strict JSON object with tenantId, origin, databaseHost, databaseName, policyVersionId, policyWordingHash and keyId. Origin must be an exact HTTPS origin. The request URL must match it.
- SCE_CONSENT_CODE_SECRET and SCE_CONSENT_SYNTHETIC_INBOX_KEY are distinct provisioned 32-byte base64 keys.
- SCE_CONSENT_SIGNING_PRIVATE_KEY is a stable Ed25519 PEM key. SCE_CONSENT_VERIFICATION_KEYS maps stable IDs to public PEM keys, includes the active key, and may retain old verification keys. The active key must match the private key. Never put private keys or code/inbox secrets in NEXT_PUBLIC variables, source, logs or receipts.

The fixture assessment deliberately permits synthetic subject-rights facts. It must never be reused for a live-member runtime. Real collection requires separately approved rights/authority assessment, privacy acknowledgment, review UI, delivery policy and release review.

## Database isolation

The public synthetic runtime uses its own SCE_CONSENT_DATABASE_URL and bounded two-connection client. It never reuses or overrides the main application's DATABASE_URL client. A missing dedicated URL denies access even if the main application points at an acceptance database. This lets public-flow acceptance run without changing the signed-in application's data source.

## Shared abuse limits

Atomic PostgreSQL counters enforce bounded per-tenant/per-invitation fixed windows across server instances. Token identifiers are HMAC derived. A database failure denies access; there is no in-memory fallback. Code issuance, verification and session access have separate limits in addition to the public request and tenant-wide limits. Expired rate buckets may be purged after expiresAt.

## Private test delivery

Codes are encrypted using AES-256-GCM in PersonConsentSyntheticDelivery. Only .invalid recipients in the synthetic tenant are accepted. No SMTP, Resend or other outbound network delivery runs. There is no public inbox or code-read endpoint. An authorised acceptance runner can read/decrypt a fixture message privately before its expiry. Expired test inbox rows must be purged by the acceptance cleanup.

## Validation

Native tests cover disabled/production/wrong-branch/wrong-database/wrong-tenant/key failures, no DB access on disabled or wrong-origin requests, private inbox encryption and bounded SQL counters. PostgreSQL checks drive the configured HTTP handler through send-code, cookie verification, declaration, choices, signed receipt and exact retry; verify injected subject rejection; and test simultaneous rate-limit requests. DOM checks cover fragment consumption under StrictMode, absence of browser storage and the registered POST delegate.

Route governance includes the new public page and API without claiming authenticated visual verification. No shared migration, real collection, real email, external campaign or production deployment has been performed.

## Prepared target — 15 December 2026

A separate branch, sce-consent-acceptance-20261215 (br-silent-truth-b21et4s2), and initially empty sce_consent_acceptance_20261215 database were created in the existing sportclubevo-acceptance project (crimson-wave-79566060). Existing databases were not modified. Compute is capped at 0.25 CU with five-minute idle suspension. Schema and fixture installation, least-privilege runtime role, private preview secrets and deployed acceptance are still pending.

CI verifies the pinned STAGE baseline at d3f334363561fef85a876c890fbef88d6c648eae plus all nine additive feature migrations in a disposable transaction. It exports the validated baseline DDL with a SHA-256 marker for installation into the empty isolated database. No database URL, role password, signing key or test code is emitted by that export.
