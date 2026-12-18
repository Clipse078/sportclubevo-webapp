# Declaration-to-receipt integration checkpoint

The feature branch now has a connected public-journey component, strict HTTP journey boundary, browser transport and concrete server service adapter. The server derives people, invitation, template, policy and authority scope; public answer bodies cannot supply them.

## Connected behavior

- Canonical-email code delivery and verification reuse the existing one-use challenge service. Verification sets a scoped Secure/HttpOnly/SameSite=Strict cookie. Invitations stay in transport memory rather than browser storage.
- Exact approved declaration wording, typed name, independent authority and intent confirmations, and a known-objection answer precede the nine independent media choices. Nothing is preselected. Uncertain authority and objections enter club review.
- Automatic authority evidence references the immutable declaration and optional actual staff-review record. Automated verification is not attributed to the policy approver. Unresolved holds and changed/rejected reviews are checked again during saving.
- A different representative cannot grant a purpose over the current representative denial or withdrawal through this public adapter.
- Decisions, receipt and optional encrypted audit data commit together. Exact retries return the same stored receipt. Sealing failure rolls back every decision.
- The downloadable JSON receipt seals exact template and declaration snapshots, signer/member binding, verified-email challenge and UTC event times, independent choices and an optional encrypted-audit commitment.
- Ed25519 provides a platform integrity seal. It is not a qualified electronic signature of the responder. Verification requires a separately trusted public key; the receipt cannot nominate its own trusted key.
- Optional IP evidence requires a server-owned trusted-edge capture and explicit retention configuration. AES-256-GCM binds encrypted data to tenant, subject, receipt and retention. Audit metadata cannot be updated, and SQL deletion is permitted only after its retention deadline. The historical receipt remains immutable.

## Validation

Native checks cover strict boundaries, cookie requirements, throttling, declaration validation, altered receipts, external trust keys, tenant binding, encrypted metadata and choice rollback/replay. CI additionally runs generated Prisma types, additive DDL, PostgreSQL receipt/replay/rollback, composed DOM journeys, lint and governance. A synthetic UI journey produces a genuinely signed test receipt; it sends no real email.

## Still required before live collection

The page/API route and deployed tenant runtime are not enabled or registered by this checkpoint. Wire the server adapter into the approved tenant route with shared throttling, delivery and securely provisioned/rotatable keys. Finish approved subject-rights assessment, staff policy/review UI, separate privacy acknowledgment, audit-view permissions and purge scheduling, public verification-key distribution, and deployed synthetic acceptance. The declaration screen is reviewable in the existing synthetic preview.

No shared migration, real import, live collection, real message or production release was performed.
