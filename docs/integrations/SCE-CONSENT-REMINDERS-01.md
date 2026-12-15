# SCE-CONSENT-REMINDERS-01 — Selected consent reminders

Status: Required before launch; response-preview slice implemented, reminder preparation and delivery not implemented.
Requested by Michael on 15 December 2026.

Staff must be able to send a consent reminder to one selected responder or many selected responders (1:n), within the existing consent campaign workspace. Keep the public response account-free.

## Workflow

- Show outstanding subject/responder invitation bindings, original invitation date, last reminder, delivery status and current response status. Pair identities with authorised avatars and visible names.
- Support one recipient, a selected group, and all currently eligible outstanding recipients within the chosen campaign, with bounded pagination and processing.
- Review the exact recipient list and held exceptions before explicitly sending. Preparing or opening the page must never send reminders.
- Use the current approved Bilder und Videos wording and the same mailbox verification/authority/privacy journey. An expired invitation must be securely renewed; a revoked or cancelled invitation must not be silently revived.
- A refusal is a completed response. Exclude both completed Yes and No decisions, withdrawals and unresolved objections/authority cases. Re-evaluate eligibility immediately before every send; do not send a reminder after a response arrives between preparation and delivery.
- Preserve subject/responder identities when people share an email address. Do not merge siblings or guardians by mailbox.
- Reuse the encrypted outbox, active tenant permissions, current contact/relationship/policy checks and explicit send controls.
- Bind each explicit reminder round and recipient to a stable dedupe key. Retries must not produce another reminder round. Resolve uncertain/in-flight delivery before resending.
- Record reminder round, original invitation/campaign binding, initiator, preparation/review/send time and delivery outcome. Display reminder counts and last-sent time.
- Apply configurable reminder frequency and count limits; define their concrete values before enabling reminders. No automatic schedule is included in this request.

## Acceptance

Verify single and multi-recipient selection, all eligible recipients across pages, completed Yes/No/withdrawal exclusions, response-after-preview races, new objections, changed email/relationship, expired/revoked/cancelled links, shared mailboxes, cross-tenant denial, repeated clicks/retries and provider uncertainty. Use synthetic recipients only for verification.

## Roadmap

Include this work in release step 2 (recipient and campaign completion). The roadmap remains six release phases; reminder implementation and verification add work within that phase. No live reminder has been sent.


## Implemented response-preview slice

Staff with active consent issuance and contact-view permission can explicitly inspect the response status for a loaded campaign. The read-only preview uses at most 25 same-tenant source deliveries, bounded response history and fresh guardian/authority checks. A shared mailbox does not merge subject/responder bindings.

Completed grants, denials, mixed legacy responses and withdrawals exclude reminder candidates. Partial responses, revoked/cancelled or unconfirmed original sends, inactive identities, removed associations, open authority cases and invalid addresses remain held. Expired original links are flagged for secure renewal, never silently revived. Existing media responses are considered conservatively across template versions; only a separately reviewed new consent campaign may request a new policy decision.

The displayed candidates are not final send eligibility. This slice has no reminder preparation/send control and no frequency, round-history or provider bounce check. Original SENT means the provider accepted the message for sending, not confirmed delivery to the mailbox.

Fourteen native core/reader checks pass locally, including a fresh database read after a Yes or No response, scope/overflow rejection, shared-mailbox isolation and objection/relationship changes. Three rendered UI interaction checks are included for CI. Deployed signed-in and responsive/performance checks remain unverified.

Next: durable reminder rounds/history, one/many/all eligible selection, interval/count and bounce suppression, secure link renewal, reviewed outbox preparation and immediate pre-send response rechecks. No reminders or original emails have been sent by this change.
