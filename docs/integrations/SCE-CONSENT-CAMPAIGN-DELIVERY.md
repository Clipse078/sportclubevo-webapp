# Consent invitation campaign controls — 15 December 2026

The Personen directory now connects read-only contact review to durable invitation preparation, recorded reviewer approval, recovery and an explicit send action. All actions require a fresh active non-impersonated consent issuer and contact-view permission in the exact active tenant.

## Workflow

1. Select up to 25 active people and review existing guardian contact associations. Missing/invalid contacts, inactive contacts and unresolved authority objections remain held. Shared mailboxes do not merge people.
2. Prepare up to 25 ready invitations using the server-pinned approved CLUB_MEDIA template. The reviewed recipient fingerprint must still match. Preparation creates encrypted outbox entries without sending. Retries reuse the same campaign key and dedupe bindings.
3. Read the actual queued recipients, not only the earlier contact preview. The queue fingerprint binds tenant, campaign, exact invitation IDs, dedupe content and expiry. No raw link token or mail body is returned.
4. Explicitly confirm the listed recipients and approve the queue. Reviewer and approval time are persisted on every selected outbox entry. Approval lasts 30 minutes. This is permission to send invitations, never a member's media consent.
5. A separate button sends at most five pending entries. Each entry rechecks permission, review binding/freshness, current invitation, approved template, active identities, relationship, address and unresolved authority cases before claiming delivery. Provider uncertainty uses the existing bounded exact-payload/idempotency-key retry window.
6. Explicitly cancel unused invitations from a loaded preparation. Cancellation locks the campaign, checks the queue fingerprint, revokes never-attempted links, clears encrypted mail/review/lease material and records cancellation actor/time in one transaction. Already sent links remain valid; in-flight or uncertain deliveries must be resolved before cancellation. Cancelled/expired rows remain readable after ciphertext purge.
7. Recover recent preparations after a reload. The list reads the latest 100 tenant entries and shows up to 20 distinct campaign keys; it is a bounded recent list, not a complete campaign archive.

## Server configuration

No settings are installed by this change. Production-only live consent configuration must already pass consentLiveRuntimePolicy, including approved template, approved authority/privacy policy and signing/code keys.

Additional server-only settings:
- SCE_CONSENT_INVITATION_KEY_ID: active outbox encryption key identifier.
- SCE_CONSENT_INVITATION_KEYS: JSON key-id to canonical base64 32-byte key map. Retain prior keys while envelopes need decryption.
- EMAIL_FROM: existing verified platform sender.
- SCE_CONSENT_INVITATION_SEND_ENABLED: exact true to enable invitation sending. Absent/false still permits configured preparation/review without delivery.

The existing mailer additionally enforces its Resend external-side-effect controls. No endpoint, timer or page render automatically sends a campaign.

## Migration and verification

Additive migration 20261215170000_consent_campaign_review adds campaign/reviewer/last-attempt actor metadata and a tenant campaign index. A database check rejects partially populated review metadata. It is included in the pinned baseline rollback check and disposable PostgreSQL outbox checks. It has not been applied to shared, acceptance or production databases. Additive migration 20261215180000_consent_campaign_cancellation adds cancellation actor/time and rejects incomplete cancellation metadata.

Local targeted checks: 37 native checks pass across issuer, outbox, recipient review, queue review and invitation runtime configuration. Prisma schema validates. Delivery UI interaction checks cover explicit preparation/approval/send separation, idempotent preparation retry and disabled delivery; CI execution remains pending for this revision. Campaign revision 00b6fcf passed the complete import workflow, including UI, PostgreSQL, lint and types. Cancellation follow-up has 22 focused local cancellation/queue/outbox checks passing and a valid schema; its new UI/SQL checks await CI.

## Remaining release work

- Real CSV identity/guardian reconciliation and reviewed import; no source records have been imported by this change.
- Adult self-recipient path and durable storage/reporting of held source exceptions. Current preparation stores ready invitation rows; held exceptions remain in the reviewed source result.
- Approved live policy/contact/provider details, production key lifecycle/publication/revocation, encrypted audit purge scheduling and environment setup.
- Immutable approval history and broader archive/operational reporting. Current rows retain the latest review metadata and latest attempt actor.
- Cancellation recovery when later contact/policy changes prevent queue loading remains an operational follow-up; the cancellation service itself does not require current mail configuration.
- Signed-in deployed workflow, responsive screenshots and independent measured performance/quality gates. All ratings remain Unverified.

No real emails were sent, no production variables changed, no shared migration applied, and no STAGE merge or promotion was performed.


## 15 December 2026 - Interrupted campaign delivery recovery

Queue review now presents a SENDING row with an expired or missing worker lease as UNCERTAIN, without mutating the stored state, lease, attempt count or first-attempt time. This lets an authorized operator renew the 30-minute approval after a worker disappears. A live lease stays SENDING until its exact expiry. The sending service still locks and claims the original delivery, uses the same provider idempotency key and enforces the existing three-attempt / 20-hour limits. Unknown durable states fail before provider handoff. Queue approval also requires a recorded reviewer, matching the delivery service.

Validation: 30 local native queue/outbox checks and six delivery UI checks pass. Changed service lint passes; focused TypeScript verification is recorded separately on completion. No schema or UI markup change. Read projection adds constant work per row to an existing queue bounded to 25; no new queries or external calls. Deployed latency and the independent 9.5 quality/performance gates remain Unverified. The preceding e65cab930 revision passed all three CI workflows including PostgreSQL; this increment needs its own current-head CI.

