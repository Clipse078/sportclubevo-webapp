# Consent deployed acceptance — 16 December 2026

## Deployed checkpoint

Preview deployment Dvrsduer291rjJ8cCvuQYboH5XbH is Ready, source a0251b8fd4594156d3117e922d77cf09148829dd, branch feature/clubcorner-consent. The canonical branch origin was used for signed-in checks. All three GitHub workflows passed on that source, including 156 Vitest cases and PostgreSQL verification.

Only the one-tenant synthetic database sce_consent_acceptance_20261215 on br-silent-truth-b21et4s2 was used. Four fictional directory people include two temporary staff fixtures. No real membership or email delivery was involved.

## Results

- Staff sign-in, recipient review and reserved .invalid guardian routing passed.
- Directory-only staff could view the directory but not the campaign controls. Revoking membership removed directory access on reload.
- Campaign preparation initially failed closed: the legacy synthetic authority policy had no privacy notice. No delivery or campaign audit records were created by the rejected attempt.
- Preserved the approved v1 policies. Added an approved authority policy v2 with explicit synthetic privacy wording and bound it in branch-only Preview settings. The approved single-choice media template is v2. No approved wording was edited.
- Deployed preparation then created one encrypted delivery without sending. Explicit approval displayed its 30-minute expiry and persisted an APPROVED audit event.
- Reloading the page and loading the preparation history recovered that same campaign.
- Existing response history was classified as answered and excluded from reminders. This does not establish positive reminder delivery acceptance.
- Explicit cancellation succeeded. Read-only database verification found state CANCELLED, attempts zero, encrypted envelope cleared, invitation revoked, and a separate CANCELLED audit event. The prior approval event remained.
- Live collection and all real sending flags remain disabled. No STAGE merge or production promotion.

## Read-only database policy check

Run with already provisioned runtime configuration:

`node scripts/consent/check-database-policies.mjs TENANT_ID`

The command never enables flags or writes policies. It validates the configured runtime, connects using DATABASE_URL, and performs two bounded SELECTs in a repeatable-read, read-only transaction with a ten-second statement timeout. It checks tenant/approval scope, exact canonical hashes, locales, a unique approved CLUB_MEDIA template and the authority privacy notice. Output contains check booleans and tenant identifier, never wording, connection strings, tokens or private keys. A pass is not release authorization or a provider test.

Six regression cases cover the observed missing-notice failure, missing/stale/tampered records, foreign tenants, draft/retired policies, ambiguous selection, bounds and output redaction. They pass locally. A snapshot read through the Neon connector of the actual corrected approved policies also passes the checker. Direct local database access is unavailable, so the standalone command's network path remains unverified; missing configuration exits nonzero with a generic error.

## Remaining gates

Fresh public mailbox verification and successful single-choice submission, receipt download, independent verification, tamper rejection, withdrawal and positive reminder cases remain open. Current positive campaign checks used one contact, not a scale or concurrency dataset. Real source exceptions, production policy/configuration/provider/key/retention readiness and release review remain open.

Independent visual, UX, overall and performance scores remain **Unverified**. This smoke test does not establish field Core Web Vitals, p95 backend latency or the required phone/desktop/ultrawide performance budgets.


## Fresh public submission and mobile follow-up

On Preview AxgRtVS3pQJqrvcCvBJcuepLWcbL, source ce2d7b03308130a2d0dc4b41fac32249c0cf9325, the fresh account-free journey passed mailbox verification, explicit guardian declaration with separate privacy acknowledgment, initially unselected CLUB_MEDIA Yes/No choice, review and save. The receipt success screen appeared. Read-only Neon verification confirmed one accepted declaration, one v2 receipt and nine decision-history rows matching that receipt: six club media purposes GRANTED; sponsor advertising, separate names and internal publication DENIED. All three workflows passed on ce2d7b03.

The private synthetic inbox key was renewed in this Preview branch only; signing keys and their identity were preserved. Temporary staff users remain disabled and send attempts remain zero.

The browser receipt-download call stalled and was interrupted. Downloaded-file acceptance, a fresh public registry fetch, withdrawal and a new No response remain open. A database-exported, wholly fictional signed receipt and the separately archived known-origin public key are now regression fixtures; CI independently verifies the signature, mappings and tamper/wrong-tenant/key-substitution rejection. This is distinct from proving the browser download.

At 320 CSS pixels, the public email entry showed no horizontal overflow but its code button measured only 36px high. Reuse the existing public-form action class on request/verify/new-code and declaration submit buttons for the shared minimum 44px touch target. Apply the shared title class to the email step. Candidate phone/desktop/ultrawide rendering and performance remain unverified: local command execution and browser control became unavailable because the environment supplied incompatible sandbox paths. No numerical quality score or downloaded-file pass is claimed.
