# SCE-CONSENT-REMINDERS-01 — Selected consent reminders

15 December 2026. Core workflow implemented; CI, deployed acceptance and operational provider read configuration remain open. Required before launch.

## Staff workflow

Open a campaign and explicitly check response status. Select one contact, several contacts or all currently eligible contacts in that campaign (maximum 25). Completed Yes/No responses and withdrawals are excluded; partial responses and unresolved authority/contact/relationship cases remain held. Selection is by subject/responder invitation binding, never by shared email address.

Prepare the selected reminder round without sending. It opens in the existing token-free queued-recipient review, persistent reviewer approval and separate bounded send flow. A new personal invitation is issued under the original exact approved CLUB_MEDIA template. Expired originals can be renewed; revoked/cancelled originals cannot be silently revived. No SCE account is required.

## Durable history and duplicate protection

The encrypted outbox stores original invitation reference, campaign/round key and provider-accepted send timestamp. Tenant-scoped foreign keys bind the original, and a unique key permits only one entry per original invitation and round. Preparation serializes on the original invitation. Retries retain the same round and payload/key; the current entry excludes itself from reminder limits during retry/recovery.

The UI displays known accepted reminder counts and last-send time. Unavailable history is distinct from zero. Pending/in-flight/uncertain rounds block another preparation. Unused cancelled rounds do not consume the send limit. Provider SENT means accepted for sending, not verified mailbox delivery.

## Eligibility and handoff checks

Require original normal invitation SENT, active exact identities/relationship, approved unchanged policy, no media decision/withdrawal and no unresolved authority case. Enforce configured minimum interval and reminder count. Bound history reads at 101 entries and hold overflow.

Recheck at preparation, queued review and claim. Re-read eligibility again after claim, immediately before handing the message to the provider; a newly observed response or objection holds delivery without calling the provider. This is not an atomic transaction across the database and external mail provider: a response committing after the final check can still race with handoff.

## Server configuration

Existing production live consent and invitation configuration remain required. No settings were installed.

- SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS: required positive integer, at most one year.
- SCE_CONSENT_REMINDER_MAX_COUNT: required positive integer, at most 100.
- SCE_CONSENT_REMINDER_SEND_ENABLED: exact true additionally enables reminder delivery. Default is disabled.
- Existing SCE_CONSENT_INVITATION_SEND_ENABLED and live-policy/key/mail controls still apply.

Recommended initial operational values are seven days and two reminders; they have not been configured. No automatic schedule is implemented.

## Storage and verification

Additive migration 20261215190000_consent_reminder_rounds adds original invitation reference, send timestamp, tenant/round uniqueness and history index. Included in disposable baseline/SQL verification; not applied to shared, acceptance or production databases.

Forty-one targeted local native checks pass, including cooldown/count limits, retries, tenant/relationship/authority checks, prior responses and a response arriving between lease claim and provider handoff. Prisma schema validates. Five updated reminder UI interaction checks and SQL round-binding tests await CI; no deployed signed-in or performance score is claimed.

## Remaining launch gates

Provider suppression/delivery reads are implemented and checked at reminder handoff, with unknown results leaving delivery unsent and retryable. Operational read credentials/permissions must be verified before enabling reminders. See SCE-CONSENT-PROVIDER-CHECKS.md. Deployed role/recipient selection, renewal, review/send/recovery and responsive checks remain open, as do measured quality/performance gates, source reconciliation, live policy/configuration, key lifecycle and retention/purge handling for the new references.

No emails sent, shared migrations applied, production variables changed, STAGE merge or promotion performed.
