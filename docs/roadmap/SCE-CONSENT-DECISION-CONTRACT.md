# Consent decision contract — PKG-04 foundation

Implementation status: internal decision/template cores and additive storage schema/migration. No shared migration applied. Production role provisioning, proof issuance, template approval UI, public forms, expiring links, identity verification, reminders and campaigns are not yet implemented.

## Independent purposes

| Key | Initial German label |
|---|---|
| WEBSITE_GROUP_PHOTOS | Website: Gruppen- und Teamfotos |
| WEBSITE_INDIVIDUAL_PHOTOS | Website: Einzelfotos |
| SOCIAL_GROUP_PHOTOS | Social Media: Gruppen- und Teamfotos |
| SOCIAL_INDIVIDUAL_PHOTOS | Social Media: Einzelfotos |
| VIDEO_PUBLICATION | Videoveröffentlichungen |
| NAME_PUBLICATION | Namensveröffentlichung |
| INTERNAL_PUBLICATIONS | Interne Vereinspublikationen |
| PRINT_PUBLICATIONS | Gedruckte Vereinspublikationen |
| SPONSOR_ADVERTISING | Sponsorwerbung |

The initial FC Allschwil profile has no imported decisions: all nine purposes are pending. Membership, a role, an email address, a guardian relationship or a Clubcorner flag never supplies consent. Each canonical person has one profile per tenant across all roles and teams. A guardian acting for different children requires a separately verified subject binding for each child.

Sponsor advertising about a person's likeness is separate from ordinary reporting and from SponsorContactCommunicationPreference email-marketing preferences.

## Trusted-record evaluation

The decision core accepts server-loaded events and verified authority records, never public form claims. Evidence must match tenant, subject, template version and wording hash. Its authorityPolicyId identifies separately reviewed authority verification. No fixed age, country-based authority inference or automatic guardian authorisation is built into the shared core. Verification must address minors' own rights and applicable guardian authority before a public flow is enabled.

Events have a server-assigned sequence. Latest decisions win per purpose. Conflicting event IDs or sequence ties are rejected. A later decision without matching verified evidence results in pending; an older grant is not used as a fallback. Withdrawal blocks its purpose across template versions until a later verified grant. Grants require the current approved template and matching wording. Draft, retired or changed templates cannot silently reuse grants.

The overall summary is approved only when all purposes are granted; restricted when some are granted; pending when none are granted and some remain unanswered; otherwise withdrawn when withdrawals are present, or denied. Actual consent eligibility always checks every explicitly requested purpose. Empty or unknown scopes cannot pass.

The media projection contains category states and profile identifiers, without contact values or private actor/evidence records.

## Legal and publication boundaries

Reviewed 14 December 2026 against official FDPIC/EDÖB sources:

