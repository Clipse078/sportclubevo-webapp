# Durable consent invitation outbox

This package implements server-internal persistence and delivery services, an additive table migration and focused tests. It does not activate a campaign, add a public sender or install production settings.

Preparation requires consent.link.issue and current tenant context supplied by the trusted session authorizer. Recipient email is loaded from the active responder record; a different subject requires an existing same-tenant guardian contact association. This is routing, not proof of authority. The callback inside issueConsentInvitation rechecks email, unresolved authority holds and approved CLUB_MEDIA wording, and writes an encrypted email in the same transaction as the token-hash invitation. A callback failure rolls back issuance. No raw token is returned from the preparation service. A campaign key plus exact subject/responder/version/hash/email/origin/sender gives a stable dedupe key; siblings and different responders are never merged by email.

AES-256-GCM binds ciphertext to tenant, delivery, invitation and expiry. Includes the exact sender, recipient, subject, text and HTML needed to keep retries identical. A key resolver supports retained decryption keys. No secrets, email addresses or message bodies enter logs or error strings.

Sending is a separate explicit service call with deliveryEnabled=true and fresh consent.link.issue authorization. It claims one row under a database lock and short lease. It rechecks invitation revocation/expiry, active people, approved template, current recipient and association. Sent rows do not resend. Uncertain attempts reuse the same immutable body and provider idempotency key, at most three attempts and only within 20 hours of first attempt; later cases become HELD for manual investigation. The provider window is 24 hours (Resend source below); application logic deliberately uses a shorter window. Expired invitations cannot send. Ciphertext is cleared after confirmed delivery or expiry. Retention/purge scheduling for held/abandoned items is still an operational gate.

The existing SCE mailer adapter preserves its provider/side-effect settings. No timer, route or campaign UI invokes delivery in this package. Migration deployment, generated Prisma types, PostgreSQL integration and bulk preparation/send UI remain required before campaign activation. Local store tests use an in-memory adapter and do not establish actual database concurrency.

Source: https://resend.com/features/email-api (consulted 15 December 2026). Retry deduplication is time-limited; no permanent exactly-once delivery guarantee is claimed.

Validation: 19 local native checks passed across outbox encryption/delivery state behavior and invitation issuance, including rollback of issuance when outbox persistence fails. PostgreSQL migration validation is included in the existing isolated baseline CI step by appending the new migration. No migration has been applied to shared STAGE or production by this work.

Local Prisma schema validation passed using the bundled project Prisma CLI. This is schema validation only, not evidence that the new migration has been deployed.

### Person profile send evidence
The invitation envelope still clears at confirmed handoff. A separate nullable, bounded recipient-only encrypted envelope uses a distinct domain separator and binds tenant, delivery and invitation. It is written only with SENT, sentAt and provider confirmation. Historic rows are not backfilled from current addresses. Only viewers authorized for contact data receive the decrypted mailbox from the subject-scoped profile loader. Key retention/rotation and recipient-evidence purge must be included in the operational retention policy; removal of the ciphertext leaves send status and timestamp intact. No new delivery trigger or provider call is introduced.
