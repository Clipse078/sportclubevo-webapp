# Consent reminder delivery verification — 15 December 2026

Reminders now require a fresh read-only provider check after claiming the selected outbox row and before the final database response/authority recheck and provider handoff. This adds no public route, webhook, automatic sends or provider configuration changes.

## Checks

- Resolve original and latest accepted reminder provider IDs from exact tenant/original-invitation database records. Clients cannot supply provider IDs.
- Match the current stored responder address to the queued recipient.
- Query the fixed Resend suppression endpoint by address. A matching suppression blocks the reminder. Only a 404 JSON response with message Suppression not found establishes absence; other responses remain unknown.
- One provider message cannot prove both an original and a later reminder. If both records are present, require different UUIDs even when casing differs. Repeated IDs return UNKNOWN with PROVIDER_RECORD_REVIEW before any provider request.
- Retrieve the original email and, if present, latest accepted reminder. Verify the exact stored ID, a single matching To recipient and explicit empty CC and BCC arrays. If either copy list is missing, malformed or populated, hold for recipient review. Only delivered/opened/clicked states pass. Bounced/complained/suppressed/failed/canceled block; sent/queued/scheduled/delayed/new/null states remain unconfirmed.
- Requests use GET, no-store, redirect:error and a five-second timeout. Provider bodies, tokens, addresses and keys are not returned to the client or logged by this adapter.
- Recheck database consent/authority after network reads. Recheck review lifetime and the lease before delivery.

## Outcome and recovery

Blocked recipients become HELD, with provider check state/reason/time recorded. Unknown results (including missing read permissions, timeouts, rate limits and malformed responses) restore the prior retryable queue state. No provider send attempt is consumed and there is no automatic retry. A later explicit send can recheck.

Known unsent holds from these checks can be cancelled under the existing rules. Already-uncertain provider sends retain their prior attempt/time budget. A lost lease never authorizes handoff.

Provider status is checked at handoff; it is not an atomic transaction across the database and external mail system. Later delivery changes are discovered on the next check; no background webhook event ledger is implemented.

## Configuration and rollout

The existing mail-provider configuration/Acceptance allowlist still applies. SCE_CONSENT_PROVIDER_READ_KEY optionally supplies a separate server-only read credential; otherwise RESEND_API_KEY is used. It must permit email retrieval and suppression lookup. Sending remains disabled by the existing invitation/reminder feature flags until operational verification and release gates pass.

Migration 20261215200000_consent_provider_checks adds minimal status/reason/time metadata with a completeness check. It is included in disposable SQL/baseline verification and has not been applied to a shared database.

Thirty-one targeted local provider/worker/queue tests and schema validation pass. Two new UI feedback checks and SQL metadata checks await CI. No real provider lookups or messages were performed; tests inject synthetic responses.

References: [Retrieve sent email](https://resend.com/docs/api-reference/emails/retrieve-email), [Retrieve suppression](https://resend.com/docs/api-reference/suppressions/get-suppression), [Suppression behaviour](https://resend.com/changelog/suppression-list-support).

## Branch integration finding

STAGE advanced 134 commits to e981746649c6f2235da57f68ab14f0ef7567bf23 while this feature retained merge base d3f334363561fef85a876c890fbef88d6c648eae. That drift produced real merge conflicts and no recent head workflow runs, despite Vercel success on 77d49d7. Current STAGE has now been integrated on the existing feature branch, preserving both workstreams and passing local native/schema/type/lint/route checks. CI and Preview on the integration commit remain pending. See SCE-CONSENT-RELEASE-INTEGRATION.md. No merge to STAGE or promotion was performed.
