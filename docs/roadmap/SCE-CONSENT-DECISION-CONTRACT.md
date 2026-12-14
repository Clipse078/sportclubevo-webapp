# Consent decision contract — PKG-04 foundation

Implementation status: internal decision core only. Public forms, persistence, expiring links, identity verification, reminders and campaigns are not yet implemented.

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
