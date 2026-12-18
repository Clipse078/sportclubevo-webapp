# Recipient preflight

The person record can check invitation-contact readiness without sending mail or issuing tokens. Server checks require the active tenant, non-impersonated linked active actor, consent.link.issue and people.contact.view. Canonical guardian associations are used only to route a future invitation, never as consent or proof of parental rights. Primary email on a child's own record is not silently treated as an adult guardian identity.

Checks require exactly one approved CLUB_MEDIA policy, verify its immutable wording hash and bound the policy/relationship queries. Inactive subjects/responders, unresolved authority reviews, missing/invalid/conflicting emails are held. Duplicate source occurrences for the same subject/responder are deduplicated; siblings and distinct responders sharing one mailbox stay separate. Recipient keys bind tenant, subject, responder, policy version/hash and email. A source season change cannot create a new recipient identity. Raw emails and tokens are not returned in the UI summary.

Scope: read-only per-person preparation. Durable campaign persistence, bulk preparation, idempotent delivery/retry and campaign send UI remain open. There is no bulk-send button or background mail trigger. No real campaign, import, consent or access grant was executed.

Validation: 18 local native checks passed across recipient scope/deduplication/holds, onboarding and session permissions. The server action and UI require CI and deployed verification; no score or campaign delivery is inferred from the core tests.
