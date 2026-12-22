# Consent retention proposal — owner review only

Status: **DRAFT / NOT APPROVED FOR EXECUTION** · 22 December 2026

## Decision boundary

The product owner conditionally approved Resend in principle on 22 December, subject to the club's privacy/DPA review; no expansion of provider key access, no member distribution or reminders. The same decision authorizes preparing this retention proposal only, with no new data collection, purging, retention-setting change, migration, or production deployment. The 14 December Clubcorner pair remains historical only; a fresh paired export is required for current-source reconciliation.

No legal retention period is asserted here. Confirm applicable privacy, contractual, record-preservation and dispute requirements with the accountable club owner before approving specific periods or deletion. Provider retention and SCE retention are different boundaries.

## Proposed data classes and decisions

| Data class | Proposed operational target / trigger | Hold or dependency | Execution status |
| --- | --- | --- | --- |
| Unverified, expired or invalidated email challenges and mailbox sessions | 7 days after expiry/invalidation, proposed; check that the row is genuinely unverified and no session is active | Exclude verified challenges, authority or receipt dependencies, in-flight verification and disputes/holds. Never remove current authentication or authorization evidence. | Count-only technical rehearsal required |
| Expired rate-limit buckets | 48 hours after the bucket's recorded expiry, proposed | Retain anything required by active rate-limiting, security investigation or hold; confirm no gate depends on the candidate row. | Count-only technical rehearsal required |
| Invitation links and encrypted delivery envelopes | Stop using expired or revoked links; clear payload only under existing confirmed terminal-delivery/cancellation semantics. Propose review at 30 days after terminal state for residual operational artifacts. | Retain any pending, leased, failed-uncertain or otherwise unresolved evidence; no age-only deletion and no automatic retry. Keep key IDs needed for decryption. | Separate owner approval and synthetic rehearsal |
| Provider delivery and suppression evidence | Standard Resend transactional logs have a published 30-day window; actual team plan to be verified. Review dependent pending reminders before that window ends. | Missing original/latest evidence is UNKNOWN, not authorization. Preserve minimal necessary status and correlation; never automatically remove suppression or widen provider credentials. | Provider operations not approved; reminders remain disabled |
| Verified authority declarations, mailbox verification facts, consent decisions, signed receipts and policy versions | Retain the proof needed for active consent and all current authority/receipt dependencies. Propose annual owner review of superseded/withdrawn evidence. A concrete post-supersession/withdrawal retention period requires privacy/records-owner decision before any purge. | Preserve append-only/immutable proof, dispute/hold evidence and associated verification public keys. Never change an old decision or evidence trail to satisfy a purge. Rehearse independent receipt verification and backup recovery. | No automatic deletion proposed yet |
| Optional encrypted audit metadata (including IP only if separately authorized) | Do not add or broaden collection. Review existing configured retain-until dates and propose a shorter period only after approved need/owner review. | Existing access, evidence, dispute/hold, key and backup rules apply. Expiry is not scheduled deletion. | No collection or purge change |
| Raw paired Clubcorner exports and import snapshot/provenance | Propose 30 days after completed, verified reconciliation for temporary working copies only. Review authoritative/current and archived provenance separately; ongoing investigations and held records are not candidates based on age alone. | Keep data required for current recipient binding, held exceptions or audit; never delete or replace current source evidence before verified successor and separate owner decision. | Fresh pair pending; no live import or deletion |
| Temporary synthetic QA | Revoke temporary staff and branch-only access immediately after each acceptance pass/failed attempt; propose 7 days to review/clean up unneeded fictional artifacts. | Preserve non-identifying test results and immutable audit evidence under the QA policy. No production data in QA. | Separate branch-scoped authorization only |
| Backups, receipt verification and encryption keys | Owner defines backup retention and recovery tests; retain public verification keys for retained signatures, and decryption keys for unresolved envelopes or required archival evidence. | No key retirement if any dependent delivery, receipt, dispute/hold or restore scenario remains. Key removal and irreversible deletion need separate action approval. | No settings or key changes |

These targets are proposals, not configured values. The unverified challenge and rate-bucket examples apply only after the owning services confirm the actual schema, all dependency paths and safe deletion ordering. No archive export or data-copy request is implied.

## Count-only rehearsal contract

1. Pin the code, migration and exact isolated synthetic database revision; verify the target contains only fictional records and has no live provider/send permissions. Never connect to a production database under this QA approval.
2. Pin an explicit UTC as-of timestamp and proposed policy version. Distinguish **operational expiry**, **retention eligibility**, **hold**, and **deletion action**.
3. Run a read-only transaction with separate aggregate counts by data class: total on target; in policy scope; due by proposed trigger; retained by active use/current evidence; retained by unresolved delivery; retained by legal/dispute/security hold; retained by dependency or unknown provenance; eligible after exclusions. Categories may overlap; publish the mutually exclusive final candidate/exclusion partition independently rather than summing overlapping reason counts. Never select or display raw identifiers, IPs, names, emails, tokens, message bodies or keys.
4. Include synthetic negative scenarios: verified challenge supporting current authority; active session/rate bucket; uncertain provider result; expired provider lookup with newer delivered reminder; preserved consent withdrawal and signed receipt; current source contact/provenance; shared mailbox with distinct subjects; pending encryption or signature dependency; unknown hold status; revoked actor and foreign tenant. Every unresolved case must be retained.
5. Before any irreversible action, prepare an exact target/policy/dry-run digest and seek separate approval. Rehearse deletion on a disposable isolated synthetic clone only after authorization; verify surviving evidence and receipt signatures, re-review gates, tenant separation, before/after counts and rollback/restore. Do not execute deletion on live data under this proposal.
6. Record owner, policy version, approved period, effective date, review date, backup/key dependencies, approval reference and aggregate-only evidence. If a period or hold cannot be represented safely in the current schema, mark it pending; do not infer authorization from a field name.

## Required sign-offs

- Product owner: provider conditionally approved in principle; live provider access, broader keys, reminders and distribution not approved.
- Club privacy/records owner: applicable policy and transfer/DPA review, exact evidence-retention periods and hold process, approved readers and disposal/backup terms.
- Operational owner: verified provider team, plan/retention window, sender/domain, tracking settings and minimal allowed access; documented bounce/complaint hold and source-correction workflow.
- Engineering owner: isolate and validate the count-only planner against actual schema, verify synthetic dependency/receipt/tenant scenarios, provide independently measured acceptance and obtain separate release approval where applicable.

References: [Resend data storage and retention](https://resend.com/security/gdpr/), [provider suppression handling](https://resend.com/docs/dashboard/emails/email-suppressions), [provider API-key scopes](https://resend.com/changelog/new-api-key-permissions), [consent release readiness](SCE-CONSENT-RELEASE-READINESS.md), and [performance manifest](../roadmap/PERFORMANCE-MANIFEST.md).

No counts from a live database have been produced. No provider request, email, key change, import, production setting change, new data collection, purge or retention period has been activated. This is a decision/rehearsal specification, not an implemented disposal job.
