# Staff authority review

Person detail now includes an authorized consent-review panel. Both reads and writes resolve the active tenant, require consent.evidence.verify and load a current non-impersonated active membership and Person through createSessionConsentWriteDependencies. No new permission grants.

Reads are bounded to 25 pending declarations, with an indication of further results. Personal responses are shown as human-readable fields. No email, token or code is returned. Writes bind the declaration to the selected subject and active tenant, disallow a responder from reviewing their own declaration, require a reason and three explicit resolution confirmations for approval. The existing audited review service stores the reviewer identity and immutable resolution.

Optional expectedSequence adds optimistic concurrency to the service; the new panel submits zero for previously unreviewed cases. A stale second reviewer cannot overwrite a first decision. Exact retries preserve the existing idempotency contract. Approval establishes authority only; it never records a media grant.

No real reviews or emails performed. Local native regression evidence and CI status are recorded separately. Remaining live release gates include full UI/isolation tests, approved tenant configuration and migrations, privacy acknowledgment, verification-key lifecycle, purge operations and measured quality/performance.