- [Data protection in clubs and associations](https://www.edoeb.admin.ch/en/data-protection-in-clubs-and-associations): purpose limitation, transparency, minimisation and revocation are relevant to club processing.
- [Photos and privacy](https://www.edoeb.admin.ch/en/photos-and-privacy): informed voluntary consent, publication context and additional care for individual photos/minors are relevant.

The implemented consent-category check is a conservative product rule, not a legal publication clearance. Individual asset/context review, verification of minor/guardian rights, retention, jurisdiction policy, approved wording and processing arrangements remain required. The core does not automate alternative legal grounds or statutory exceptions.

No actual invitation, reminder, confirmation email or campaign is sent by this package. Wording and processing approval precede a real campaign. Do not award a verified legal, UX or performance score from these tests.

## Verification and remaining work

Twelve native cases cover initial pending state, purpose separation, authority scope, wording/version binding, withdrawals, missing evidence, malformed/foreign events, idempotent replay and minimal media projection.

Next: persist immutable template/evidence/decision history with appropriate tenant constraints; build verified public-link/guardian workflows; integrate dedicated consent permissions and media-only projections; then Resend previews/test delivery and approved campaigns.

## Exact wording version payload

The template version core validates all nine independently labelled purposes and retains the exact text, including whitespace and line endings. Canonical field/purpose ordering provides a stable SHA-256 hash; every displayed text field, locale and sponsor purpose contributes to the hash. Unknown fields, preselected purposes, duplicates, missing purposes and control characters are rejected. Loaded version payloads must match the requested tenant/version and their recomputed hash. This detects inconsistent stored content; it is not a digital signature or a substitute for database immutability and authorisation.

Seven additional native cases cover exact copies, deterministic ordering, every wording field, stored-record tampering, tenant/version isolation, malformed payloads and changed-wording invalidation of an earlier grant. These are synthetic test strings, not approved legal wording. No approval can be supplied through this payload. Database persistence and audited template approval remain the next implementation step.

## Consent storage foundation

Three additive models retain template versions, verified authority evidence and purpose-specific decisions. Composite foreign keys bind the tenant, canonical subject, template version, wording hash and evidence ID. Evidence also binds a same-tenant actor. Request keys and per-purpose sequences have database uniqueness constraints; the future transaction service must assign sequences and compare request content before returning an idempotent replay.

The migration adds checks for the nine purposes, supported decision states, positive sequences, hash shape and approval metadata. Templates begin as drafts and may move only to approved then retired; wording and identity fields remain immutable. Approval requires a same-tenant approver person. Evidence may only be inserted for approved wording. New grants/denials require approved wording, while a withdrawal may reference previously verified evidence for retired wording.

Evidence and decisions reject updates/deletes. Parent deletes are restricted. These safeguards protect history but do not settle retention or erasure policy: a separately authorised, audited retention/erasure process remains required before release. Database append-only triggers apply through this migration; Prisma db push alone is insufficient for deployment. No credential, raw verification token, IP address or real member record is part of this change. A proof reference is stored as a hash.

These tables are internal persistence primitives, not proof verification or public write APIs. Approval authorisation, verification-method policy, proof issuance, exact wording integrity validation with the template core, transaction/retry handling and privacy-safe query projections remain service-layer work. There is no inference of authority from an imported relationship or email.

Seven PostgreSQL subcases exercise migration DDL in a temporary schema inside a rolled-back transaction, including tenant/subject/evidence mismatches, draft/retired restrictions, immutable history, duplicate requests/sequences, invalid categories and withdrawal. The test refuses any target other than localhost clubcorner_test. PostgreSQL results are pending CI until explicitly verified.

## Internal approval and decision services

approveConsentTemplate and recordConsentDecision require a trusted server-supplied authorizer for their distinct operations on every invocation. They are not server actions, public endpoints or permission grants. The authorizer must perform fresh session/active-tenant/operation permission checks; production permission wiring is still pending. An active same-tenant canonical actor is required. Existing verified evidence must bind that exact actor as well as the subject and wording version; the service cannot create proof from a submitted relationship or mailbox.

Approval verifies the stored exact wording hash/locale before changing a draft. The approver identity/timestamp are retained on the version. It supports an exact same-actor retry and rejects retired or conflicting approvals. Decision writes use serializable transactions, lock the canonical subject, allocate a purpose-specific sequence and retry at most twice after a P2034 conflict. Exact request retries return the stored decision; changing the decision/evidence/version/hash under the same request key is rejected. Retirement does not prevent exact retry or verified withdrawal. Invalid scopes, unsupported categories and sequence exhaustion cannot write.

The single-purpose API now delegates to the atomic submission service described below. Authority policy/revocation/expiry rules and verified proof issuance remain pending, so no public submission flow is enabled.

Nine native service cases pass locally. Six additional PostgreSQL service subcases cover real Prisma approval/replay, concurrent same/different requests, subject/actor evidence binding, rollback after an actual insert and retired-wording withdrawal. PostgreSQL service results are pending the new CI revision. Tests seed synthetic proofs only in the explicitly guarded disposable database; they do not implement a verifier.

## Atomic submissions and explicit session permissions

recordConsentSubmission records one to nine explicitly selected purposes for one subject/template/evidence binding inside one serializable transaction. Empty, duplicate or unknown purposes are rejected. There is no implicit answer for an unselected purpose. Purpose ordering is canonical. The complete selected set is bound to the subject request key: adding/removing a purpose or changing an answer on retry is rejected. Partial existing request history is never silently completed. Single-purpose calls share the same binding. An all-withdrawal submission may use retired wording; mixed grants/denials cannot.

Session authorization uses dedicated consent.template.approve and consent.decision.record keys, the canonical active-tenant helper and live effective RBAC. It verifies active tenant/user/membership and the active canonical Person linked to that user. Impersonation is rejected. Generic people/manage/contact permissions do not substitute for the consent keys. Additional distinct consent.evidence.verify, consent.media.view and consent.audit.view keys are defined for subsequent workflows. No role assignment, seed/reconciliation or permission grant is executed by this package. Existing roles without explicit grants remain denied.

createSessionConsentWriteDependencies is a server-internal factory, not a public action or route. Public account-free access still requires a separately verified capability; possession of a link, membership or guardian email alone remains insufficient.

Fourteen write-service native cases and six session-access cases pass locally. Two additional PostgreSQL cases exercise concurrent whole-set replay, changed-set denial and rollback after multiple actual inserts. Current database/type/lint checks remain pending the new CI revision. Proof issuance, proof validity/revocation policy, public forms and actual consent role provisioning remain subsequent work.

## Expiring invitation links and independent authority verification

An invitation binds one tenant, subject, intended responder and exact wording version. Each child requires a separate binding even when the intended guardian is the same. The internal issuer requires consent.link.issue through the live signed-in authorizer. Active tenant-scoped people and approved exact wording are checked before creating a link. A cryptographically random 32-byte opaque token is returned once to an authorised delivery adapter; only its SHA-256 hash is stored. No name, email, birth date or source identifier is embedded in a URL by this package.

Explicit expiry is bounded to 60 seconds–7 days. Bindings and expiry are immutable; the migration permits one-way revocation and rejects reset/deletion. Hashes are unique and all person/template references are tenant-bound.

Possession of a link alone never authorises a consent response. resolveVerifiedConsentInvitation fails closed without a separately trusted request-level authority verifier. That verifier must bind the exact invitation and return a short-lived verification reference (at most 15 minutes). Its existing immutable authority evidence must match tenant, child, responder, template and wording; future verification timestamps are rejected. The link is rechecked for revocation/expiry after verification. Retired wording yields withdrawal-only access. Returned bindings are server-internal and contain no raw token or contact data.

This is an internal issuance/read-verification foundation, not an enabled public endpoint or a completed guardian identity provider. Verification must address applicable minor/guardian rights and evidence policy independently; imported relationships/mailboxes cannot implement it. The final decision transaction must recheck link expiry, revocation and verification validity atomically before writing. Rate limiting, safe token transport/referrer handling, delivery adapters, proof issuance/validity policy and public form handlers remain required before exposure. No invitations or campaigns are sent.

Eight native link cases and one additional session-permission case are added. Two DDL subcases and one real Prisma link/evidence case are added to guarded disposable CI. Database verification is pending the new revision; no shared migration has run.

## Verified invitation-to-submission transaction bridge

submitVerifiedConsentInvitation accepts only a request key and explicit purpose selections from the answer body. Tenant, subject, responder, wording and authority evidence are derived from the independently verified server binding; additional form identity fields cannot override them. The bridge delegates to the existing atomic submission service without granting an account or role.

A transaction-local access gate runs before and after both new submissions and exact replays. It locks the invitation row and validates the full binding, token hash, current expiry/revocation and short-lived verification deadline. The same check runs again after inserts; failure rolls back the whole submission. Concurrent revocation is serialized by the invitation lock. Serializable retries execute the gates again. Retired-wording access is withdrawal-only. The verified evidence itself is checked inside the decision transaction by the existing actor/subject/version/hash query.

Two native transaction-gate cases and two public boundary-denial cases are added. Three real Prisma cases cover ignored forged identity fields with whole-form replay, revocation between verification and transaction, and verification expiry after multiple actual inserts. Database/type/lint checks are pending the new CI revision.

This bridge remains server-internal. It does not implement an identity/guardian verifier, issue proof, expose a public route, deliver messages or settle authority-policy revocation/retention. A vetted verification provider/policy, request throttling and token transport controls remain required before enabling public forms.

## Account-free consent form component

ConsentForm is a reusable German form component, not an enabled public route. Only its VERIFIED state accepts a server-authorised view with subject/responder identities, tenant name, approved wording and a short-lived session key. Verification-required/unavailable/expired views contain no person details or answer controls. The view key must bind the invitation, subject, responder and verification session; changes reset draft and review state. Drafts are memory-only and are never stored in browser persistence.

Nine independent purpose groups display the exact approved labels/descriptions with no defaults or bulk approval. Every purpose requires an explicit answer before review. Review precedes saving; returning to edit retains choices. A failed request retains its selection and request key for exact retry; changing an answer generates a new key. In-flight duplicate submits are blocked. Switching sessions ignores an old component's pending result. Saved receipts contain no personal identity fields.

Retired-wording mode offers only withdrawal or explicit no-change per purpose; unchanged purposes are excluded from the submission and an all-unchanged draft cannot submit. Exact approved controller/privacy/withdrawal text is available in the form. This package introduces UI copy, not approved legal wording or guardian authority attestations.

The component uses shared Card, Button and PersonAvatar primitives, native labelled radio groups, scoped control IDs, a readable single-column paper surface and 44px+ action/choice targets. It is designed for the existing tactics canvas rather than adding another drawing. No page/shell, logo delivery, verification provider or public action is exposed yet.

Three pure draft cases pass locally. Eleven interaction cases cover no defaults, review, safe retry, changed-answer keys, expiry, session changes, withdrawal and privacy. Rendered UI/lint/type verification is pending CI; visual, keyboard, responsive and performance acceptance on actual deployment remains unverified.

## Reviewed authority proof issuance and form projection

issueVerifiedConsentAuthority is an internal issuer behind the distinct consent.evidence.verify permission. It derives subject/responder/template scope from the invitation, requires an active tenant-scoped reviewer, and calls a separately trusted authority verifier outside the write transaction. The review must bind the exact invitation, tenant, subject, responder and wording, identify the policy/method, carry only a hashed verification reference and have a finite short validity window. An arbitrary form flag, relationship or email match cannot substitute for that verifier.

After verification, a serializable transaction locks/rechecks the invitation and approved exact wording before recording immutable evidence with verifiedByPersonId and validUntil. Stable verifier references have exact replay semantics; changed timestamps cannot overwrite evidence. Concurrent proof creation has bounded retry handling. Proof validity is at most fifteen minutes as an engineering access limit, not a legal age/authority rule.

The additive migration leaves legacy proof reviewer/expiry fields null. Public link resolution now requires current persisted validity; an optimistic verifier callback cannot revive legacy or expired evidence. Linked submission gates recheck persisted proof expiry inside the transaction. The migration requires paired reviewer/expiry metadata and a same-tenant reviewer foreign key. Legacy evidence remains internal-only pending a separate review; no inferred approval or expiry is backfilled.

readVerifiedConsentFormView authorises first, then selects only the active tenant name, canonical subject/responder names and approved exact wording. It derives an opaque session key from the verified binding/deadline and exposes no contacts, birth dates, notes, proof IDs or verification references. The deadline is bounded by invitation, provider assertion and stored proof validity. A final link/deadline recheck prevents returning a view after an observed revocation/expiry. The public component consumes the shared view type; no public route or identity provider is enabled by this change.

Verification: the original UI test failure was an extra native details/group selector; the following run passed ten of eleven form cases and exposed an incorrect getAllByRole assertion for zero selected radios. Both test selectors are corrected. Six proof-issuance native cases, expiry/permission regressions and all existing native consent cases pass (63 total). Disposable DDL and Prisma coverage now includes reviewer/validity constraints, concurrent proof replay, public expiry denial and form projection privacy. New UI/type/DDL/Prisma results remain pending CI.

## Public request contract and synthetic preview

Owner selected the first-release approach: email code plus an explicit authority declaration, with ambiguous/disputed cases sent to club review. Mailbox possession is an identity signal, never automatic guardian authority. Concrete challenge/session issuance and declaration/review policy remain implementation work; no actual email challenge or public consent endpoint is enabled by this package.

handleConsentPublicRequest is a provider-independent Request/Response boundary. It requires POST, an explicitly configured exact origin, JSON, a valid opaque token and a bounded body of at most 16 KiB measured from the stream. Strict action/field/purpose validation rejects form-supplied identity scope. Shared throttling is a required dependency rather than the existing best-effort process-local limiter. Responses are private/no-store, no-referrer and noindex. Submit returns only a minimal explicit success receipt; unavailable/failed operations cannot be reported as success and exception details are not returned. The eventual route must wire the concrete verified view/submission services and a shared throttle.

The /sce-preview/consent route exposes only fictional sample data and simulated saves. It offers normal choice/review, withdrawal, verification-required, expired and one-time failure/retry states. No business API, database, actual invitation or email operation is used. Wording is clearly marked demonstration text, not an approved legal declaration. It uses the existing warm/tactics preview layout, shared primitives and the application's actual display-font variable.

Six native HTTP cases pass locally. Two DOM preview cases are added. Route governance was regenerated with exactly one new preview page and no changes to existing route entries; the local governance check passes. New DOM/type/lint/build/deployed visual checks remain pending. This preview is not public-consent release readiness.

## Mailbox code verification

The account-free email challenge service is internal and has no production delivery adapter or enabled route. Issuance derives the recipient from the active canonical responder's own email; request-supplied addresses and raw guardian-export fields cannot choose delivery. A required shared-throttle dependency precedes work, a per-invitation database cooldown is sixty seconds and resends invalidate prior challenges and mailbox sessions.

Codes use unbiased six-digit generation and a scope-bound HMAC with a dedicated server secret of at least 32 bytes. Recipient hashes are tenant-scoped HMACs; raw codes, email addresses and session tokens are not stored in challenge rows. Secret version supports controlled rotation. Code validity is at most ten minutes and never outlives the invitation. Delivery occurs after database commit and only when explicitly enabled; failed deliveries cannot verify.

Verification locks invitation/challenge records in a serializable transaction. Up to five wrong attempts commit independently of failure responses; throwing/rolling back those attempts would undermine the limit. Successful codes are single-use and create a random opaque mailbox-session token, stored only by hash, for at most fifteen minutes within invitation expiry. Changed canonical email, revoked/expired invitation, invalidated/resend state, expired/locked code or missing server key fails closed. Mailbox sessions are identity signals only and cannot create authority evidence, consent decisions, accounts or roles. The eventual HTTP wrapper must set any session token in a Secure/HttpOnly/SameSite cookie rather than expose it in public JSON.

The migration binds challenges to tenant/invitation, limits expiry and attempts, protects immutable code bindings, prevents attempt resets and session replay, and validates delivery transitions. Challenge records can be purged by a separately governed short-retention process; this package schedules no purge or actual mail. The independent identity/authority declaration/review policy remains necessary. Multi-child household entry must resolve the same verified canonical responder while preserving separate child-specific authority and choices; a child-bound token alone cannot authorise another child.

Seven native cases cover crypto scope, canonical delivery, failed-attempt commits, one-use identity sessions, resend invalidation, changed recipients/expiry/revocation/throttling and delivery failure. New disposable DDL and Prisma cases exercise attempt/session state and concurrent one-use verification. These database/type/lint results are pending the new CI revision.

## New-player and next-season onboarding

The owner requested this as a standard onboarding lifecycle rather than an annual campaign. A pure server planner now identifies missing contacts, verification/declaration requests and disputed cases. Task keys bind tenant, subject, responder and wording version, never the season; repeated imports/season rollovers cannot produce a new task key by themselves.

New canonical players begin without consent decisions. Completed grants, denials and withdrawals remain recorded across seasons; transient mailbox verification expiry does not expire a historical consent decision. A new guardian requires their own verification without inheriting or overwriting previous responses. New purposes/approved wording versions require fresh answers. Missing contact details create a staff task. Disputed authority creates club-review work and a publication-review requirement instead of automated invitations. No choice is automatically granted.

Five native cases cover these planning rules. Registration, manual person creation and import entry points still need explicit planner/outbox integration, with fresh contact checks, idempotent dispatch, reminders for incomplete cases only and household delivery deduplication. The planner does not itself send messages or implement the publication hold read model; those are release requirements.

## Requested electronic-consent evidence

Owner requested a stronger auditable receipt with server submission date/time and supporting IP metadata. Add to the release work: server UTC submission/verification timestamps, canonical signer and child binding, the exact versioned authority declaration and explicit intent, exact per-purpose choices/wording snapshot, challenge/session references without raw codes, immutable changes/withdrawals and an exportable receipt. Protect the receipt with a verifiable platform seal or equivalent tamper-evident audit design; a plain editable checksum is insufficient.

IP is supporting context, not identity proof. Collect only a validated address from an explicitly trusted hosting edge, disclose its purpose, restrict access to consent audit permissions, encrypt sensitive evidence and define justified retention. Do not collect location or device fingerprinting by default. Neither logging IP/time, typing a name nor a platform receipt seal is automatically a qualified electronic signature by the responder. An optional recognised signing/timestamp provider is a separate jurisdiction-aware integration if the required assurance demands it.

Reviewed official Swiss sources: [BAKOM on legal effect of electronic signatures](https://www.bakom.admin.ch/de/23-welche-rechtskraft-haben-elektronische-signaturen) and [FDPIC club data principles](https://www.edoeb.admin.ch/en/data-protection-in-clubs-and-associations). These support keeping signature level distinct from audit evidence and applying purpose limitation/transparency/minimisation. They do not constitute case-specific legal clearance. No IP collection or signature claim is enabled by this package.

## Scope clarification: every member

Owner confirmed the declaration/consent workflow applies to all members, including adult players, staff, officials, volunteers and other member categories. A canonical member able to act for themself uses the SELF path. A parent/guardian or other representative needs a separate authority assessment for that subject. The core contains no player-only filter, fixed age threshold or country inference. Multiple roles share one canonical tenant/person profile.

Keep privacy-notice acknowledgment separate from optional media permissions and representative authority. Refusing publication must not block membership, create an account/role change or cause annual re-solicitation. Season-neutral onboarding covers self responders as well as guardians. Specific jurisdiction/capacity/representation policy must be reviewed before activation.

## Versioned authority policy, declarations and staff reviews

Added immutable authority-policy versions with exact wording/flags hash and draft → approved → retired lifecycle. Approval requires live explicit template-approval permission and an active same-tenant canonical approver. The policy stores the exact self/representative declaration, intent, identity notice and review wording. No sample wording is approved by this package.

After mailbox verification, recordConsentAuthorityDeclaration rechecks the invitation/session within a serializable transaction, validates an explicit typed signing name, basis, authority/intent confirmations and known-objection answer, and stores exact response, server assessment snapshot, policy hash, mailbox verification reference/time and server submission time. Request-key replay is exact; changed content cannot overwrite a declaration.

The trusted server assessment must address the subject's own rights and expected responder independently of submitted flags or imported relationships. Uncertain authority, unmatched names, objections or unresolved subject rights create REVIEW_REQUIRED. A request merely waiting on an existing case records WAITING_REVIEW, avoiding a new review loop. Missing intent records DECLINED. ACCEPTED is an authority-declaration outcome, never a media grant or qualified signature.

Staff reviews are append-only, sequenced and tied to the actual active reviewer, reason and exact request. Every approval explicitly confirms authority, no unresolved objection and satisfaction of the subject's own rights. Declined signing intent and waiting records cannot be overridden. Cross-responder cases are assessed at canonical subject scope; a fresh declaration cannot bypass an unresolved/rejected case. Later named staff reviews can record changed facts without editing old history.

The current manual proof issuer still represents actual staff review. Future automated email/declaration proof issuance must record policy provenance explicitly, without attributing an automated decision to a staff member as a manual individual review. Public route, policy/rights assessment implementation and publication-hold integration remain disabled/pending.

## Validation and environment

db60af7 passed both governance workflows but exposed a raw row-lock serialization error and a challenge-ID narrowing type error in import verification. Added a shared retry classifier for Prisma P2034 and PostgreSQL 40001/40P01 surfaced as P2010; unrelated SQL errors do not retry. Corrected the ID type guard and applied bounded retry recognition to the affected consent transaction services.

The Windows executor became unavailable. New policy/service/retry and database test source was syntax-checked where possible, but new tests are not claimed passed locally. Disposable CI now covers exact policy hashing, all-member self/guardian routing, objections/waiting/review resolution, exact replay, mailbox expiry rollback, policy/tenant constraints and immutable histories. No shared migration applied; new CI pending.