Remaining lifecycle gaps include durable preparation intent for partial campaign construction, immutable approval history and cancellation recovery after policy/contact changes. Live configuration, shared migration planning, source exception resolution and signed-in deployed acceptance remain release blockers. No live import, sending, policy approval, provider lookup, environment change or promotion was performed.


## 15 December 2026 - Atomic campaign preparation

Invitations and selected reminder rounds now construct the entire reviewed recipient set in one serializable transaction, including link creation and encrypted outbox payloads. A transaction-scoped advisory lock binds concurrent construction to the tenant and campaign key. A canonical fingerprint and expected size are stored on every delivery. Queue review/approval and the delivery service reject missing, partial or inconsistent preparation bindings. Reusing a key with changed recipients, mailboxes or another creator fails; exact committed retries return the saved campaign without creating links or sending. Contact or permission drift during construction rolls back every invitation. Concurrent serialization conflicts are safe failures; the operator can repeat the same request.

Migration 20261215220000_consent_campaign_preparation adds two nullable fields and an all-or-none bounded check. Historical rows remain unbackfilled because the original complete recipient intent is unknown. They cannot be approved/sent by the new service. Review/cancel them through an authorized operational recovery procedure; never manufacture their preparation binding. No shared database migration is applied here.

Local validation: 223 native consent checks and 40 consent UI/service checks pass, including rollback, exact retry, changed scope/creator, both original and reminder batches, incomplete approvals, and the 25-recipient bound. Focused TypeScript, changed-service lint and Prisma validation/client generation pass. PostgreSQL DDL and actual Prisma rollback/concurrent same-key tests are included in CI; they were not run locally because no disposable PostgreSQL server is available.

Performance: batch size stays capped at 25, atomic construction timeout is 30 seconds, lock acquisition/transaction wait is bounded to five seconds. No provider call occurs during preparation. Existing per-recipient safety reads remain; completeness adds two bounded reads per preparation and one bounded read per delivery claim. Database concurrency/latency, first-visit/interaction budgets and the independent 9.5 quality/performance rating remain Unverified pending deployed evidence. This update changes no page markup.

Next: immutable approval audit history, cancellation recovery after policy/contact drift, exact live configuration and deployed signed-in acceptance. Source exceptions require operator resolution. Live import and delivery remain disabled; no STAGE merge or production promotion.


## 15 December 2026 - Approval audit and cancellation recovery

Approval now appends a tenant/campaign/request-bound event containing the reviewer, exact queue fingerprint, delivery IDs/count, timestamp and original 30-minute expiry. The event and active review metadata commit in one serializable transaction. Exact lost-response retries reuse the event without renewing its expiry; an explicit renewal needs a new request. Cancellation appends a separate event atomically with unused-link revocation, ciphertext removal and review invalidation. Failed audit writes or incomplete delivery updates roll back the operation. SQL triggers reject audit UPDATE, DELETE and TRUNCATE; tenant/actor foreign keys and shape/request constraints protect the record. No mail bodies, tokens or addresses enter audit history.

Queue review and provider handoff both require the matching unexpired approval event. The staff workflow provides an on-demand viewer of the latest 50 campaign approval/cancellation events; it requires fresh issuer and contact-view permissions in the active tenant.

When current policy, contact, key or live mail configuration prevents normal queue validation, the same authorized read can return a cancellation-only projection of stored identities/statuses and the exact queue fingerprint. It exposes no email address, encrypted mail or token and does not decrypt anything. The interface hides approval and reminder controls and disables sending. Cancellation still refuses every in-flight/uncertain or previously attempted unsent delivery. Unused historical queues can therefore be discarded without manufacturing preparation/approval metadata or restoring obsolete mail configuration.

Migration 20261215230000_consent_campaign_audit adds the event table, constraints and append-only triggers. Baseline verification and dedicated disposable PostgreSQL DDL checks include it. No shared migration is applied. Earlier approvals without matching audit events require a fresh explicit approval.

Validation: 234 native consent checks and 44 UI/service tests pass locally; Prisma validation/client generation pass. Focused TypeScript and changed-file lint pass. PostgreSQL audit immutability/constraints and full current-head CI remain pending. Preceding revision 3227b081 passed all three CI workflows, including actual PostgreSQL preparation rollback/concurrency.

Synthetic component rendering covers 25 queued deliveries, normal and cancellation-only modes at 320/390/1440/3440 CSS pixels in headless installed Chrome. Eight scenarios show no horizontal overflow, no runtime errors, no enabled send action and no email/approval controls in recovery mode. The harness uses actual component/CSS-module code, mocked server actions and base utility styles; it is not the full authenticated application or its complete Tailwind build. Screenshots were inspected locally. Full visual/UX/performance ratings remain Unverified. Recovery adds one bounded identity read; event history reads at most 50 rows on request, and approval binding adds a bounded indexed read only for reviewed queues. No measured deployed latency or physical-device claim is made.

Next release work: exact live policy/provider/key/purge configuration, shared migration planning, source exception decisions and deployed signed-in end-to-end/responsive/performance acceptance. Live import/sending remain disabled. No real member change, mail/provider request, STAGE merge or production promotion occurred.
