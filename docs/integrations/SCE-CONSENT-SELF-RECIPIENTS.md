# Canonical self-contact review for media-consent campaigns

15 December 2026 · feature/clubcorner-consent · PR #1044.

## Result

Staff with consent authority-verification plus campaign/contact access can explicitly review that a canonical person can respond independently and that the person's own contact is correct. A reason and a separate confirmation are required. No country, birth-year or fixed age shortcut is introduced. Children do not become self responders merely because the CSV's primary mailbox is populated.

A successful review creates or replaces a tenant/person-scoped ConsentSelfRecipientRoute, bound to the exact approved media template and a uniquely approved authority policy allowing self declarations. Reviewed person, reviewer, reason, contact/identity fingerprint, policy hashes and seven-day routing validity are retained. Review and revocation also append audit records. Neither operation grants media permission, changes memberships/accounts or creates public authority evidence. The mailbox and normal declaration/staff authority-review workflow still apply.

The campaign offers an explicit self-contact review control per selected subject to authorized reviewers. Current self contacts route subject=responder. A known but expired/revoked/changed self route stays held rather than silently reverting to a parent. Canonical guardian contacts remain the default for people with no reviewed self route. One person's mailbox never merges siblings or responder identities.

## Rechecks

Preparation rechecks the self route inside the invitation/outbox transaction. Queue review and sending recheck it; reminder eligibility and the existing final post-provider-lookup reminder check also require it. Changed canonical name, birthdate or normalized email, inactive person/reviewer, revoked or expired route, retired template/policy and policy-integrity failure prevent use. Seven days bounds routing review, not a legal statement about capacity. Later reminder rounds may need a renewed explicit review.

Campaign self routes use bounded batched reads for up to 25 selected people; no new per-person query loop is added to recipient discovery. Queue review batches its self bindings. Existing delivery/reminder calls have one indexed tenant/person route read when subject=responder. Broader existing per-subject authority-review queries remain an unmeasured performance follow-up.

## Storage

Additive migration 20261215210000_consent_self_recipient_routes adds a table with composite tenant/person primary key, same-tenant subject/reviewer/template/authority-policy foreign keys, fingerprint constraints, nonempty review reason and positive validity of at most seven days. Deletion is restricted. The isolated rollback baseline includes this migration; CI includes its disposable PostgreSQL constraint test. No shared or production migration has run.

## Verification

Local consent UI/service suite: 40 tests passed. Native queue/outbox/reminder checks: 32 passed, including denial before provider delivery without a current self route, successful reviewed self routing and held self reminders after expiry/revocation. Focused import/consent TypeScript passes after Prisma Client regeneration; changed-file lint and Prisma schema validation pass. New SQL constraints await CI. Deployed/responsive behavior, measured full-workflow performance and independent 9.5/10 quality/performance gates remain Unverified. This change adds no new route and sends no mail.

Remaining release work includes held-source resolution/replay recovery, campaign approval-history/recovery completion, exact live policy/contact/provider/key/purge configuration, shared migration planning and deployed end-to-end acceptance. No real member record, routing review, invitation or email was created by this implementation task; no STAGE merge or production promotion occurred.
