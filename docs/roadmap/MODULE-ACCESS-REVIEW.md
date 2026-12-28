# Module access review · 2026-12-23

**Scope:** club administration and FC Allschwil's board access. Starting revision `6d18ac6393de6a5e8ab96cd7ebd6029af8a2ced6`. New code is a preview candidate, not a production release.

## Completion review for every feature and module

Apply [Tulip Digital Manifest](../TULIP-DIGITAL-MANIFEST.md) §10.2 before implementation and after the final change. Record role, tenant, object, action, expected and actual access and test evidence. Update policy, navigation, role editor, presets, tests and this inventory where affected. Document unchanged decisions. No automatic grants. The FCA decisions below remain club-specific.

## Approved access decisions

| Destination | VL member | Responsible manager |
| --- | --- | --- |
| Sponsoring | sponsoring.view + sponsoring.manage (owner-approved operational access) | same rights, separate from campaign-send and finance |
| Roles | roles.view | roles.manage / roles.assign, separate delete authority |
| Seasons | seasons.view | seasons.manage |
| Facilities | facilities.view | facilities.manage |
| People & access | users.view | existing invite/manage/impersonation authority only |
| Reference clubs | org.view | org.manage |
| Competitions | competitions.view | competitions.manage |
| Provider mapping | teams.view | teams.manage |
| E-mail sender | restricted to existing tenant administration authorization | existing administrator authority |

Do not expand members, sensitive consent, disciplinary, confidential person domains, platform, or outbound-send permissions by granting umbrella administration. Keep inactive users inactive. Existing operational roles otherwise remain unchanged. Every tenant retains its own authorization configuration.

The upcoming VL invite preset includes the approved additive read supplement and Sponsoring management. Existing tenant role rows are not auto-synchronised by this code.

The live FCA board role was updated through the role editor (nine read keys), plus sponsor view and a dedicated Nicole sponsor-manage override were added with scoped audit records. Nicole’s direct `/dashboard/sponsoring` route and write-capable “Neuer Sponsor” action were verified through the authorized built-in user preview on the current live deployment, without performing a write. Preview mode was ended. No send, invoicing, or deletion. Subsequently, the owner expressly requested operational Sponsoring access for all VL members. On production revision `14c0c8a`, the FC Allschwil Vorstandsmitglied tenant role was updated using the role editor, adding only `sponsoring.manage`. Both Sponsoring switches remained checked after reload; four active assigned members inherit it and the inactive membership stays inactive. The dedicated override remains unchanged. No other role, tenant, sends, sponsor data or finance permissions changed. Do not replay these live changes automatically. For future reconciliation, compare only the additive approved keys against the tenant role, review affected active users and overrides, then apply through approved administrator workflow.

## Release gate for future work

1. Inventory changed routes, navigation entries and permissions. Explicitly classify each feature as common read, functional management, restricted, or unavailable.
2. Compare menu visibility with actual server route and API gates. Check effective access (including overrides, scoped roles and active membership), not only a role name or stale token.
3. Assess existing user/role gaps and new invite presets. Propose additive changes; do not silently broaden roles, enable private data, reactivate users or assign platform permissions.
4. Regression tests: authorized reader, functional manager, unauthorized user, inactive membership, cross-tenant attempt, write/delete/send separation, and locked roles or selections.
5. Update the access inventory test with review rationale when permissions or destinations change. Record signed-in previews and actual migration results. Release only with explicit approval.

## Candidate UI work

Active-first roles, facilities and accounts; filters preserve history. Read-only role details and appropriate action visibility. Provider mapping retains filters for empty results, corrects search input and reduces navigation history noise. Reference-club create action obeys manage rights. Competitions shows scope and filter reset. Email sender compatibility and technical details are collapsed without deleting active configuration. Seasons uses shorter descriptions and existing searchable status review.

## Acceptance pending for operational preset follow-up

Independent Node execution of exact permission/navigation fixtures passed the inventory, delegated read navigation, sponsor read/manage separation, assignment tab visibility and future preset exclusions. The route lifecycle workflow runs the regression gate. CI, signed-in visual checks at 320/390/1440/3440px, keyboard and effective-role route checks; performance measurements and independent UX/UI 9.5/10 assessment are pending. No code promotion until these are verified. Existing protected administration-only destinations remain intentionally restricted.


## Sponsor labels (feature/sponsor-cup-labels)

Existing sponsoring page and organisation GET/PATCH/POST routes only. Read uses the existing sponsor view gate; create or change labels requires existing sponsor manage authorization and current tenant scope. No new permission or route, no change to roles, active-membership requirements, send/finance access, or navigation. The API resolves the current tenant, never accepts a tenant from the label payload. Labels are descriptive; no invoice, engagement, contact or public publication is created. Verify reader/manager/denied/other-tenant scenarios in preview before release.

Sponsor billing master data extends these same existing read/manage routes and tenant predicates; fields are not included in the directory response or exported to public pages. No new role, billing eligibility, automated dispatch, engagement or invoice-routing change. Optional details are validated server-side, omitted PATCH fields are preserved, and existing records remain nullable. Signed-in matrix review remains required before release.


Sponsor label colors: no new route, permission or navigation item. Existing sponsor view gate reads tenant-scoped display colors; the existing sponsor manage PATCH gate edits only labels assigned to the tenant-scoped sponsor after the update, inside a single transaction. Color keys are canonical, allowed palette values only, and no financial, send or membership permissions or roles change. Read-only, denied, cross-tenant and omission regression tests added; signed-in preview still required.

### Sponsoring → Finance handoff (2026-12-23, draft)
- Sponsor manage rights prepare/submit engagements; existing Finance view + admin rights approve, issue and send. Sponsor recipient visibility still also requires sponsoring.view. No role changes, member eligibility changes or tenant boundary changes.
- New in-app-only notifications use active tenant membership and effective permission checks, and do not send email. Requests, questions, previews and issuance are tenant scoped. Preview tokens bind request version, user, recipient and reviewed snapshot; final issue is separate from dispatch.
- Release requires CI, isolated migration verification, signed-in synthetic preview and explicit STAGE/PROD approval.

### Sponsor lifecycle (2026-12-23)
- Existing sponsor read/manage gates still govern profile/directory and renaming. Archive and restore use the tenant-scoped existing PATCH route, with a separate expected-status payload; admin-only DELETE on the existing organisation endpoint is denied during impersonation. Actual tenant Club Admin or platform Super Admin required for deletion, not board or sponsoring permissions alone. No new roles or permission grants.
- Archive keeps all history; active recipient eligibility remains unchanged. Permanent removal requires prior archive, exact current name, absence of dependent records and transactional audit. No live deletion or invoice sending in verification.

### Sponsor visibility and one-time event billing (2026-12-23)
- Existing sponsor manage permission only; channel updates are tenant-scoped, non-impersonated, active-only and audited. Existing visibility remains legacy-scoped until explicit selection. No send permissions, no role grants. Website public-safe projection has no external consumer enabled in this release candidate. Event selection uses existing tenant-scoped published eligible event catalogue. Recurrence still needs an ongoing qualifying contract. One-off source selection never issues or sends an invoice.

### Unified communication engine — contextual sponsor history draft #1116 (2026-12-23)
- No new menu/route, permissions or grants. Existing `/dashboard/sponsoring/[id]` context section is independently authorized with existing sponsor read AND Communication Center view roles, using the effective actor and exact tenant/source context. Existing central inbox global role policy remains unchanged; sponsor permission alone grants no broader mailbox reading. A reader can only see explicit linked EMAIL records, not private SCE threads, trash, other sponsors or foreign-tenant attachments. Denied and unavailable states are separate. No send/reply controls in this context yet. Archive stays historical read-only. Existing comment, finance and consent policies remain separate.
- Existing central inbox assignment/status, read/star, mailbox batch and reply service scope now require current tenant/conversation visibility; no bulk operation reaches invisible IDs. Preserve owner/idempotency and explicit mailbox sender. Provider reconciliation and selection prototypes have no route or scheduler, no permission changes and no live invocation. Role fixtures and synthetic Chromium tested; signed-in context/reader/manager/admin matrix remains pending because new preview origin requires independent login. No release or broad access change.

- Inbox reply recovery keeps existing reply and mailbox gates. The client freezes the submitted request for a repeat, and the server applies the existing visibility, tenant, thread and actor ownership checks before returning its prior result. Tests use synthetic messages and a mocked provider.

- Attachment reads now require the tenant on attachment links and both message and parent conversation. Private SCE threads use the same exact tenant/user participant scope for the inbox and its downloads. Existing role checks and published recipient-snapshot boundaries are retained. No grant or policy rollout.

- Record-native sponsor draft review: existing sponsor manage AND inbox reply for active tenant/key, user and sponsor, independently verified on every server action; impersonation and mismatched actor or tenant blocked. No additional permission, route, menu or personal mailbox link. Only complete known eligible addresses, explicit cap 25; duplicate opted-out/linked-person sources are excluded. Profile eligibility derives from existing history read gates (no extra eager queries), not authorization; two read-only actions recheck fresh effective permissions and recipient evidence. No recipient mutation, storage upload, message persistence or external delivery enabled. Reader and archived history retained, no change to private comments or billing.


### People directory create controls — 23 Dec 2026 independent draft
Existing POST `/api/people` grants create through `people.manage` OR `teams.manage`. Extract those exact keys into a shared gate, use current active-tenant request authorization for both existing header and empty-state create affordances, and do not mount the create sheet for read-only users. No access expansion, role or permission changes. Independent DOM fixtures and CI pending; actual reader/manager/admin preview verification required. GET directory contact fields and existing contact-view policy require separate review, not a silent authorization change.

## 24 December 2026 · Vereinsentwicklung

Five duplicate navigation children removed. The parent retains board membership and strategic view gates. Sitzungen retains independent meeting permissions. Existing deep links remain. Strategy lifecycle and strategy/goal order require targets.manage and tenant-scoped visible records. Task order retains targets.view plus tasks.manage. History loads only after the corresponding detail authorization, scoped by tenant and entity. No grants or membership changes. Signed-in role matrix and migration rehearsal remain pending.


### Private case files · 25 December 2026

Existing Vorfälle & Disziplin route, same tenant administration gate. Additionally require active account, current membership and explicit active tenant-wide membership management role. No impersonation, board or team shortcut. Creator and designated case team only, current ACL controls all revisions and counts. Only creator may change access. No delete, sends, publication or uploads. No new grants. One eligible STAGE admin. Verify existing admin, revoked and inactive accounts in signed-in shell before release.

### Stock and approval revision · 25 December 2026

Existing admin routes. Active tenant membership plus active tenant-wide role required. Tenant-wide teams.view or people.view and effective permission checked for recipient lookup and issue. Requests limited to current owner or assigned reviewer after submission. No self-approval or automatic access grants. Archive only with no outstanding loans or repairs. UI and permission test on isolated STAGE pending.

### Internal website preview · 25 December 2026

Within existing organisation route, require active account, membership and tenant-wide org.manage + teams.view + website.manage. Team assignment additionally requires teams.manage. Deny impersonation, scoped roles alone, invalid selections, same-author approval and changed structure. No grants or public endpoints. Verify signed-in admin and denied alternatives on isolated STAGE.

### Sponsor files · 25 December 2026

Additional live active membership and tenant-wide sponsoring.manage role check for nav, list, write and download. Archived items and inactive sponsors ineligible for download. No implicit platform grant. No scanner enabled or upload performed.


### Audience preview · 25 December 2026

Only active tenant-wide organisation viewers with target group view plus club communication view/send may preview the counts. Recheck tenant, actor, effective grants, live roles and selected active units on each preview. No impersonation or send. No permissions changed.


### Discipline categories · 25 December 2026

Same active tenant administration gate. Only explicit settings are shared across managers. Case content never populates shared category suggestions. Recheck tenant, actor and current settings version. Priorities and deadlines require case access.


### Forms history · 25 December 2026

Admin gate plus active linked Person, explicit tenant-wide people view, people audit, consent audit and consent media view for consent history. Tenant membership, role and actor rechecked on server. No contact details, guardian names or evidence IDs returned. No write permissions added.


### 25 December 2026 · Material movements

Same route and operator gate. Extension/defective return require an existing scoped loan plus explicit team or person read capability. No extra grants. Search is in-memory, no borrower IDs or history notes in list props. Actor/tenant binding, stale writes and denial covered using synthetic local contexts only.


### 25 December · Private cases

Existing admin requirement and explicit case grant retained. Only creator or assigned lead can change outcomes or measures. Additional case members may append notes to open cases. Only creator can adjust membership and can revoke others after closure without reopening. Tested local denied writes, stale revisions and prior access revoked. No new permissions or routes.


### 25 December · Website & Teams

Existing restricted review route only. Order action repeats tenant, actor, season, team, unit and management checks. Internal approval requires a second eligible actor and explicit label review. No grant or website changes. Automatic screening cannot recognize every personal name.


### 25 December · Organisation inspector

No new destination or permission. Inline unit edits reuse existing ORG_MANAGE API. Inline functions require ORG_MANAGE, PEOPLE_VIEW, PEOPLE_MANAGE, active tenant membership and direct tenant-wide grants, no impersonation. Read/write check current unit and active tenant-scoped identity. Only seasonless teamless PersonAssignment changes, never role grants, new logins or governance. Added mocked permission, active identity, scope, stale update and duplicate tests. No reconciliation or assignments executed against live data.


### 25 December · Sponsor documents

Require active sponsor, matching tenant, permitted operator and no impersonation. Browser supplies no scan verdict. No new role grants or public file URLs. Recheck stale scanner responses against sponsor, file content, digest, archive flag and pending state.


### 25 December · Internal requests

Retain user administration gate and separate team permissions. Current assignment controls the list and detail. Original delegate cannot substitute their own reviewer on new directed assignments. Material issue remains gated by current team scope and approval. History excludes hidden drafts. No additional permissions, approvals, signatures, notifications or guardian writes.


### 25 December · Material action parity

Require the existing Vereinsleitung workspace and management gates plus active administrator membership for stock writes, with additional live tenant team permission for issue via approval. Ordinary requests remain independent. The Material navigation is still the older management group plus workspace and may show for managers without the stricter admin grant. Never relax the page gate for navigation.


### 25 December · Case review

Only a creator or explicitly authorised lead can record a follow-up result. Outside actors and committee participants cannot change deadlines. Team grant and removal summaries stay within the private case. Existing admin and creator-only grant checks unchanged.


### 25 December · In-app preview

Require tenant-wide org view, audience view, club view and club send grants plus active membership and tenant on each preview. Counts only. No additional route, message, delivery channel or grant.


### 26 December · Seasonal team totals

Same organisation view and manage gates. Season choices require an active team in this tenant. Count-only team projection in the inspector. Keep website and assignment permissions separate and deny public team selection if either the parent or seasonal visibility is off. No destination, grant or role changes.


### 26 December · Consent and tenant status

Require active tenant in the membership relation for discipline, stock and form operator queries. Retain tenant-wide consent audit, media view, person view and person audit checks. Read canonical review holds only for the selected active subject. No additional personal fields in the client, no change to grants or decision authority.


### 26 December · Sponsor documents

Enhanced forms preserve the exact same origin and authorisation gates. The new inline request header changes only the successful response representation. Scanner grant is rechecked against current active membership and tenant-wide sponsorship management after inspection. Test covers role revocation in flight.


### 26 December · Measure ownership

An assigned participant must already be eligible and explicitly listed on the current private case. Assignment does not grant read access or change authority to close a case or measure. Counts use current case ACL and authenticated actor. No notifications or automatic sanctions.


### 26 December · Inventory return dates

Overview sends stock quantities and date aggregates to client controls without borrower identities. Detail retains existing directory checks and server-side validation. Inactive borrowers cannot extend. No outbound reminders.


### 26 December · Request stock projection

Only offer id, label components and aggregate free quantity leave the database for the picker. The reviewer preflight queries the selected article and team when permitted. Staff, borrower ids, stock notes and repair history are excluded. A disabled approval control never replaces server checks.


### 26 December · Team assignment editor

Reuse the existing org, website and team read/manage gate including tenant-level grants. Only eligible managers load the team names with season links on the overview. Save rechecks active context and team, unit and season scope plus link version in a serializable transaction. Server-side audit, no deletions or public integration.


### 26 December · Seasonal audience scope

Existing tenant-wide communication and org checks plus people and team view permissions for optional roster expansion. Active season links, active tenant team, active tenant persons only. Server ignores browser person and season fields. Resolve with existing sender scope, safeguarding, preferences and active delivery memberships. Recheck actor grants after resolution. Return counts only. No recipient persistence or delivery.


### 26 December · Case timeline safeguards

Current case ACL and active tenant admin checks remain the source of access. Search uses only the authorised history already rendered, with no query string, storage, or general feed. Private edits wait for hydration before accepting input. Native submission no longer defaults to URL parameters.


### 26 December 2026 · Organisation guardian counts

IN_APP previews derive identities from current active, tenant-scoped rows without fetching names or email. The shared guardian lookup now verifies both person tenants as well as the relationship tenant. No new grants. Only the aggregate survives the request after a membership and actor recheck. Synthetic tests cover stale contexts, detached accounts, blocked preferences, primary-only policies and collector isolation. Neither dispatch nor external traffic was run.


### 26 December · Scheduled organisational membership

The shared unit selector applies the existing tenant check in the database query and limits current appointments to startsAt <= now < endsAt, allowing empty bounds. Future appointments marked ACTIVE used to pass the end-only check. Existing role, person and communication checks remain necessary. Query-contract coverage uses synthetic records only.


### 26 December · Recoverable form errors

The optional inline marker chooses fixed error copy only. Membership, actor, tenant, role, reviewer and stock checks remain ahead of changes. No raw values or drafts in URLs, browser storage or error payloads. New UI test and synthetic SQL-adapter checks, including cross-tenant rejection. Existing destinations and roles unchanged.


### 26 December · Delegated observations for incidents

Only explicitly listed active case readers assigned the individual measure can submit this observation. Other readers cannot submit by forging an author. Owner and creator retain exclusive decisions, revision conflicts reject stale writes, revoked access clears the working response and leaves history private. The existing admin checks and latest case ACL govern summary counts. No new permission, publication, upload, notification or sanction.


### 26 December · Website review selection

No new endpoint or grant. Browser filtering changes presentation only. Save and independent approval still require a live tenant reviewer, revision and fresh source checks. Reject empty first drafts and identical repeated drafts server-side. Private, invalid and unassigned teams cannot be newly selected. No contacts, publication or website integration added.


### 26 December · Sponsor grants

The same sponsor route gate and direct active tenant SPONSORING_MANAGE grant are required. Added non-memoized checks for revocation during file handling. Private filtering is limited to scoped list metadata and runs in memory. No file bytes or verdict evidence enter client props. Explicitly exercised session change, impersonation, missing membership, scoped role query and revoked grants with mocks. No expanded audience or external service.


### 26 December · Shared person selection

No directory fields, read scopes or eligibility rules changed. Component uses the existing authorised lookup and raw search terms have no form field. Changing purpose drops previous history and closing the panel unmounts sensitive results. Server checks remain authoritative.


### 26 December · Incident agenda visibility

The extra date uses the same current-revision tenant and member filter as the existing due date. Category choices derive only from the authorised overview rows and never change the shared category suggestions. No extra case text, outside feed, notification or website exposure.


### 26 December · Audience selection scope

No automatic expansion. Active children of selected units require an explicit user action and submit as ordinary unit IDs, subject to the existing 100-unit cap and server checks. Only active parent references in the same supplied scope are passed. Seasonal inclusion requires active team ownership in addition to the existing roster, role, safeguarding and preference checks. No dispatch, IDs or addresses returned by the preview action.


### 26 December · Targeted internal drafts

Unchanged operator gate. Recheck all selected IDs against activeAdmin(t) in one lookup. Invalid, foreign, duplicate, over-limit or mixed self and others fail as a whole. Each draft is separately owner-scoped. A reviewer is locked to the assigning admin and cannot read unsubmitted answers. No distribution to ordinary members or guardians and no consent or notification side effects.


### 26 December · Return grouping

Existing server stock gating and borrower scope remain in place. Date groups come from the already visible borrower and item revision. The reducer independently checks quantity on that borrower and that exact date. Mismatched operations and dates are rejected and do not expose any other loan.


### 26 December · Reversible organisational labels

Reuse the existing ORG_MANAGE, PEOPLE_VIEW and PEOPLE_MANAGE active tenant staff guard, no impersonation. The history toggle reads only unit-level inactive functions for active people in the current active unit. End and restore use the same person, unit, tenant, no season, no team, expected state and timestamp inside a serializable transaction. Active duplicate labels prevent restore. Logs record actor, assignment and unit without custom label text. No role, login, membership, contact, website or communication eligibility change.


### 26 December · Question editor

No route or grant changes. The server still validates active tenant operator, actor binding and prior version before insert. Preview uses local form controls only. Question reordering applies only to the proposed version. Preview answers do not enter the server action payload. No signature, sharing, web storage or messaging.


### 26 December · Narrowing an archived ACL

No new permission. Only an active eligible creator already on the latest ACL may remove another existing reader. No self-removal, replacement grant or assigned successor. The creator takes responsibility if removing the lead. Existing whole-team restriction stays separate. Reasons and removed names stay within the restricted revision history. Earlier grants cannot restore access. Checked creator, lead, unrelated account, withdrawn grant, former eligibility and other tenant. No live role or case change.


### 26 December · Case reviewer names

The account query still selects only id, firstName and lastName after the active scoped administration gate. Labels are for display only, never used as keys or as proof of authority. No contact details, photos or extra people loaded. Synthetic test verifies roster order independence and identical grant set.


### 26 December · Website review freshness

Existing active tenant editor gate, no delegated impersonation. Stamps stored in existing internal selection JSON only. Public projection remains label-only. Missing hidden, invalid, cyclic or orphan ancestors cannot be auto-selected. Stale approvals must return to draft. No extra permission, route or grant.


### 26 December · Draft archive

No new route or grant. Existing active operator, actor and tenant checks apply. Only the draft owner may park or restore a current revision. The record stays a draft, hidden from reviewers. Archived records cannot be submitted or edited until restored. Reviewed or submitted records cannot enter this archive.


### 26 December · Material stocktake
- Same inventoryContext and bound actor, tenant, article and revision checks as movements. Server derives adjustment, rejects missing confirmation, invalid stock and unexplained differences. Does not expose borrowers or modify loans or repairs. Retains article history.


### 26 December · Private case assignments
- Local filter uses only the existing eligible picker. No query logging or extra roster source. Current creator gate, admin eligibility, tenant and latest revision ACL still required. Reject repeated committee members, creator or owner duplication, non-string grants and no-ops.


### 26 December · Contract release check
- Added a scoped metadata reread on GET. A file lacking current clearance, an unarchived record, the same digest or an active sponsor cannot be returned. No new access role or scan endpoint.


### 26 December · Forms resubmission privacy
- History projects only a prior submitted revision for the same authorised reviewer and current record. Cases and forms use only their own eligible account lists for label collisions. Active admin status of applicant checked again before approval. No widened permissions or external actions.


### 26 December · Seasonal website suggestion
- Read-only action repeats reviewContext and bound tenant/actor checks. Require both seasons to be active in the same tenant via active teams, chronological ordering, a fresh source approval, and no target version. Return current selection IDs and skipped count only. An editor must still save the proposed draft and a second person must approve.


### 26 December · Consent history
- Existing operator, audit permissions, subject and tenant checks on every page. No cross-purpose cursor, evidence hash, guardian contact or mutation. Recheck holds for each read. Current withdrawal stays visible alongside historical entries. This is read-only, not a public authorisation source.


### 26 December · Chart team shortcuts
- Reuse the existing tenant-wide seasonal editor context only. No new read grants, URLs, storage, writes or recipient expansion. Skip ambiguous primary links and inactive units. Existing authenticated update and audit path retained.


### 26 December · Approved material summary
- Only on the scoped owner or reviewer detail with current inventory and team grants. Limit the existing lookup to one current article and active team, compare both labels and IDs, and project a single balance. No holder IDs, movement notes or borrower list in Forms. The linked inventory page enforces its own permissions.


### 26 December · Forms and material presentation
- Both desks keep existing route, membership, manager and row permissions. Review tabs and counts use the authorised rows only. No new route, grant, stock or decision action.


### 26 December · Case work filters
- Filters operate on the server-authorised case detail. No extra case or private content fetched. Review view for managers only. The new links use a fixed fragment. Reducer tests confirm persisted indices despite deadline sorting. Denied unrelated users, cross-tenant reads and post-revocation writes in isolated tests.


### 26 December · Website label ambiguity
- Test only labels that reach the selected, privacy-filtered preview. No probing adjacent private branches. Server rejects save, approval, and reuse of ambiguous public trees through the same projection. Neither publication nor a public endpoint was added.


### 26 December · Sponsor metadata scope
- Reapply current user, active tenant and sponsor administration checks after a nonempty document lookup. Project only title, document ID, date, category, size and release state. A missing, mismatched or stale verdict cannot become a download. Existing GET and POST checks remain independent. No new caller-configurable scanner or upload destination.


### 26 December 2026 · Compare private incident corrections on demand

Existing admin route and explicit current case ACL required. No new permission, grant or navigation. Server action rechecks active account, tenant, current lead/creator, revision and case membership after reading both scoped historical entries. Both historical ACLs must include the actor. No URL text, external output or writes.


### 26 December 2026 · Distinguish duplicate team, stock and account options

Only already visible names and internal IDs from the existing tenant and permission-filtered sets. No new lookup or recipient. Presentation only, unchanged canonical IDs, history and decision rules. Synthetic duplicate account and selection tests passed.


### 26 December 2026 · Fix Prisma tenant status typing and strict form and case checks

No policy change. Retained tenant status, membership, independent reviewer and owner predicates. Explicit missing-record handling for form views. Verified isolated tests with generated ORM types.


### 26 December 2026 · Withdraw internal website approval without losing team selections

Same website review permissions, explicit tenant and actor, active membership, revision, fresh structure and saved selection. Reject selection edits during withdrawal. Private parent IDs stay out of the projected website labels. No grant or publication.


### 26 December 2026 · Separate consent and material person searches and recheck grants

Inventory requires its own workspace and inventory scope, consent requires audit scope. Each checks actor and tenant before and after read. Project only active names and IDs, no contact details. Fail closed on changed scope for consent history as well.


### 26 December 2026 · Keep organisation role identities clear through selection and confirmation

Recheck current actor, tenant, membership and live role grants on return from organisation staff lookup and unit function reads. Recheck active unit after search. No new contact fields, permissions or routes. Individual assignment actions still use exact IDs and optimistic version checks.


### 26 December 2026 · Clarify seasonal primary changes and distinguish matching organisation names

Choice labels only use scoped active rows. No new permission or read route. The actual website preview and team navigation retain their label-only projections, separate from private picker context.


### 26 December 2026 · Show withdrawn website reviews correctly in private season history

Revalidate live grant after season and history reads and immediately before an internal review write. History only projects revision, time, decision and self vs club administration. No additional actor names, IDs, stored selection or stamps returned.


### 26 December 2026 · Recheck live discipline roles before returning cases and recording changes

Maintain the current per-case latest-revision restriction plus a final active tenant role query. Require the actor on list, history, field comparison, writes and configuration. Include assigned readers and new delegates before writing. Removal of an inactive reader remains possible. No additional outputs or permission grants.


### 26 December 2026 · Distinguish name collisions in loan and consent pickers

No new identity fields sent. The opaque person key remains unmodified for server validation, unrelated names and contact details are not consulted.


### 26 December 2026 · Find open cases without an active lead and recover assignments

Derive the missing lead from already-scoped rows and eligible reviewers. This adds no grants, case reads, automatic transfers or organisation-based access. Only the creator can replace the lead and only authorised users who already have case access see the indicator. A case with no eligible creator still needs a separate recovery decision. Do not grant generic admins access.


### 26 December 2026 · Surface the latest consent decision for each purpose

No permission changes. Lookup still requires the admin and people/media/audit grants. Recheck the subject is active and restrict guardian links to the same active subject. Return only purpose, decision label and sequence in this summary. Historical records do not authorise publication.


### 26 December 2026 · Respect explicit tenant denials in private workflow grants

Keep route permissions and current role checks. Exclude tenant-scoped DENY overrides for grantable permissions from incident and form reviewer lists and private workflow checks including sponsor documents, org review, audience, consent and stock target permissions. Only explicit tenant-wide, non-template, active roles qualify. No new grants.


### 26 December 2026 · Show seasonal team assignment history inline on demand

Existing active tenant seasonal editor only. Actor and team rechecked after reading, with tenant, season and three permitted action types in the query. No raw audit payloads or personal identifiers returned. Cross-tenant, deactivated, stale, denied and revoked access tested locally. No route or grant added.


### 26 December 2026 · Load material choices only for requests that need them

New picker action binds actor and tenant, requires current Forms and Material access plus team access before and after reading. Only authorised selector labels, scoped IDs and aggregate availability go to the form. No stock notes, loan keys, recipients or changes to grants.


### 26 December 2026 · Compact incident filters on phones and distinguish private PDF actions

Existing private scope and scanner rules unchanged. Refresh re-reads the authorised route. No scanning, downloads, extra grants or release triggered by refresh.


### 26 December 2026 · Prioritise older approvals and align request and stock times with club days

Only the submitted rows already scoped to the creator and designated reviewer show the other party's existing active administrator label. No general user lookup or additional permission. Invalid zones fall back to UTC.


### 26 December 2026 · Reconcile stock balances with on-demand movement history

Bind history to tenant, actor, stock article and displayed revision. Read administrative and workspace access before and after, gate holder names by directory permissions, and project no raw identity or old article fields. Hide the history again on error, collapse or late response.


### 26 December 2026 · Compare website selections with the last internal approval

Only aggregate change counts and a version number reach the comparison view. No historical identifiers or snapshots. Existing opt-in, reviewer and revocation checks remain. No live website connection or publication.


### 26 December 2026 · Check custom environment isolation under conflicting app settings

Pure policy calls with synthetic environment objects. No connections or credentials. Keep the actual provider allowlist disabled and confirm it again before hosted checks. These tests do not attest to the deployed environment.


### 26 December 2026 · Explain pending private PDFs when no scanner is configured

After the existing scoped document index check only a configuration boolean reaches DocumentList. No worker, network call, upload permission, verdict or download policy change.


### 26 December 2026 · Surface expired material return dates before a review decision

Reuse inventory and team grants, owner or assigned reviewer scope and existing approval transaction. Project only the submitted deadline for permitted users. No additional lookups or inclusion of a stock or team catalogue.


### 26 December 2026 · Distinguish selection changes from website tree changes

Compare prior approved and current JSONB snapshots inside PostgreSQL in the same tenant and season. Only a boolean accompanies the existing counts. No historical names or additional queries.


### 26 December 2026 · Reuse active stock labels and filter inventory by location and category

Only active labels from the tenant's latest stock revisions are suggested and only to inventory editors. No global catalogue or profile query. Exact filters stay local.


### 26 December 2026 · Show personal and review deadlines in the confidential incident queues

Reuse the latest tenant-scoped case reader list. Derive task aggregates in the same query without projecting facts or measure text. Review date and count require the lead or creator. No additional access or changes to writes.


### 26 December 2026 · Show form changes in preview and skip identical versions

Existing administrator and tenant checks, revision collision handling, version pinning and response visibility are unchanged. The comparison uses definitions only.


### 26 December 2026 · Align private history and PDF dates with the club calendar

Read the current tenant time zone only after existing gates. No client-supplied zone, new audience, public output or alteration of stored timestamps. One additional narrow tenant query on demand for nonempty team history.


### 26 December 2026 · Add a read-only rehearsal check for the isolated fixtures

One read-only statement gated by current_database()=sce_acceptance and an active sce-stage-fca with key fc-allschwil-stage. Only booleans returned. Incident scope restricted to nine known synthetic identifiers. No email, user identifier, case details or document data returned.


### 26 December 2026 · Keep the active organisation view across season changes

Only view navigation changes. The GET continues to carry the selected season ID and a fixed view name. The page still resolves the current account, tenant and season access.


### 26 December 2026 · Find private case events by their displayed club date

No additional data leaves the case. The search remains local to the detail view after current per-case access checks. Browser test verifies the date does not enter the URL.


### 26 December 2026 · Prioritise request creation and bring the forms inbox into view on phones

Same eligibility, conditional editor and on-demand history. The controls render together on the applicant list only.


### 26 December 2026 · Surface overdue stock on phones and order it by oldest deadline

Only uses the existing authorised list in memory. No new reads or writes. Synthetic Chromium tested 500 rows, oldest first, archive, upcoming, reset, keyboard and responsive widths.


### 26 December 2026 · Audit template versions inline without exposing old field text

Each read revalidates the current administrator, bound tenant, actor and template, then confirms active access before returning. Request and answer tables are never queried by this history. No earlier labels, instructions, options or internal IDs in its result. Earlier actors without active admin status have a neutral label.


### 26 December 2026 · Add a selected organisation unit directly to the private audience preview

The inspector action exists only under the authorised preview provider, for IDs in the supplied active tenant selection. This is a local picker. The explicit count still goes through the existing permission, membership, protection, preference and guardian checks. No send action added.


### 26 December 2026 · Keep overdue stock and filters together on narrow displays

Same authorised inventory and private local filters. No new permission or destination.


### 26 December 2026 · 06h Zurich checkpoint for the isolated STAGE release and verification

- The hosted browser reached sign-in on all five protected sections. Signed-in verification on this release remains pending. No named identity inferred from the admin role. Guarded aggregate reads on isolated sce_acceptance / sce-stage-fca / fc-allschwil-stage confirmed 9 private fictional cases (7 open, 1 closed, 1 archived) with a continuous history and a single active initial reader, 9 articles, 3 templates and 3 untouched private drafts. A hierarchy, mapped and pending assignments, one active team season and the active sample sponsor were present.
- The initial owner's role hints cover inventory gates, sponsorship, website and audience preview. No second qualifying administrator or website reviewer appeared. No self-approval. The sample owner's actual hosted access still requires a signed-in check. Do not add permissions or make cases visible to another account for a smoke test.
- Read-only synthetic SQL probes covered owner, unrelated identity and foreign scope for each of 9 fixtures across list, detail and history predicates. All 27 combinations matched expectations. This does not authenticate HTTP requests. Local two-session tests returned 404 without private text on a stale save after removal. Competing edits appended one revision only.
- Sponsor release still requires a trusted clean verdict for matching bytes. Neither a deployed worker nor an end-to-end scanner was established. Pending downloads stay blocked. The consent panel reviews decisions and guardian evidence. It does not create electronic signatures. Team navigation and chart approval are internal previews only.


### 26 December 2026 · 07h Zurich release checkpoint and regression tests for revocation and stock movements

- Tests and documentation only. No permission, navigation, route or runtime changes. After verifying the STAGE-only binding, ran the guarded, read-only aggregate against sce_acceptance / sce-stage-fca / fc-allschwil-stage. Fourteen checks true. Only second_admin_candidate and second_website_candidate were false. No permission changes. This is an explicit-role estimate, not a signed-in entitlement test.
- Confirmed 31 contiguous historical revisions with the same sole initial reader/owner across nine synthetic cases, seven open, one closed, one archived and a reopening. Initial balances matched 124 total, three in repair and no loans over nine items. Three private unacknowledged drafts were bound to version one of their templates. Hosted incident route redirected to login. No claim of verification as a named user.
- In memory only, real migration constraints and app SQL with synthetic sessions verified assignment, read revocation between detail and history, optimistic concurrency and repeated IDs across tenants. The additional queue test isolates 250 revoked cases among 500 matching IDs across two clubs. Sponsor checks covered pending, duplicate, rejected and clean outcomes, mid-scan permission loss and mid-download archive. The scanner response was simulated. No real document was handled.
- Reduced local Next.js tests exercised lost grants, repeated identifiers, owner-only drafts, real Prisma role filters, scoped guardian counts, deduplication, consent history, archive and restore, and conflicting approval attempts. The hosted custom environment must keep the second reviewer and clean-scan requirements intact.

### 26 December 2026 · Kaderplanung and seasonal roster assignment

The two views in `/dashboard/org-units` are linked and gated by fresh, explicit tenant-wide Organisation, Teams and People read grants, active account and tenant membership, and existing effective-deny resolution. Impersonated and mismatched tenant contexts fail closed. Data queries constrain both the team and person to the same tenant and the selected season. Planning projects names, permitted profile photos, team membership IDs and eligibility outcomes. Birth dates, contact data and history metadata stay on the server. Draft edits stay in memory and never enter the roster, audience or website sources.

Current-season additions also require an existing tenant-wide Teams manage grant. Search, preview and save each recheck access. The serializable save rereads the season, active team, target memberships, and live grant, rejects stale confirmation or duplicates and audits every committed roster change in the same transaction. Roster onboarding preserves the canonical age and person capacity rules. New or reactivated entries are private on the website. No other team, person membership, staff privilege, guardian preferences or billing settings are edited. Existing surface inventory permissions are unchanged. Synthetic tests cover wrong tenant, scoped roles, impersonation, lost access and a collision. Signed-in STAGE access matrix and real database transaction evidence remain pending.

### 26 December 2026 · Kader lifecycle and comparable seasonal sizes

Current-season roster actions are shown only with the existing tenant-wide roster read and Teams manage grants. Preview and write recheck the signed-in tenant and actor. The serializable write also checks live membership, role grants, exact source team/season, target eligibility and the checked preview. Transfer delegates to the canonical squad service. Ending archives only the selected player or coaching row and keeps the audit in the same transaction. A separate staff addition uses the existing staff role catalogue and canonical service with both explicit access flags false. Staff access changes are unavailable in this surface. The changes create no roles, privileges or accounts. New transfer rows are private on the website. The guardian/preference audience resolver remains authoritative and draft proposals stay in the client. Existing access inventory permission keys and routes are unchanged. Final signed-in STAGE scope and integration evidence remains pending.

### 26 December 2026 · Communication preview checks

- Application `fec3383d`. New-message shortcuts reuse existing club send capability and the existing creation route. Versand read access and existing destination permissions are preserved. Planned and draft filters are only offered to send-capable viewers. No grant was added.
- Recipient preview requires an explicit, valid audience. Optimistic UI state cannot reuse names or counts for an older audience. Organisation personalisation checks the existing send and recipient-detail permissions; direct, team and event contexts use canonical action scopes. Organisational units, events and sponsors are queried by active tenant before personalisation; recipient selection reuses canonical eligibility. The rendering endpoint no longer accepts client-selected guardian or delivery-user identities. Successful person previews use private, uncached responses.
- Local route tests used fictional tenants and scoped/mocked access outcomes for mismatched tenant, restricted roles, ineligible recipients, team and event access, and absent sponsors. No authentic user entitlement result, provider delivery, consent withdrawal replay or actual sponsor access was tested against STAGE.

### 26 December 2026 · Private roster plan draft access

Application `c5a2e159` uses the existing roster editor's scope and live permission checks for every private draft load and save. The storage key includes tenant, owner and both seasons. Saving resolves the selected people and destination teams through the same seasonal roster source inside a serializable transaction. No route or permission was added. Tests cover another editor, forged tenant or lost access, read-only users, changed destination assignments and duplicate or stale writes. Real-account STAGE access remains unverified.

### 26 December 2026 · Effective team recipient and sender scope

Application `bd322721` checks team ownership and active status before resolving active-season players and coaches. A historic Trainer assignment or a future OrgUnit appointment no longer contributes to limited sender scope. Tenant and person predicates are inside the roster query. The fictional regression exercises restricted sender scope, rejection of unavailable team references, a changed roster and live guardian opt-out. Staff assignment removal is available to existing roster editors for rows without access grants and is audited. No access grant was added or changed. Authenticated STAGE is pending.

### 26 December 2026 · Communication purpose and recipient access

Application `75450829` uses existing author and tenant scope checks. Saving a club draft validates its selected active sender against the authenticated tenant. Campaign recipient preview requires the existing recipient-detail permission and returns private, non-cacheable data. Advertising and sponsor selectors are blocked in the standard preview, readiness, schedule, publication and platform email worker before resolving identities or calling transport. This guard also applies to already queued mixed sponsor messages. Synthetic tests include a mismatched tenant, restricted recipient preview, withdrawn guardian consent and a shared family address. The standalone sponsor workspace, database-backed permissions and signed-in STAGE verification remain open.

### 26 December 2026 · Player primary team access

Application `01d008bb` uses the existing club roster edit gate with revalidation inside the serializable transaction. The scope is one active team season and an eligible person in the same tenant. Read-only entries display the designation without another team's identity. Promotion and transfer compare the reviewed primary state before writing and are audited. Database tests rejected duplicate primaries, a mismatched season and foreign-team updates. Changing the designation leaves roster-based guardian audiences, planning drafts, website fields, club membership and billing sources unchanged. A separate physical transfer uses the existing private roster mutation and refreshes both teams. Existing grants are unchanged. Signed-in scope and downstream hosted checks are pending.

### 26 December 2026 · Existing inbox reply and navigation access

Application `dc3b57d8` keeps the existing view, manage, direct send and inbox reply permissions. A reply rechecks the actor's live permissions. Private HTTP read responses use the active tenant and return the same response for missing and inaccessible conversations. E-mail replies bind to the latest reviewed inbound and exact original mailbox and address. SCE transactions recheck same-tenant participation and active membership. A changed guardian audience, newly eligible account or former participant blocks a reply into the old thread. Recipient snapshots and the reply write can only proceed together. Tests use synthetic scope, late permission withdrawal and a mocked transport. STAGE blocks new direct and reply deliveries for every existing role. The inbox switches in `598167f9` only change selection and keep the bulk operation gates. Signed-in verification and independently reviewed hosted execution remain pending.

### 26 December 2026 · Final integration access review

The reply-lock precedence fix in `46b2eeb6` retains the existing tenant and live reply gates. Locked conversations fail before signature preparation or reply-target processing. The existing inbox, direct replies and limited navigation cases passed with mocked sessions and transport. The navigation mappings in `1ee44c9b` only render icons for destinations already returned by the existing permission-filtered model. No access grants, persistence policy or hosted settings changed. The isolated STAGE candidate did not proceed to deployment. Authenticated access with the synthetic tenant and independent runtime isolation evidence remain pending.

## Three-role access plan

Approved product direction, 26 December 2026. Existing policies remain authoritative during transition.

1. SCE Superadmin manages assignments across tenants after explicit tenant selection. Tenant Admin manages all users in the selected active club only, including club admin assignments, never platform authority. User receives scoped capabilities. Keep confidential content subject to independent record access. Prevent self-escalation and removal of the last active administrator, including concurrent changes.
2. Inventory existing roles, grants, overrides, templates, routes, jobs, exports, feature flags and API checks. Preserve existing effective rights. Resolve old and proposed access at the same instant per active tenant membership, validating every target against that tenant on the server. Expand assignments and inherited sources, honour explicit denials and retain independent grants. Compare using compareMembershipAccess. Review additions and losses, unknown mappings, expiry and revocation separately. No automatic grants or role conversion.
3. Administration → Benutzer & Zugriffsrechte. Search people, open an inline editor, select role and expand module rows to features. Use labelled Lesen and Verwalten switches. Manage includes read. Disabling read previews removal of manage before save. Show mixed states explicitly. Scope choices are own records, current teams, unit, selected targets or whole tenant where supported. Explain inherited access and show effective access without impersonation. Stack controls on phones.
4. Separate explicit capabilities for sensitive exports, advertising, payments, publication, confidential cases, irreversible deletion and admin changes. Validate on every request and background execution. Review a change summary and recheck authority and revision transactionally at save. Audit actor, time, membership and changes without sensitive payloads. Invalidate affected sessions and caches.
5. Offer reusable templates, permission copying, expiry and batch preview. Never copy platform powers, private-case membership or invalid targets. Team departure revokes only assignment-derived rights. Require catalogue entries, default-denied access, role editor visibility and route/API inventory tests for future features.
6. Verify normal, custom and legacy memberships, mixed roles, inactive and foreign users, direct requests, last-admin races, stale edits and permission loss on mobile and desktop. Reconcile reviewed differences separately with owner approval and reversible rollback. Record verified scope and outstanding gaps after each slice.

### 26 December · Benutzer & Zugriffsrechte · individual access review

- Existing destination `/dashboard/admin/people-access` retains the directory, invitations and Club-Event context. The new tab requires a selected active club. Existing navigation and permission keys stay unchanged. No board supplement, migration, template assignment or user conversion.
- The server checks the signed-in actor and active subject in the same tenant. No impersonation. Require the current, unscoped system assignment plus its management authority. A custom role with membership administration does not become Tenant Admin. Existing delegation boundaries still require the actor's own effective tenant permission and a grantable tenant catalogue entry.
- Six ordinary feature pairs use Lesen / Verwalten. Individual exceptions apply to the whole club only. Review before saving, preserve unrelated exceptions and scoped grants, reject stale revisions, re-resolve effective access and record actor and delta in the same serializable transaction. No automatic write on selection. Separate sensitive rights are informational. No record access, private cases, publication, send, bank or delete controls.
- Self, platform and privileged targets stay protected. No role mutation, including last-admin removal. This scope does not replace the legacy editors. Still needed are legacy reconciliation, system role reassignment with last-admin race tests, scoped editing, exception reset, session refresh verification, complete route and job inventory, and owner approval.
- Local synthetic checks passed for permission loss, missing roles, stale revisions, audit rollback, cross-tenant and inactive access, review and discard. No hosted claims. Test both device classes again with authenticated synthetic accounts before sign-off.

### 26 December · Access catalogue, scope and change safety

- The catalogue test partitions the 160 current PERMISSIONS constants exactly once. Six ordinary pairs (12 keys) support individual edits. 140 other capabilities are classified separately for explanation in ten searchable groups. Eight platform powers never enter this tenant editor. A key present in code is not proof it is installed or assigned. The database scope and grantable flag remain authoritative.
- Effective access shows a saved role, explicit exception, lack of a grant or missing catalogue entry. The summary is about tenant grants only. An additional organisation section requires the actor's org.view, checks the active unit and tenant, and distinguishes direct from descendant scope. It never promotes an assignment to club-wide authority. No private case subjects, names or messages are queried.
- The preview revision now binds both active memberships and their update times. Rejoining invalidates an old preview. A serializable save reuses the unchanged actor and catalogue inside that transaction only, reloads the subject's actual effective keys and records the affected membership with the audit delta. Existing self and privileged protections remain. Navigating to the editor retains unfinished directory inputs.
- No new destination, navigation grant, system role conversion or board supplement. Account assignment, template propagation, last-admin transfer, independent scoped grant edits and migration of legacy surfaces remain outside this slice. Live reconciliation requires the reviewed before/after comparison and owner approval.

### 26 December 2026 · 19:00 Zurich · Membership recovery and assignment boundaries

- `b700fae6` aligns directory, account detail, role picker and bulk sync on active, non-template club assignments. Unit-only assignments must never become club-wide preselection. Inconsistent records require review. Pending invitations are shown only in their own club.
- `27e3e80c` added preview and confirmation for Tenant Admin changes. `2dc92924` checks for another active, unscoped system holder with effective users.view and users.manage_memberships across the confirmation, single and bulk role removal, deactivation and membership removal paths. The membership API rejects indirect sessions and the writer requires a current authorised account in the active tenant. A delegated membership manager cannot toggle a Tenant Admin. On conflict, reload before reviewing a new change.
- Membership edits and their audit entry share a serializable transaction. No changes to existing accounts, grants, templates or defaults were run on a hosted environment. The tests use synthetic accounts, including explicit denials, an inactive account and a second tenant. Inspect private cases only through their dedicated gate. No administrative role or template confers case membership.
- Local evidence at `2dc92924` includes 251 targeted tests, 24 offline Prisma access tests, touched-code lint and a strict TypeScript check of the access routes and dependencies. The synthetic fixture uses one session. Test competing last-admin transactions against multiple independent PostgreSQL sessions before claiming race coverage. Verify the admin flow against the actual grantable permission catalogue before release.

### 26 December 2026 · 19:50 Zurich · Assignment checks on draft #1165

- `d8c45359` requires an audit write in the same transaction on five existing role assignment paths. Forced audit failures in the disposable database rolled back the changes. On that revision 269 targeted tests and 47 offline tests passed. The local browser exercised the React workspace and server actions against synthetic data.
- `41010cee` includes the unit assignment from `1b8ebc71`. All 48 offline tests across six files passed. The synthetic administrator needed permission to view profiles. An explicit denial withheld the catalogue. Missing scope authority, stale profiles, duplicate grants, archived units, other tenants, protected roles and non-grantable permissions are negative cases. The positive test compared effective club and separate rights before and after the assignment, then checked the audit record. The browser confirmed the saved scope from a fresh 320 px view.
- Reproduce with the opt-in command in scripts/stage/OFFLINE.md. These are component tests at 320, 390 and 1440 px using synthetic authentication, in-process actions and disposable PostgreSQL. No hosted login, HTTP transport, parallel database sessions, production permission comparison or live grant changes were involved.
- Remaining review includes legacy profile editing and revocation, three-role labels on every entry point, actual catalogue parity, sensitive capabilities and case-specific privacy tests, plus independent concurrent last-admin transactions. No approval to grant any rights automatically.

### 26 December 2026 · 21:58 Zurich · Review before replacing access · draft #1165

- `a06cdb79` and `4aa14d4e` check the editor inside tenant-wide assignment transactions, including removals. Preserve distinct endpoint permission sets. Recheck new roles against the current delegation ceiling. A repeated invitation may add assignments, but must preserve existing roles and overrides and reject conflicting individual rights. Each mutation with its audit record is atomic. The whole onboarding sequence still spans multiple transactions.
- `f2978ba8` and `8f28e2e6` bind individual replacement to a confirmed membership and override snapshot. Both quick views lock during loading, discard prior account state and require explicit review after errors. Only an explicit empty list with the current revision requests a reset. No automatic grants, conversions or external messages.
- `a0c67f35` exercises temporary reads against database time in disposable tests only. Never run the rehearsal SQL on hosted databases. No runtime expiry rollout, production tokens or hosted data backfill.
- Local results in this cycle include 286 passing tests across 36 suites including disposable PostgreSQL 17, 58 offline checks with PGlite and Chromium, and 202 focused checks across 23 suites including the keyboard menu path, account switching, communication dispatch vs reply and record vs unit comparisons. Suites overlap. The design run during this cycle passed 1889 tests with 5 skipped. These are synthetic results, not hosted visual acceptance.
- Next verify equivalent protection for older scoped assignment and template editors, sensitive grants, cache invalidation across devices, re-invitation partial failure, disabled delivery and authenticated two-account desktop/mobile workflows. Review-only comparisons must never confer case access.

### 26 December 2026 · 22:58 Zurich · Sensitive access comparison

- Added synthetic regression cases separating general people management from private document viewing and consent evidence verification, and distinguishing consent template approval from recording decisions and auditing. No grant writes or new permissions. The full local permissions directory passed 337 tests in 40 suites, including 16 comparison tests. Focused TypeScript and ESLint passed. This tests the comparison and existing units, not a live reconciliation or hosted access.
- The late start left the full build, migration gate and multi-session access verification open. Continue deeper sensitive endpoint and legacy grant checks at 23:00. No deployment, database changes or messages.

### 26 December 2026 · 23:59 Zurich · Role visibility and recheck

- Role-key visibility queries in the tenant, strategic and render actor contexts now accept only unscoped, non-template assignments in the correct tenant. Unit memberships and scoped permissions remain independently resolved. This changes no grants, role definitions or private case ACLs.
- The ordinary strategic API context now verifies the actor and tenant after both checks and rejects missing permission after actor hydration. This avoids continuing to organisation-visible data after a failed hydration or revocation. The separate platform-superadmin branch is unchanged apart from role-key query restrictions.
- Local 432/432 tests across 47 permission and visibility suites, including scope queries, mismatched actor, tenant and revoked permission. ESLint passed. Focused compiler check started; hosted verification and application-wide review of other legacy role-key consumers remain open. No hosted deployment, migration, grants or outbound activity.

### 27 December 2026 · 00:24 Zurich · Scoped assignment and role input
- Scoped responsibility mutations now check the actor's current unscoped tenant authority, role eligibility, grant ceiling, unit and active target within the same serializable transaction as the audit. Preserve the organisation, user management and invitation entry-point gates; the source is selected by server code. Removal is bound to the selected person or unit and may not cross tenants. No grants or schema changes were made.
- Role create and permission replace reject malformed lists rather than silently dropping invalid entries. An explicitly empty list remains legitimate. User-level scoped role updates reject invalid scope values instead of silently choosing a default.
- Local: 31 focused scoped/invitation/route tests; 15 permission-input tests; 28 in-process disposable PostgreSQL access tests after correcting the cross-tenant test to reflect the audit boundary. Focused TypeScript passed. ESLint had no errors (unused test import removed). No hosted authentication, concurrency load or grant reconciliation. The older full role matrix still needs stale-editor and transactional audit protection.
- Full clean-equivalent local build of predecessor `35ce48fa`: Prisma generation, deployment preflight and Turbopack compile passed; Next TypeScript worker exhausted its 6 GiB heap. A targeted compiler pass cannot substitute for the complete build. Further measure memory requirements; do not disable check or buy compute. Custom acceptance environment binding confirmed read-only; database identity, pending migration status and cost/outbound gates remain unverified. No deployment or SQL against hosted databases.

### 27 December 2026 · 00:29 Zurich · Reviewed role-matrix replacement
- The legacy role editor now sends the reviewed permission keys with the proposed replacements. A stale review returns 409, locks the controls and requires reload; saving also disables the controls. The server validates both lists, uses current role ownership, active tenant editor rights, delegation ceiling and protected-key checks in a serializable transaction, and commits the updated role capability flags and audit with the permission changes. No migration needed, no live role changes.
- Verified locally: 29 focused API/component/bulk-assignment tests; 29 disposable in-process PostgreSQL checks (including stale review, revoked authority, simulated audit failure and deliberate clear); 40 additional integration tests on a fresh loopback-only PostgreSQL 17 instance (scoped and tenant role mutations). Focused TypeScript passed; ESLint no errors. No hosted tests, delivery, or deployment. The role create/archive/detail paths still need equivalent transactional checks; confirm independent concurrent role-matrix writes and authenticated browser behaviour. Full build remains blocked by memory in the previous attempt, not by a known source diagnostic.

### 27 December 2026 · 00:31 Zurich · Release gate: roster DDL definitions
- Read-only roster migration classifier now compares draft column types/defaults, index/constraint definitions, primary-team composite key and check, and status trigger/function semantics. Same-name but incorrect objects remain REVIEW even with matching ledger checksums. Exact definition matching is intentionally conservative across PostgreSQL versions/search paths. No pending migration was replayed or changed.
- Synthetic PGlite test passed with wrong database/tenant, absent/partial/recorded migrations, wrong index, column default, check, foreign key, trigger function, partial unique index, disabled trigger, checksum and failed history. Separate loopback-only PostgreSQL 17 test confirmed absent/exact/wrong FK outcomes. Neither test contacted hosted databases; actual acceptance database identity, compatibility, migration ledger, spend and outbound safety still require independent proof.

### 27 December 2026 · 00:39 Zurich · Reviewed template lifecycle
- Role creation, metadata changes, archive and restore now use live tenant `roles.manage` authority, scoped ownership, serializable writes and audit in the same transaction. Restore re-validates every stored grant against the editor's current delegation ceiling; existing assignments are preserved, never automatically granted or converted. A stale version or changed permission set rejects the request. The inline confirmation explains the effect of archive/restore on existing assignments and locks on stale review. Protected roles remain protected.
- Local: 88 tests across seven suites, including 43 against disposable loopback PostgreSQL 17, 28 input tests and 2 synthetic UI tests. Seven previously outdated route tests had mocked the superseded guard and returned 401; updated them to exercise the actual tenant permission context with mocked session/permission data. All reran green, including missing and inactive membership tests. Focused TypeScript passed after fixing test assertion typing; ESLint passed. No external data or live grants were changed.
- Full local build of `450c3fbf` with a 7.5 GiB heap passed Prisma, preflight and Turbopack compilation, then exited at the TypeScript worker without a diagnostic. Standalone compiler verification is next; do not disable type checking. Read-only Vercel alias lookup confirmed STAGE READY at `b5b7dd80`, live FC Allschwil READY at `33972264`. No deployment, hosted SQL, or schema replay. Actual acceptance database identity, ledger, outbound flags and cost gate remain outstanding.

### 27 December 2026 · 00:45 Zurich · Legacy role member privacy
- Role-detail API and server-rendered page now return assignment counts, without fetching names or emails, to read-only role viewers. The separate members endpoint requires explicit tenant identity access before lookup; platform-only keys do not confer that tenant permission. The query excludes orphaned assignments without a membership and template roles, still includes legitimate inactive memberships for an authorised editor, and never expands unit-scoped assignments into club-wide members. Member and detail responses are private/no-store. Permission-catalogue reads never fetch identity rows.
- 79 tests across seven suites passed locally (30 on loopback PostgreSQL 17), plus 29 isolated PGlite access tests. The focused compiler identified a Prisma conditional-select inference error; separating the explicitly authorised identity query fixed it and the focused compiler, tests and lint passed again. No hosted authentication or private information was read.
- Full standalone TypeScript for exact `8affbd62` was killed with exit 137 at the local memory limit even with an 8 GiB heap. The repository's build command specifies 12 GiB; this runner has about 9.7 GiB total. Standard full build remains unverified; do not bypass it or purchase capacity. Existing STAGE and live deployments unchanged. Acceptance control-plane metadata confirms the separate `sportclubevo-acceptance` project, `sce_acceptance` DB and matching configured pooled fingerprint, not actual live connection. Compute is idle; we did not wake it, run hosted SQL or change config. Migration ledger, outbound proof and incremental cost remain open.

### 27 December 2026 · 00:48 Zurich · Fresh server-page controls
- Authoritative server-page guards now return a new, request-local session permission snapshot for optional UI controls, instead of returning stale JWT permission keys. An explicit check in another tenant refreshes only the active tenant's snapshot (or platform-only when no active tenant); the original auth session is never mutated and effective viewer identity is preserved. No change to actual grants, JWT issuance, case ACLs or server authorization gates.
- Local: 348 tests passed across the complete permission directory and request-session suite, 42 suites; eight new checks cover refreshed grants/revocations, identity, denied embeds and tenant isolation. Focused TypeScript and ESLint passed. An already-open browser tab or a client-only/raw auth session still requires refresh; cross-device session invalidation and hosted authenticated workflow checks remain open. Full build and migration/release gates remain blocked as above.

### 27 December 2026 · 00:53 Zurich · Event and sporting approval rights
- Training, match, tournament and club-event approval routes now require the real authenticated actor's live tenant-specific approval right, active user/membership, verified current tenant and person link before calling the existing revision/validator policy. Impersonation, cached revoked rights and malformed decisions cannot reach the write service. The club-event composer additionally recomputes live tenant rights for policy evaluation; legacy event creation uses live tenant publication rights to choose review status, retaining scoped creation as DRAFT.
- Local: 157 passing event/activity tests across seven suites (including 36 new approval checks, four composer checks and three review-stage checks); the separate real-actor guard suite also passed three tests. Focused TypeScript and ESLint passed. All writes/services were mocked; no event, approval, publication, message, or grant was made in STAGE/PROD. Remaining: atomic decision/permission race review and authenticated testing; other legacy platform role editors and user assignments require the same stale-review protections. A broader diagnostic compiler slice was interrupted by an executor replacement before producing a result; not a pass.

### 27 December 2026 · 00:56 Zurich · Legacy platform permission matrix
- Platform role permission saves now require the previously reviewed keys, reject malformed/duplicate/unknown keys and mixed scopes, refuse archived/templates, and check role and catalogue inside the existing advisory lock and serializable transaction. Replacing only PLATFORM rows preserves historical non-platform assignments without extending their effective authority; protected super_admin permissions cannot be removed. The GET endpoint exposes only reviewed platform keys, private/no-store. The UI locks switches during saves and after conflicts, offers explicit reload/review, and resets when changing roles. No live grants were converted or edited.
- Local evidence: 16 API/UI tests and nine disposable loopback PostgreSQL 17 tests passed. The first PostgreSQL test invocation failed safely before any mutation because TEST_DATABASE_URL was omitted; after explicit disposable identity verification and setting that test URL, all nine passed. Focused TypeScript and ESLint passed. Platform actor authority is live at the route gate, but a second transaction-bound actor/delegation recheck and stale review of platform user-role assignments remain to be implemented; do not migrate/modify live grants. No hosted database writes, deployment or PROD changes.

### 27 December 2026 · 00:59 Zurich · Platform assignment input guard and handoff
- The legacy platform user-role endpoint no longer interprets missing, malformed or duplicate ID lists as an empty list. Only an explicit valid list can reach existing last-admin and scope controls. Nine synthetic request tests, focused TypeScript and lint pass. Still required: reviewed roleIds, actor/delegation checks within the write transaction, target/scope recheck and UI confirmation. No automatic grants.
- Exact preceding code head b041a8e7: 59 offline app/PGlite checks, 32 disposable fixture/readiness checks and a production-root TSC diagnostic slice (142 roots, 1,441 files incl. imports, 45.52 seconds, ~3.98 GB) all passed. GitHub hosted workflows were still in progress; Vercel aliases remained STAGE b5b7dd80 and live 33972264. No full build confirmation, migration, hosted data or new deployment. At 01:00 resume unresolved rights and release gates, then other roadmap work; report only at 09:00.

### 27 December 2026 · 01:07 Zurich · Reviewed platform assignments and live delegation
- The platform assignment editor now requires the reviewed role IDs, preserves uneditable historical assignments, disables duplicate/in-flight/stale saves, and does not offer new grants for inactive accounts. The detail page and API use canonical no-tenant/no-unit rows; the global detail page requires the real non-impersonating platform actor before reading account data.
- Both platform rights mutations recheck the active actor and users.manage under the shared platform advisory lock, enforce held-permission ceilings (including hidden legacy keys), restrict system roles to canonical SCE Superadmin, and retain last-active-admin protection. The write transaction uses READ COMMITTED so a waiter reads committed changes after the shared lock. No existing data was changed. The canonical last-admin predicate excludes template and malformed scoped assignments. Historical assignments remain stored for reconciliation.
- Local: 37 API/input tests, 22 disposable loopback PostgreSQL tests, 7 UI/actor-gate tests and 63 related account/reset tests passed. The first API run found a missing reviewed ID in an idempotence test; three older account tests mocked the previous advisory-lock method; corrected the fixtures and reran. Focused TypeScript and ESLint passed. These are synthetic checks, not authenticated STAGE or a full build. Next: platform metadata and legacy capability paths, expiry/session refresh and reconciliation. Hosted release remains blocked by the full build memory limit and unproven live DB/outbound/cost gates.

### 27 December 2026 · 01:13 Zurich · Platform role metadata and global read gates
- Legacy platform role creation and metadata writes now validate input types and reviewed revision, use the same advisory lock and live delegating actor, reserve canonical product-role keys, block archived/templates and unauthorized system-role edits, and check the two legacy Vereinsleitung capability flags before grant, editing or assignment. A protected system role cannot lose existing capability flags. Audit is in the write transaction; errors no longer return raw exception messages.
- Global users/new, roles, permissions, logs and runtime pages now use the same non-impersonating live platform gate as their APIs. Platform role reads exclude tenant-owned roles and scoped assignment rows. Legacy metadata editor uses switches, disables writes during save and requires a fresh review on conflict. Existing profiles and grants remain stored; finished three-role product migration is not claimed.
- Local: 58 API/UI/page-gate tests and 24 disposable PostgreSQL checks passed (including two concurrent saves with one rejected stale revision and unheld legacy capability denial). Focused TSC passed; ESLint had only a pre-existing unused import in a touched file, removed. No hosted data or deployment. Remaining: canonical resolver/session parity, scoped workspace gates, temporary-read integration pending migration approval and full release gates.

### 27 December 2026 · 01:19 Zurich · Canonical permission scope
- All effective platform permission reads now require active actors, canonical unscoped assignment rows, and non-template roles. Tenant role reads similarly exclude template roles. Stored historical rows are preserved, not silently converted or newly granted.
- Unit-scoped checks now validate the requested unit and each ancestor against the active tenant, including exact or club-wide grants; missing, archived, cross-tenant or corrupt hierarchy targets fail closed. Tenant-wide individual DENY/ALLOW is evaluated consistently before inherited unit grants. Active membership, active user and tenant remain mandatory; platform roles do not confer unit access. Existing three-level organisation depth remains the supported boundary.
- Impact: permission primitives used by team/training/person workflows and effective-access previews; no schema, UI, notification, publication or data mutation. No new permissions or navigation items. No change to case-level confidentiality or destructive-operation policy. Query cost: fixed-depth eager lookup plus membership, permissions and override reads; measured production latency still unverified.
- Local: 436 checks across 45 permission suites passed; 209 checks in a subsequent scoped resolver/person test sweep (87 overlap with first sweep); 30 loopback disposable PostgreSQL tests passed including actual malformed platform/template rows, inactive user, explicit deny/allow, and corrupt ancestor. Focused TSC passed; lint no errors (existing unused legacy resolver warning). Hosted data and release unchanged. Next: canonical Club Admin and legacy workspace access, session role-key refresh, then unresolved release gates.

### 27 December 2026 · 01:22 Zurich · Club Admin and Vereinsleitung authority
- The materialized Tenant Admin check now shares the canonical last-admin predicate: correct tenant/key, protected active non-template tenant role, no unit scope, active user, membership and tenant. Scoped/historical/template assignments remain stored but cannot grant whole-club authority. The legacy Vereinsleitung workspace gate now accepts only club-wide non-template flags and checks the actual selected tenant for active SCE Superadmin. Inactive platform admin accounts remain protected from edits without granting live authority.
- Impact: shared Club Admin checks for sponsoring, communication, team releases/documents, workspace and Vereinsleitung; no schema, new grants, UI, banking, delivery or publication changes. Existing module-specific and case-level gates remain intact. Fixed-size indexed predicate; no additional query for Club Admin, one tenant lookup for platform workspace entry.
- Local: 381 unit checks across 45 permissions/sponsoring/communications/roster suites and 31 disposable PostgreSQL tests passed, including last-admin removal protection, scoped canonical role, wrong tenant key, inactive/archived/template assignments and protected inactive platform account. Focused TSC and lint passed. No STAGE/PROD data writes. Next: session-role parity and refresh without weakening existing live server auth.

### 27 December 2026 · 01:25 Zurich · Canonical session snapshot and refresh
- Login, tenant-pinned impersonation and session reload use active, non-template, non-archived, club-wide role predicates. Other-tenant role keys and scoped assignments no longer masquerade as tenant-wide session roles. Selected tenant survives refresh only with an active membership; if it disappears, the existing earliest-active-membership fallback applies. Version-1 trusted normal tokens are rebuilt from the canonical actor and checked tenant; older pre-boundary contexts and existing impersonation are rebuilt from the actor alone.
- Normal JWT presentation now has a 60-second bounded refresh age (server timestamp, separate from immutable authentication time). A server-issued update also refreshes, and an unavailable actor/effective user fails closed. Fresh callbacks keep the existing single actor security check without reloading the profile. Live guards remain the authority, not the session snapshot. No automatic roles, memberships, grants or schema changes. Temporary grant storage/read routes remain test-only and require approval before rollout.
- Impact: auth/session, navigation and actor presentation, all tenant modules. No new navigation or catalogue entry, no UI style changes, no banking/outbound activity. The refresh performs a bounded full profile/membership/permission re-read, role/permission queries run in parallel; hosted RSC cookie-refresh behaviour and latency must still be measured before claiming performance target.
- Local: 197 checks across 17 auth/session/permission tests and 3 disposable PostgreSQL query-parity integration tests passed; focused TypeScript passed, lint no errors (existing unused eligibility helper warning). Hosted authentication and rollout unverified. Next: safe test-only temporary read route parity, remaining explicit rights reconciliation/other roadmap work. Full build and isolated release gates remain blocked.

### 27 December 2026 · 01:34 Zurich · Organisation tenant-boundary and read-only reconciliation
- Organisation list/detail/history and membership CRUD require exact owned tenant IDs; null ownership or foreign linked people/units is hidden or rejected, never inferred from the current club. The active scope resolver filters foreign/archived parents, future/expired membership periods, and linked person identity; missing tenant means no unit scope. Existing valid memberships and assignments remain stored, including historical records. Private notes/contact details are only selected for management, and the member-only detail path no longer loads eligible tenant users or renders mutation controls. Existing authorised read-only responsibility visibility remains available. The permanent deletion path refuses unowned rows; no deletion operation was performed on any hosted data.
- Reparenting validates ancestors and subtree ownership/cycles/depth and updates the unit and descendants inside one serializable transaction. Concurrent serialisation conflicts return a reload message. The old role metadata picker is limited to active tenant roles; organisational membership does not grant RPERM capabilities. Legacy inconsistent or null-owned records need a reviewed reconciliation, not automatic repair.
- Local evidence: 115 focused unit/API/organisation tests passed, eight opt-in disposable PostgreSQL tests passed after checking loopback DB identity; explicit tests cover cross-tenant link/count/identity rejection, private projection, history, permitted reparenting, rejected corrupt subtree, permissionless and foreign membership mutation denial, future/expired membership scope. Initial TS error from spreading the broad Prisma filter was resolved using AND; an older toolbar-copy assertion was updated to the currently approved compact label. Focused TypeScript and ESLint (0 errors, four pre-existing unused-symbol warnings) passed. No general deletion/cascade or concurrent-hosted acceptance claim.
- Impact: Organisation, visibility consumers (tasks, meetings, communications), permissions and audit review. No new catalogue grants, nav entries, migrations, real data, external delivery or hosted release. Further work: review all scoped consumers/canonical seasonal team links before enabling editable organisation permissions; explicit sensitive rights, grant reconciliation, hosted auth/UX/performance, pending roster migration and full build remain open.

### 27 December 2026 · 01:39 Zurich · Target-group recipient and restricted visibility boundaries
- Legacy target-group resolution now requires the exact active tenant and active owned group. Explicit users (active tenant membership), persons, org memberships (including ownership, date window and linked identity), canonical tenant-only roles (unscoped, non-template), and active current-season teams all filter the owning tenant before selecting identities or contacts. Inactive/unowned/foreign groups resolve nothing. Restricted visibility requires ALL explicit predicates for an intersection; unknown/dynamic conditions or missing tenant do not grant access. No live grants or stored audience rules changed.
- The v2 compatibility resolver now uses the canonical candidate engine with exclusions rather than its derived include-only clause, returning tenant Person candidates (not external contacts, no delivery). Saved nested v2 target groups also honour structural exclusions. Domain references requiring a sender context fail closed in legacy compatibility reads. The canonical communication pipeline retains the actual guardian/channel/deduplication and sender checks; this change does not activate delivery or claim hosted end-to-end parity. Legacy combined user/person identity attribution is still a separate reviewed improvement.
- Old preview/member endpoints require a live tenant context, apply existing ORG permission gate, and redact email unless explicit PEOPLE_CONTACT_VIEW/MANAGE is held; cache is private/no-store. All target-group CRUD/duplicate routes deny missing tenant context instead of choosing the default tenant. Impact: communication, requirements, visibility consumers and permissions; no migration, publication, outbound messaging, new navigation/rights, or hosted changes.
- Local evidence: 59 audience/recipient/management tests, eight API privacy tests, and 16 requirement composition tests passed; seven disposable PostgreSQL cases passed against verified loopback database (foreign/unowned/inactive group, each identity selector, historical team exclusion, restricted intersection, real v2 exclusion). A stale canonical-team test fixture initially failed because it mocked a retired team-season shape; after correcting fixture to the current nested team read, all tests passed. Focused TypeScript passed and ESLint 0 errors (two existing unused-symbol warnings). Integration and performance on STAGE still unverified; release remains blocked by full-build/migration/DB safety gates.

### 27 December 2026 · 01:45 Zurich · Reusable communication template safety
- Shared team/communication platform-admin helper now uses the same active, canonical unscoped, non-archived/non-template Superadmin predicate. Template access requires live membership in the exact active tenant and active user before evaluating permissions; historical grants preserved. Copying a communication into a tenant-wide template requires both template management and communication management, and a source that is the authenticated author's own organisation-level draft in the same tenant/conversation. Other authors', direct, team, event and sponsor-context records cannot be copied by this API. The source projection copies text only, no recipient selectors, source links, attachments or scheduling metadata.
- Template update/archive writes include the tenant ID. Text-only templates no longer silently substitute the whole club when creating a draft; use the editor to explicitly choose recipients. Applying an audience-free template clears prior selection and review in both message and campaign composers. Existing audience-bearing templates remain stored and usable; their full sensitive-attribute review is outstanding. Copy button/prompt describes tenant-wide text reuse; failed requests display an error. Direct template-to-editor preselection and full role/feature matrix parity remain follow-up work.
- Local: 64 API, scheduling, template and team-document tests passed; two targeted composer/analytics tests passed (16 unrelated tests skipped in that targeted run, React act warning). Two initial stale test failures were corrected: schedule fixture now runs the transaction callback with conditional updateMany results, and responsive UI assertions distinguish list and table. The focused type configuration needed the Vitest DOM matcher augmentations and an older analytics fixture was aligned with the existing evidence schema. Focused TSC and ESLint pass (one pre-existing unused helper warning). No actual delivery, publication, data change, migration or deployment. Full build, actual hosted auth, private-source and performance acceptance remain unverified.
- Local PGlite roster migration-readiness rehearsal (one multi-scenario test) also passed again: wrong database/tenant, absent, partial, failed and recorded DDL are distinguished. No hosted SQL executed. Read-only Vercel metadata at 01:46 reconfirmed READY STAGE b5b7dd80 and unchanged live club 33972264; no deployment was triggered. The older full compile succeeded but Next's complete TypeScript phase remained resource-blocked, so focused checks do not clear the release gate.

### 27 December 2026 · 01:51 Zurich · Ordinary versus sensitive team rights
- The existing team communication contract explicitly treats `teams.manage` as global team-send authority. Do not silently grant or revoke that capability through the ordinary Lesen/Verwalten editor. The new editor keeps the existing effective Teams manage key visible but locks ordinary edits, copying, new profile scope assignment and scope expansion/removal involving that key pending reviewed reconciliation. Paired input cannot bypass the server validation. An existing Teams manage grant survives an unrelated rights change without a new override. Teams read and the remaining ordinary pairs stay available; no stored legacy grant, role, scope or delivery capability was changed.
- The separate review notice is visible in both ordinary and effective-access views. Full resolution requires a reviewed before/after comparison of legacy Teams manage + Zielgruppen manage + trainer-derived send authority, then explicit sensitive communication controls and authenticated tests. Do not lift the lock or migrate live grants merely to achieve a visual score. Legacy editors and routes still need that broader review. No new catalogue permission names, migration, navigation or outbound action.
- Local evidence: 58 matrix/API/keyboard/copy/batch-preview checks and 30 in-memory PostgreSQL checks passed, including a paired forged grant refusal and existing role grant preservation during an unrelated save. Focused TSC and ESLint pass. Browser rehearsal was attempted with network blocked; 30 database tests passed but Chromium could not launch (system wrapper's /usr/lib/chromium/chromium executable missing, exit 127). The browser fixture now exercises safe Training switches and verifies Teams manage disabled at 320/390/1440 widths when a browser is available; no actual visual/mobile browser pass claimed. No hosted changes or deployment.

### 27 December 2026 · 01:56 Zurich · Team private-document and communication allocation boundary
- Private team-document access matches the team, exact active tenant ID/key, and live active user membership before resolving a tenant role, person or roster allocation. A canonical active platform Superadmin retains the documented cross-tenant authority without a local membership, only for a proven active tenant; existing explicit admin historical-team view remains. Roster-derived access is limited to an active Person, active tenant-owned Team, active TeamSeason and canonical current Season. Season itself is a shared model, not tenant-owned. Staff grants still pass their existing independent checks.
- The team communication scope checks active tenant and live membership before enumerating teams or loading permissions/rosters (same canonical platform exception). Trainer allocations are still resolved when a global read-only grant is present: own active team send remains allowed but other teams stay read-only. Legacy global send keys remain unchanged pending explicit sensitive-right reconciliation; no new rights/grants or outbound channels activated.
- Local evidence: wider 153-file sweep produced 1,627 passed, 33 failed and 8 skipped. A separate local checkout of the exact preceding index reproduced 32 failures (older team/season/roster, audience/guardian, communication, sender and mailbox tests). The one additional failure was the new live-membership query missing from the analytics test mock; fixed. All 57 focused document/team-communication/analytics tests then passed. The broad sweep has not been rerun after that fixture correction; its 32 pre-existing failures remain a release blocker, not a claim of green full regression. Targeted lint clean. No hosted writes or deployment; authenticated UI, query/performance measurements and full build are still outstanding.

### 27 December 2026 · 02:10 Zurich · Canonical roster and audience consistency
- Shared requirement/audience resolver selects active, exact tenant teams and active current-season roster persons. Unit selection and memberships reject corrupt/unowned/inactive ancestry, inactive persons and users, invalid membership periods and mismatched person/login identity. Club-wide role audiences only use active tenant-owned, unscoped, non-template roles with active users and permissions; inactive/unowned target groups fail closed. Historical records and valid grants remain stored; this only narrows invalid candidates, with no automatic grant or data migration.
- Local evidence: 219 focused tests passed, 14 skipped (23 test files); nine previously failing roster contracts now assert the canonical nested team-season read. Ten verified disposable loopback PostgreSQL tests passed, including invalid hierarchy, identity, status and role scope cases. First local DB start failed on the sandbox socket; TCP loopback with Unix socket disabled corrected the rehearsal, then the DB stopped. Focused TypeScript and lint passed. Team selector uses one nested query, unit selection two reads plus optional login mapping, role selection three reads; no measured hosted latency. No hosted SQL, deployment, real data, outbound delivery or publication. Full broad sweep and sender-context scope review remain pending.

### 27 December 2026 · 02:14 Zurich · Independent sender authorization
- Canonical recipient resolution now forwards preview/dispatch mode to sender scope. Team and team-event context must pass the existing team authorization service: allocated players/read-only grants may preview, but only explicit legacy send authority/trainer rights may dispatch. Even broad target-group management is not permission to expand a team context beyond its current eligible roster. The established platform team exception is preserved. Non-team fallback requires active user membership of the exact active tenant; missing/foreign events, organisation roots and sponsors no longer fall through to a wider candidate scope. Scoped unit expansion also rejects mismatched person/user attribution and invalid ancestry. Existing stored grants, organisation assignments and delivery disabled state remain unchanged; non-team platform authority and multi-team event/sponsor/operational-vs-commercial rights still require separate reviewed reconciliation.
- Local evidence: 81 focused tests passed (7 files), including current team, domain audience and guardian regressions; 12 separately verified disposable PostgreSQL cases passed (player preview/trainer send, foreign team and revoked membership, corrupt unit identity). Three obsolete club-communication mocks now assert current tenant/status/revision CAS and refusal to create a second snapshot or notify when publication races. Initial stale test-fixture type mismatch corrected with the actual registration input contract; 15 registration tests reran successfully. Focused typecheck and lint subsequently passed. No hosted data, SQL, send, publication, migration or deployment. Additional membership read on non-team paths, canonical team scope memoized per render; no hosted performance rating claimed.

### 27 December 2026 · 02:17 Zurich · Multi-team event origin and duplicate publication protection
- Event context now uses exact active-tenant event ownership; canonical seasonal team owner wins over a legacy compatibility field, while tournament participants and club-event team-only invitations contribute owned, active teams. A foreign/inconsistent team link fails closed; a teamless tournament never implies the entire club. Every originating team must have the existing send authority for dispatch; preview can report an authorised subset but does not permit partial execution. Mixed club events still use the existing club-level path, pending full explicit sensitive-right and multi-team UX acceptance. This corrects potential over/under-selection from the preceding single-team resolver. No existing grant or membership changed.
- Team publication and archive now conditionally update matching tenant, current status/revision and conversation ownership before writing snapshots, notifications or audit. A concurrent revision loss returns reload guidance; no second execution. Tests mock notification production and never deliver messages. Local: 134 focused tests passed (11 files); after adding archive regression, all 13 team-foundation tests passed. Fourteen verified disposable PostgreSQL tests passed, including seasonal owner preference, invalid foreign participant, teamless tournament and team-only invitations. Focused TypeScript and ESLint passed. No hosted migration, data operation, deployment, outbound message or actual publication. Wider regression rerun in progress; full hosted acceptance and performance remain unverified.

### 27 December 2026 · 02:21 Zurich · Seasonal organisation roster parity
- Organisation audience preview now uses the canonical player roster statuses (active, injured, absent; not historical/inactive), active trainers, exact active tenant, selected season and active owned unit ancestry. Secondary placements do not count as primary. All primary links are inspected even if corrupt cross-tenant rows exist; ambiguous/mismatched primary assignments refuse the whole preview instead of silently counting an incomplete roster. Unique person IDs are deterministic, and the previous bound, guardian/preferences resolver, active membership check and live actor recheck are retained. No assignment, grant, or historic membership rewritten.
- Local: 90 focused tests across eight files passed; 15 verified disposable PostgreSQL tests passed, including seasonal primary versus secondary, injury/absence membership, inactive/foreign people, and duplicate primary conflict. Eight previously failing broad-regression contracts corrected (current-season standings lookup exact tenant, public fixture provider navigation without raw provider team fields, stable reminder times with audit mock, campaign draft CAS). Focused TypeScript and ESLint passed. The wider sweep before this batch had 1,641 passed, 20 failed, 8 skipped (153 files), improved from 32 failures; this batch's remaining broad failures not yet rerun. No hosted changes or migration. Full standalone type/build verification still a separate gate.

### 27 December 2026 · 02:27 Zurich · Live delivery eligibility and stale identity protection
- Independently revalidate queued email eligibility at enqueue and processing: active account membership of the exact active tenant rather than legacy home tenant; active linked subject; current age/safeguarding policy; active exact guardian relationship and policy-selected frozen guardian identity; active exact external contact and unchanged frozen email. Guardian checks no longer read the child's email. An unregistered linked person without a canonical channel is withheld, not treated as an external contact; older guardian snapshots missing their guardian ID also fail closed. Sponsor consent remains explicit and active; no new consent, role, membership, or delivery setting was granted. No actual email, provider or notification request; local transport mocks only. This will require user-facing explanation of withheld older/no-channel snapshots and canonical guardian/preference parity for all in-app routes.
- Local: 106 focused email/consent/safeguarding tests passed; 18 verified loopback disposable PostgreSQL tests passed including real revocation with unchanged home tenant, foreign guardian, relationship removal, changed/archived external identity. Updated old mock contracts to assert exact live preference and identity queries; brand assertions now verify trusted inline Sunrise/brand CID assets and correct tenant crest, mailbox read asserts the participant predicate, thread query asserts private PERSON exclusion. Focused TypeScript and ESLint passed. Wider sweep running. Standalone full production TypeScript also exited 137 (resource kill; no compiler diagnostic). Full build remains unverified and release gate closed. No hosted changes.

### 27 December 2026 · 02:30 Zurich · Single canonical preview / dispatch route
- Fixed an independent preference and tenant-isolation defect: the old dispatch wrapper re-expanded *all* guardians of a subject after one eligible route passed. Now preview and dispatch share one active subject/guardian/account graph, one tenant-scoped account batch and one preference batch. Only currently authorised, reachable and preference-eligible routes become snapshots; the preview collector receives eligible routes only and the public result does not expose raw delivery identities. Archived/revoked account routes are excluded before primary guardian selection; a muted primary cannot be replaced by another guardian or the child. Email-only reads request addresses only for the EMAIL channel, with current linked-subject fallback for noncommercial self routes; no bare-person or guardian fallback. Commercial recipient age is checked even when operational safeguarding is disabled. Existing preference policy (explicit commercial email opt-in; in-app preference semantics) remains intact; commercial publication remains blocked. Historical snapshots and stored grants not rewritten.
- Local broad baseline at 958b155f: 1,683 passed, 8 skipped, zero failures (154 files, 73.9s); initial baseline had 32 failures. New batch: 82 focused tests passed after aligning one new commercial test with the existing explicit email consent contract. 19 verified disposable PostgreSQL tests passed, including two siblings/policy unit scenarios and real current guardian preference, revoked membership and matching frozen route. Focused TSC and ESLint passed. Wider current-batch regression running. No hosted SQL, publication, delivery, or deployment. Remaining channel distinction: campaign/club publisher currently resolves IN_APP snapshots as envelope for email; true independent email-only audiences and UI scope review still need a separate reviewed flow; no new channel grant. Actual hosted latency, browser acceptance and full type/build remain open.

**27.12.2026 · 02:34 CET — seasonal organisation consistency (local, not hosted).** Seasonal counts, team placement editor, mutation transaction and private website review now inspect all relation ownership before projecting local links. A cross-tenant or unowned link (primary or secondary) produces a generic blocked conflict without exposing its identity; invalid placements no longer disappear from the primary count or qualify for a fresh website approval. No automatic repair, permission grants, public publication or hosted writes. The existing review permission gate remains unchanged. Focused tests: 33 rerun after nullable legacy unit ownership correction (previous 36); disposable PostgreSQL 19 passed; focused TypeScript rerun green after fixing nullable ownership; targeted ESLint green. Prior delivery-route checkpoint broader sweep: 1,058 passed, 1 skipped. Full production build and authenticated hosted checks remain blocked, not represented as passed.

**27.12.2026 · 02:38 CET — existing public team directory/detail privacy (feature branch only).** The pre-existing website feed now requires both active/visible team and selected seasonal entry, with an active tenant. Resolve all seasonal placement ownership before loading same-tenant active unit labels once; only a unique primary with a rooted eligible ancestry supplies grouping. Corrupt/secondary-only/missing assignments return the existing null/category design fallback. No private review data is consumed, no new website integration or publication activated. Public roster/trainer queries additionally enforce same-tenant active person and recheck team/season visibility in the read, and public errors are generic. 48 focused feed/API tests passed (initial 13 failures, including stale crest-enrichment mocks/canonical name assertion, corrected; explicit season query key corrected); 21 disposable PostgreSQL tests passed including actual public list/detail, wrong-tenant persons, corrupt foreign links, opt-out/archive. Focused TypeScript and ESLint pass. Existing permission mapping remains unchanged. Hosted visual/compatibility/latency checks and consent-policy review remain required before release.

**27.12.2026 · 02:45 CET — canonical rooted organisation hierarchy.** Shared depth-3 rooted hierarchy predicate now underlies seasonal team placement/counts, organisation audience eligibility, existing public team grouping and private website review. Inactive/archived, missing, foreign or cyclic parent paths never become implicit roots; foreign secondary placement also blocks the seasonal audience. Invalid local placements remain visible to authorised managers as a hierarchy warning, with no team shortcut or new-child affordance. Existing role and website gates unchanged, no automatic data repair. Local: 77 focused and 264 wider org/public-feed assertions passed (34 skips); 21 verified disposable PostgreSQL assertions passed; 3 jsdom workspace interaction tests passed including warning and shortcut exclusion; focused TypeScript and ESLint passed. Browser harness bundling corrected, but actual Chromium binary unavailable (exit 127) so mobile/desktop browser QA remains unverified. No hosted change or publication.

**27.12.2026 · 02:49 CET — live identity, hierarchy and scoped access reconciliation.** Actor visibility IDs now use live active account and tenant membership on every membership/person-function query, exact linked identity, and the same rooted active hierarchy. No JWT scope persistence. Staff list/search uses this hierarchy; save/end/restore checks the live grant again inside its serializable write and refuses invalid targets. Both the rights workspace and legacy scoped role assignment entry point now offer only rooted active units. The effective-access view reports a generic count of unavailable unit assignments, with no foreign labels or automatic deletion, promotion, grant, or repair; valid assignments remain stored and recover when the reviewed unit hierarchy is active. Actual scoped resolver behavior and legacy gate semantics retained. Local: 372 wider tests passed (35 skipped), final 80 focused tests passed, including keyboard/DOM interaction; 30 and 34 verified disposable PostgreSQL cases passed (overlapping suites), including live revoked membership, identity mismatch and inactive ancestor with preserved assignment. Narrow TypeScript and targeted ESLint pass. No hosted writes, role changes, migration or deployment. Explicit sensitive-right decisions, legacy grant reconciliation on isolated STAGE, independent browser and full build verification still open.

**27.12.2026 · 02:53 CET — inline organisation mutations and durable history.** Create, reparent and restore use the actual rooted active ancestry, not the denormalised level column. A descendant destination, corrupt/foreign subtree, invalid parent or fourth level is rejected; moved descendant levels are recalculated within the serializable transaction. Restore never implicitly changes child status. Partial updates preserve omitted descriptions, malformed requests return 400, duplicate/concurrent creation returns a conflict. Create, edit/reparent, archive and restore additionally recheck the existing live actor and exact tenant permission inside the transaction, and append minimal actor/time/structural audit metadata atomically (no names/descriptions in audit). Existing permission keys and legitimate impersonation attribution retained. Archive retries do not duplicate audit entries; no deletion workflow invoked. Local: 302 organisation/UI/route/access tests passed (40 skipped); 33 verified disposable PostgreSQL cases passed including actual malformed body, stale levels, invalid ancestry, restore order, revoked actor despite stale route gate, and audit idempotency. Narrow TypeScript and targeted ESLint green. No hosted SQL, data changes, deploy or publication. Dedicated legacy sort/membership routes, full authenticated workflow and rights reconciliation remain separate checks.

**27.12.2026 · 02:57 CET — roster live context and stale confirmation.** Roster reads check active tenant and current team/season again before returning, and no longer return editable staff/destinations following revocation or rollover. Assignment previews validate scope and search, bind the confirmation to the actual team/season/age context, selected identity and birth-date digest plus related teams/revisions; no date of birth or delivery identifiers in the preview. Historical rosters remain read-only. Local: 45 focused tests, 34 disposable PostgreSQL tests, scoped TypeScript and ESLint all passed. First PostgreSQL run had one fixture expectation mismatch (undefined vs null), corrected. No hosted actions. Existing explicit tenant-wide role requirements remain unchanged, including where individual ALLOW alone does not satisfy an additional live gate; reconcile effective-access explanations and test legacy grants before widening any endpoint. STAGE metadata checked read-only: READY b5b7dd80, acceptance custom environment binds only stage.sportclubevo.com; live alias remains READY 33972264. Latest branch is not deployed. Full build/type memory gate, missing local Chromium, hosted database identity/migrations and authenticated acceptance remain open. Next cycle: roster conflict/rehearsal and access parity, then release gates.

**27.12.2026 · 02:58 CET — integrated local regression and next access reconciliation.** On `b368140c`: 305 ordinary tests passed, 41 skipped (51 files passed), one isolated roster rehearsal passed, and all 32 in-memory fixture/readiness checks passed. These checks do not imply hosted migrations or browser acceptance.

The following additional live gates require an unscoped, current tenant role independently of the effective grant summary. Treat a green Lesen/Verwalten toggle as insufficient for these workflows until the explanation is reconciled, not as grounds to widen access.

| Workflow | Additional constraint to make visible/test |
| --- | --- |
| Kaderplanung | Current role grants for organisation/team/person read; team manage for writes. Current season and private draft ownership remain separate. |
| Organisation staff / website review | Current role grants for staff management or website review respectively; explicit approval and publication review remain distinct. |
| Organisation audience preview | Current role grants for structural/communication permissions and send authority even in preview; extra team/person permissions for roster, no delivery. |
| Material / forms | Current membership-administration role gate; person/team directories require their separate role grants. |
| Consent audit / sponsor documents | Current explicit role grants for sensitive rights; sponsor-specific scope and clean scan still required. |
| Discipline | Current membership-administration role gate **and** explicit current case ACL independently checked. No organisation-based case access. |

Next: model these conditions as workflow prerequisites in effective-access explanations, test individual ALLOW/DENY, retired role, scoped role, template, stale-session and active-role combinations against real server gates without changing existing grants. The two roster migrations remain unreplayed; local rehearsal is evidence only.

**27.12.2026 · 03:04 CET — explain additional live role prerequisites, without widening access.** Effective-access tab now provides a collapsed German workflow checklist that distinguishes installed/effective individual rights from current unscoped tenant-role prerequisites (including explicit DENY, inactive/scoped/template roles). The check uses the already authorised review snapshot, no extra database queries. Shared exact keys are consumed by the unchanged server gates for roster read/write, staff, website review, organisation audiences, forms/inventory, consent, sponsoring and discipline. The explanation is intentionally not an authorization decision: case ACL, tenant/season, data ownership, website approval, scan and material workspace prerequisites remain separate. No new permissions, keys, grants, role assignments, nav, migrations, sends or publication. Impact: rights workspace only plus shared constants in existing gates. Before/after synthetic role checks use actual Prisma and live roster server gate, including ALLOW-only, scoped role, archived/template role, explicit DENY, inactive membership and foreign tenant. Local: 369 passed, 50 skipped (54 passing ordinary suites); 51 passed in five disposable in-memory PostgreSQL workflow suites, including private cases, operations, sponsor scan and website review. First ordinary run found a syntax error in a new test; first offline run exposed server-only fixture setup and stale website ownership fixtures, corrected and added foreign-secondary denial. Scoped TSC and ESLint pass. Browser/performance, hosted build/migrations and live access reconciliation remain unverified.

**27.12.2026 · 03:09 CET — Kaderplanung primary/additional reconciliation.** Seasonal comparison now reads local explicit primary markers only when the additive schema is available, correlates marks with visible canonical memberships, and distinguishes valid Hauptteam/Zusatzteam from unresolved multi-team assignments. Unknown legacy markers stay unknown; no inferred assignments. Review filter includes unresolved membership and draft conflicts without blocking an unrelated valid draft. People with no outgoing-season membership cannot become draft targets. The page rechecks the original reader and writer after the private draft read; revoked write access hides draft content and edit affordance, and revoked read access prevents page render. Existing live role gate, private draft ownership and absence of auto-transfer/publication remain unchanged. Local: 49 focused tests and two jsdom interactions passed; scoped TSC/ESLint pass; first UI run missed a nested label, corrected. The standalone full-build TSC retry at 7 GiB heap aborted due to heap exhaustion (exit 134, after 2m50); this is not a successful full build. No hosted writes/release. Hosted acceptance, real browser and migration evidence remain open.

**27.12.2026 · 03:12 CET — roster lifecycle and primary integrity.** Transfer/end/promotion and new assignment confirmations bind the original actor, validated exact scope and relevant team/roster/eligibility context to the reviewed digest. Birth dates remain server-internal; changed date, target season, other membership identity or actor invalidates confirmation without a write. All lifecycle scopes now independently require an active tenant. Actual primary marker queries retain local historical markers but report availability only for an active tenant/team/person/player and current roster status; assignment also checks the active tenant inside the transaction. No assignment or authority expansion. Local: 54 focused tests (including 2 DOM) passed; five synthetic in-memory PostgreSQL tests passed with the actual additive primary DDL and Prisma-bound raw queries, including foreign/corrupt rows, designation rollback, status transitions and inactive tenant/person/team. Focused TypeScript and ESLint passed. In-memory session is not a multi-connection concurrency proof. Full build and hosted checks blocked. No hosted SQL or new migration.

**27.12.2026 · 03:15 CET — correct real CI failures and sponsor fallback.** GitHub design governance on e800b45d reported 8 failures: 7 outdated Material layout fixture expectations and 1 outdated sponsor role-predicate assertion. Corrected those fixtures to assert the active, unscoped, non-template gates (no weakened material authorization). Found and corrected a related sponsor record issue: the existing system-admin fallback must not undo an explicit sponsoring DENY; now uses canonical live administrator predicates in the same transaction, with no extra override read. Direct ordinary role grants and valid legacy admin fallback remain; no automatic stored changes. Local 556 focused tests passed; 33 real-Prisma/PGlite rights/sponsor checks passed, including revoke, inactive membership, template/malformed/archived role and cross-club denial. Focused TSC passes and ESLint 0 errors (one existing unused-function warning). Local npm design script hit tsx IPC EPERM; identical governance script via node --import tsx passes (2,601 files, 12 rules) and matrix generation passed with 233 rows, zero authenticated visual verification. Wider named design suite running separately. No hosted data writes, release, delivery or permissions activation.

**27.12.2026 · 03:17 CET — access/route evidence reconciliation.** The DS2-07G generator now scans actual static permission calls via TypeScript syntax, resolving canonical `PERMISSIONS` constants and the new platform-only page guard rather than misreporting an old generic admin hint. The generated matrix uses synthetic global SCE Superadmin for those routes and synthetic platform billing persona where required; no actual test-account email labels. Ordinary fallback values for unresolved dynamic guards remain provisional evidence hints, not authorization, and the list of extracted keys cannot represent alternative/AND logic or object ACLs. 233 route rows regenerated; no authenticated visual status promoted. Local 35 route/evidence/billing tests passed, lint 0 errors (one existing warning). Full named design suite for 5f2af607: 1,835 passed, 44 skipped, 17 failures—all browser launch or installation errors (local Chromium closed/exit and blocked 403 download). The 8 prior hosted assertion failures do not recur. Do not mark responsive/visual or hosted acceptance complete. No deployment.

**27.12.2026 · 03:24 CET — live sponsoring and communication domain rights.** Existing sponsor/campaign/club authorization now resolves the exact active user, tenant key and membership, with current individual DENY and canonical system-role fallback (no platform-only or inactive/non-member fallback in tenant workflows). Sponsoring manage denial cannot restore admin manage/delete or reference prices. Both Finance permissions and active scoped sponsor still required for reference prices. Club send and draft authority remain separate from read, and an explicit recipient-engagement denial overrides the previous implicit sender/admin and original-author detail fallback in both engagement routes and analytics. Direct legacy manage/send still implies read where explicitly granted; no template, role, live grant, recipient or delivery changes. Local: 330 focused tests passed, 3 skipped; 6 real-Prisma disposable database cases passed including regular, tenant-admin, platform-admin, explicit denial, inactive and foreign scope; targeted TSC and ESLint passed. Wider diagnostic before fixture correction: 2,007 passed, 7 skipped, 16 failed (2 domain mock mismatches corrected; remaining events/collaboration/inbox regressions require separate review). Broader UI diagnostic after correction: 435 passed, 3 skipped, 15 failed in existing communication page/composer/inbox tests; those are not claimed green. Hosted CI for 333abee2: five workflows green, design suite 1,895 passed, 2 skipped, one failure at a native 200% Chromium async visibility assertion. Updated the browser test to wait for visible error text after rejected request rather than checking before React commits; same accessibility and recovery assertions retained, hosted confirmation pending (local browser unavailable). No hosted SQL, release or external delivery.

**27.12.2026 · 03:27 CET — effective domain access explanation.** The actual sponsoring and club-communication authorizers now share one pure policy with the already authorised transactional AccessMatrix projection. The German effective-access tab explains five actual module capabilities, legacy admin fallback and sensitive detail denial separately from stored roles, individual keys and workflow prerequisites. No extra DB reads for the review, no editable sensitive grants, object access, recipient details, publication or delivery. Ordinary saves additionally verify the derived module access remains unchanged. Actual PGlite comparison matches the real two module guards for direct user, Tenant Admin and SCE Superadmin, before/after explicit denial. Local 124 focused tests incl. DOM, 36 disposable PostgreSQL checks, narrowed TypeScript and ESLint all passed. Alias metadata reconfirmed stage READY b5b7dd80 (sole custom acceptance domain), unchanged live READY 33972264; no hosted SQL/migration/deployment or browser acceptance. Continue template and navigation/server permission parity, then the remaining communication regressions; no automatic grants.

**27.12.2026 · 03:33 CET — one active-membership domain snapshot.** The exact membership/role/override read now includes canonical, live, unscoped administrator eligibility from the same role rows. Sponsor, club communication, template and price guards reuse it instead of independently counting admin roles; this removes redundant queries and aligns effective-access explanations. The template read and manage capabilities distinguish an explicit denial from legacy admin fallback (manage still implies read where permitted). No stored grant or role change, no new route/service authority, no delivery. Local: 714 ordinary tests passed, 127 skipped; 11 local-PostgreSQL suites refused setup because no explicit test connection was provided (one also failed its teardown after denied setup). 39 real-Prisma/PGlite checks passed, including sponsor, club and template parity and denial. Narrow TypeScript and ESLint passed. A disposable local loopback cluster restart did not establish its authenticated identity; stopped without any data mutation, and did not bypass authentication. Separate multi-session regression therefore remains unverified in this batch. No hosted data writes/release.

**27.12.2026 · 03:37 CET — communication workspace entry and actual read gates.** The shared workspace is reachable for independently permitted club-communication, audience and template users. Request-local navigation intersects the existing destination route gates with the exact active membership and real club/template domain capabilities. More tools remain reachable for template-only users; personal-signature permissions deliberately remain unchanged. Message/campaign list and detail pages, plus template list/detail, now stop before record, counts and usage reads when the live domain denies access, instead of only hiding the compose button or trusting a generic route key. Template use controls follow the live club gate. Existing API authority, sender safeguards, sponsor advertising draft-only policy and delivery controls are unchanged. Local final focused suite 121 passed, seven real-Prisma/PGlite tests passed, including domain parity, revoke, missing and wrong tenant, platform-only exclusion. Narrow TSC (including test matchers and updated analytics fixture) and ESLint passed. Wider earlier nav/API run 492 passed, 14 failed; seven unrelated older Vereinsentwicklung/mega-nav expectations not resolved in this batch, seven communication-specific failures subsequently corrected in the focused run. Design governance 2,601 files/12 rules passes; both nav and 233-row verification matrices regenerated, no new visual acceptance claimed. Hosted metadata: all six CI workflows at b5188932 passed, including previously failed design governance; later head results pending. No deployment, migration, external publication or stored access change.

**27.12.2026 · 03:43 CET — consolidated Vereinsentwicklung navigation.** Fixed explicit overview requests being intercepted by the default strategy/goal tree. The compact, responsive local navigation exposes only already-authorised areas, retaining the validated organisation filter; the meeting link is shown only for actual meeting permissions. Existing deep links and role grants remain unchanged. Updated older mega-menu assertions for the consolidated destinations and refreshed the generated IA matrix. 462 focused nav, communication and development tests passed across 61 files; narrowed TypeScript and lint passed after correcting the link implementation and fixture typing. No hosted visual or performance acceptance, no database or release changes.

**27.12.2026 · 03:46 CET — private mailbox settings and legacy entry points.** The inbox page and settings controls use the same exact active membership/domain snapshot as the communication workspace. The settings page and API require the separate tenant settings right (or existing eligible club administration right); an explicit settings denial defeats the fallback, even for a club administrator. The authorized access review explains this separately. Stale mailbox-linking requests remain refused; the legacy connection-test API is additionally blocked on isolated acceptance before invoking its connector. Only a minimal, non-cacheable connection overview is returned, excluding provider configuration and credentials. Provider errors are generalized in public DTOs and future stored sync errors, and detail route logs do not contain the exception payload. Existing connections, history and grants were not changed. Local 217 tests across 21 files, eight real-Prisma/PGlite cases, and an additional 34 focused inbox/fixture tests passed. The scoped TypeScript diagnostic first hit Node’s default heap and then revealed stale synthetic IMAP fixture fields. Corrected the fixture to match current Prisma types and the existing target; the scoped retry passed without changing compiler settings. Changed-file ESLint passed. Inbox list/detail and other API permission parity is the next focused batch; no hosted acceptance, external connection or deployment.

**27.12.2026 · 03:51 CET — private inbox API parity.** List/search/counts/detail, reply status, assign, resolve/reopen, archive/trash, personal read/star, bulk and workspace preferences now all require the same live exact-tenant workspace snapshot and the operation's pre-existing tenant permission. The generic route gate is retained; a platform role, inactive membership or wrong tenant cannot independently authorize record access. Existing SCE participant and shared EMAIL mailbox record rules remain unchanged. All newly scoped responses are private/no-store; malformed assignment, status, bulk and preference requests reject before writes. Local 158 tests across 18 files plus nine real-Prisma/PGlite checks passed, including role/membership revocation and foreign scope; scoped TSC and lint passed after adding the explicit test matcher import. Do not infer hosted acceptance from these synthetic fixtures. Native local PostgreSQL could not create its Unix socket (operation not permitted); the new isolated server shut down before authenticated DB creation. No hosted data, delivery or deployment.

**27.12.2026 · 03:56 CET — direct communication audience and scope parity.** Direct composer, audience discovery, server recipient resolution, legacy recipient search and direct message API now use the exact active membership and effective direct scope (club, restricted or none). Explicit club-send denial defeats the legacy tenant-administration fallback; a separately granted team-send remains restricted, and a team-send denial is not bypassed by that fallback. Review shows direct scope independently of club announcement and campaign rights. Both direct APIs fail closed and return private/non-cacheable responses; acceptance send remains blocked before delivery. Recipient labels are restricted to current active teams and dated, rooted same-tenant organisational units, with stable pagination. No grants, recipients, delivery, publication or production data changed. Local final broad communication/rights/roster selection: 1,006 tests across 124 files passed; ten actual Prisma/PGlite domain policy checks passed; after the final fail-closed condition, 32 focused route/search/scope checks, narrowed TypeScript and ESLint passed. These counts overlap earlier batches. Full build, hosted migration and browser acceptance remain gated. Next: check private reply-specific DENY and active assignment eligibility separately from inbox read; continue unified communication workflow and regressions. The 03 cycle had no hosted writes, release or native multi-session proof. The earlier hosted CI green checkpoint does not prove this exact head.

**27.12.2026 · 03:58 CET — inbox assignment boundary.** Assignment now requires the target's active membership, active user and active tenant, and verifies that the assignee can already see the specific record under the existing participant rule (shared EMAIL remains shared; private SCE assignment cannot add a participant). No grants or history changed. Local 75 tests across four inbox suites passed, including inactive/wrong tenant, unreachable private record and successful assignment; scoped TSC and ESLint passed. This is a record-level precheck, not yet proof of target effective inbox permission or atomic revocation during assignment; finish that and reply-specific DENY (including sponsor record delivery and attachments) in the 04 cycle. No hosted acceptance or deployment.

**27.12.2026 · 04:06 CET — explicit inbox operation controls.** The consolidated inbox page, operation APIs and effective-access review now agree on separate read, manage and reply capability. Explicit individual manage/reply denial defeats the legacy tenant administration fallback; independent other rights and personal read/star remain. Reply status checks re-evaluate exact live actor/tenant membership before record reads, email replies again before reservation and final transport, and direct SCE replies inside the existing serializable transaction. An explicit denial prevents record reads or delivery preparation; a subsequent denial prevents real transport. STAGE remains transport-disabled. No stored grants, delivery, publication or hosted data change. Local: 122 focused tests/8 files (first run 121 pass, 1 expected UI count outdated, corrected); 11 real-Prisma/PGlite cases with actual role/override policy and review parity; narrowed TSC and ESLint pass. Hosted all six workflows green for previous checkpoint cdc7d678; current CI pending. Same record ACLs and reply idempotency preserved. Sponsor context reply and attachment parity, destination effective assignment rights and broader regression still open; full build and authenticated acceptance remain mandatory.

**27.12.2026 · 04:11 CET — sponsor conversation authority parity.** Sponsor profile draft review, recipient selection, shared/native timeline, transactional reservation and effective-access review now use one exact-tenant active-member snapshot plus the common separate inbox read/reply and sponsor read/manage policy. Explicit inbox reply denial blocks a sponsor draft even with a legacy admin grant, without blocking independent authorized read or adding access to other records. The reservation regression models both early denial and a separate fresh transactional denial; existing immutable recipient evidence, clean-scan and disabled delivery controls are preserved. Local final 216 focused tests across 14 suites passed (initial 240 passed, 2 fixture inconsistencies corrected, 1 skipped); 12 real-Prisma/PGlite synthetic tests passed, narrowed TypeScript and lint passed before the test-only fixture correction. No hosted grants, sends, release or data changes. Remaining: shared attachment authorization parity and serializable inbox assignment.

**27.12.2026 · 04:14 CET — shared communication attachment access.** Four existing composers now send the intended operation (inbox reply, club message, campaign, direct message). The private upload handler validates current exact-member/tenant rights before parsing and again before storage, denies the selected purpose independently of other granted operations, and returns private no-store responses without provider diagnostics. Compatibility for older purpose-less clients requires an independent existing staging permission; staging alone does not authorize record access or send. Sponsor and inbox attachment reads use their actual live domain policies; the immutable-record, same-tenant parent, private-draft and positive clean scan gates for sponsor files are retained. No real uploads or delivery; general legacy operational READY/PENDING behavior remains explicitly transitional and is not evidence of malware safety. Local: 65 focused synthetic route/attachment checks passed (one outdated mock corrected), 13 actual Prisma/PGlite domain-policy tests passed. Scoped TSC passed; ESLint zero errors, seven existing unused-binding warnings. No hosted change or deployment. Next: atomic shared conversation assignment/status and regressions.

**27.12.2026 · 04:17 CET — transactional inbox assignment and workflow status.** Assignment and resolve/reopen now independently recheck the active actor's effective manage right in the same serializable transaction as the record mutation and minimal before/after audit. A destination must have effective inbox read and existing conversation visibility, not just tenant membership; no participant grant is created. Repeating the same state is a no-op; missing assignment value is invalid, explicit null unassigns. Revoked actor/recipient, foreign records, trash, audit failure and conflict fail closed; 409 advises rereview rather than retrying blindly. Local final 80 focused tests/4 files, 15 actual Prisma/PGlite domain checks including actual assignment/status persistence, nonparticipant, recipient-right withdrawal and audit rollback passed. Initial in-memory fixture violated the real unique override constraint; corrected to change the existing override. Scoped TSC/ESLint passed. Multi-session concurrency and authenticated hosted checks are not proven by the single-connection disposable fixture. No grants, messages, hosted data or deployment. Reproduced remaining broader regression: 112 passed, 13 failed across nine previously failing suites; triage next.

**27.12.2026 · 04:22 CET — broader event/collaboration regression and legacy publication policy.** Fixed the actual legacy InfoBoard reader to use the same explicit visible/supported-type/home-match policy as both canonical screens; requester filters can only narrow it, private or unsupported OTHER is excluded even with an explicit request, and approved website club events remain independent. Retained tenant and approval predicates. No public route was invoked and nothing published. The other reproduced failures were outdated roster mocks, required organisational-audience props, a time-sensitive fixture and a batched RSVP mock; refreshed them without relaxing product assertions. Local final 120 tests/11 suites passed (the previously failing checks now pass); two real Prisma/PGlite public-feed tests including foreign, hidden, away, draft and legacy padded home records passed. Scoped TypeScript passed after adding the existing Vitest matcher declarations to the temporary checker and correcting two pre-existing test types; lint zero errors, one existing warning. Build config has 7,101 roots including 51 .test.mts fixtures; no weakening of the full build gate. Five of six exact prior-head hosted checks green, governance still running at 04:22; no new hosted data or deployment. Next: bind explicit event audience entries and counts to active tenant/record/target, address write validation and verify without send.

**27.12.2026 · 04:29 CET — private event participation audience authority and count parity.** The existing Veranstaltung audience GET/POST/DELETE now require exact live active tenant membership and effective existing events read/manage rights; explicit denial beats a platform/role key. Mutation rechecks rights, writable event and valid target in one serializable transaction, duplicate addition is a no-op at the entry level, and removal binds the URL's event and tenant (a guessed entry in another event cannot be removed). Valid person/team/rooted organisational unit/tenant role labels and recipient IDs are selected only through scoped predicates; malformed historical entries show a masked removable placeholder, not their foreign/inactive target. Details, batched pending counts and personal-dashboard invalidation share active target rules; team RSVP detail/count now use the same roster status and tenant/person criteria, mixed tenant batches fail closed. Removed valid targets are handed to the existing background refresh seam; no messages or jobs executed against hosted services. Rights review includes the same events capabilities without new grants or roles. Local final 114 checks across 18 suites, three actual synthetic Prisma/PGlite checks (service persistence, route create/read/delete, effective review, negative/mixed/foreign/inactive/archived/duplicate/denial cases), and scoped TSC/lint passed. Cache tests verify the invalidation handoff, not hosted queue execution. Next: align the communication domain discovery/materialization/reminder-specific guards with this exact live policy; durable minimal audience audit and cross-surface regressions remain. No deployment or migration.

**27.12.2026 · 04:33 CET — event-derived communication and durable audience audit.** Direct candidate search, registry discovery, live materialization, outstanding-count attention and manual reminder operations now share the existing exact-member event audience authority. A cached/caller key may restrict access, never grant it; permission is checked again after private resolution and before a reminder draft/publish or team route. A view-only person sees the count but not the send action. Invalid cross-tenant or mismatched team/season anchors fail closed. Event audience add/replace/remove now write minimal actor/effective actor/time/entry metadata in the same serializable transaction; duplicate add does not repeat the audit, invalid targets never persist, and audit failure rolls back the mutation. Local 308 focused/regression checks across 43 suites and five actual synthetic Prisma/PGlite checks including real revocation, private candidate/recipient/count denial and deliberate audit failure rollback passed; scoped TSC and ESLint passed. Reminder transport/draft paths tested with mocks only; nothing sent. No hosted DB or release. Next: improve read-only client state/revocation/empty and retry behaviour, check hosted CI and broader readiness.

**27.12.2026 · 04:38 CET — event audience client/server capability contract.** The private event audience response reports live management capability only after a final exact-member view check; read-only clients no longer request team options or expose editing actions. The editor aborts old reads and remounts private state per event, clears labels and selected team on deny/failure/conflict, and offers an explicit retry, masked unavailable records and clear empty/read-only feedback. A committed mutation may return 403 if access is revoked before response projection; no labels/collaboration payload are returned, and repeat addition stays idempotent. Current manage-implies-read semantics are preserved (the first synthetic revocation fixture denied VIEW while MANAGE remained; corrected to revoke active membership). Scoped typecheck initially found a pre-existing nullable test assertion; corrected it without weakening the test. Final 40 UI/collaboration tests, six real-Prisma/PGlite tests (including revoke after commit before response), scoped TSC and lint passed. Browser/device and hosted workflows remain unverified. Read-only Vercel inspection at 04:38 confirms STAGE READY b5b7dd80 and live READY 33972264 unchanged. No release or hosted writes.

**27.12.2026 · 04:42 CET — shared audience preview privacy.** Direct preview now checks the effective actor's current exact-member send scope (not only session keys), rechecks after resolution and denies a club-to-scoped downgrade before returning data. Club/campaign preview rechecks its send and requested identity-detail rights before response. Every result is private/no-store. Shared projection intersects candidates with a fresh sender scope, excludes prior outside-scope candidates from counts, and filters guardian counts and names to permitted effective subjects; scoped previews never hydrate guessed organisational/person/role/group labels. Unavailable IDs are masked in full-scope display, missing active people are omitted, and the projection counts candidates and exclusions within the current authorized scope rather than leaking the size/existence of other groups. Existing advertising/sponsor restrictions and disabled delivery retained. Final 97 focused/adjacent preview, selector, resolver and composer tests, 16 real-Prisma/PGlite domain checks including an effective scoped actor, same-tenant outside-scope, foreign and nonexistent candidates, scoped TSC and lint passed. No hosted mutation, send, or deployment. Next: align legacy search, capabilities and discovery with the same live authority and audit target-group rights.

**27.12.2026 · 04:46 CET — unified audience discovery/capability gate.** The legacy search and current discovery use the same exact ACTIVE membership and effective actor as capabilities; organisation/campaign sources use the canonical club-send policy, direct sources retain scoped versus full-club operations, and target-group editing retains its separate existing manager/administration rule subject to explicit group-manage DENY. A caller cannot search a source unavailable in its capability contract, forge a context, select recursive target groups in the group editor, or broaden sources with invalid/USER tokens. The final read rechecks for narrowed capabilities before returning private data; responses are no-store and client-controlled correlation/source text is no longer logged. Local final 43 targeted tests, 17 real-Prisma/PGlite domain checks, scoped TSC/lint passed. A broader selector regression run found 109 passed, 2 skipped, one existing guard failure: PeoplePicker currently delegates only to its legacy search (not SceInlineSinglePersonPicker). Do not just weaken that guard or switch without reconciling roster age/contact fields and Teams manage vs People view rights. Preserve that as a separate compatibility task. Scoped direct structural team/unit/role option labels still need per-assignment filtering; actual preview counts and recipients are already scope-limited. No hosted change or release.

### 27.12.2026 04:50 CET — stored target-group preview privacy
- Stored Zielgruppen preview now binds the current effective actor to fresh, exact tenant group-view/manage grants (explicit denials respected), refuses invalid/archived/template role selectors rather than silently broadening intersections/exclusions, and projects only current sender-scope person counts/rows. Scoped preview uses generic authorised provenance; external contacts and email fields require separate contact authority and full sender scope. Recheck group/contact/sender scope before returning; late narrowing fails closed.
- Local 59 focused tests across 10 suites, 18 real Prisma + disposable PGlite tests (including synthetic same/foreign tenant contacts and live denial), scoped TypeScript and ESLint passed. No hosted data or transport used. Still open: older target-group search/bulk actions, canonical picker duplication guard, full production build, authenticated STAGE and clean attachment scanning.

### 27.12.2026 04:54 CET — legacy Zielgruppen import and contact rights
- Older group search actions recheck exact tenant/effective actor before and after query. Contact read/manage explicitly separate; without contact right, person search matches names only and returns no email. Bulk classification requires contact read; import requires group manage plus contact manage, limits batch size, reclassifies in serializable transaction, deduplicates, refuses archived reactivation/invalid addresses, and writes minimal actor/effective-actor audit atomically (no email in audit). Existing rows/rights remain unchanged.
- 276 ordinary tests passed, 12 skipped in broad run; one DB-mutating legacy suite intentionally refused setup (no explicit local TEST_DATABASE_URL). Final 66 focused / 14 suites, 19 real-Prisma/disposable PGlite cases including repeat import, denied read/write, archive + rollback, invalid input; scoped TSC and ESLint pass. No real imports, hosted data, emails or deploy. Canonical selector contact parity and UI access feedback still open.

### 27.12.2026 04:56 CET — canonical selector contact privacy
- Direct/organisation person browse and search share the actual sender scope and require independent current contact read/manage before searching by email or returning email. Group-management person selection remains independent of send rights, but no contact search/details unless authorised. Canonical external-contact discovery requires contact authority; current effective actor is used on older direct recipient endpoint and scope is checked again after lookup. No new grants.
- Local final 79 focused / 11 suites and 19 actual Prisma + disposable PGlite policy/workflow tests verified contact discovery, masked name-only search, foreign contact denial, and revocation. Scoped TSC/ESLint pass. Wider 125 passed / one pre-existing generic PeoplePicker canonical delegation guard fails (do not suppress; compatibility work required). Hosted workflows at e7a1fe88 all six green; latest head pending; no full production build, DB migrations or STAGE deployment/authenticated acceptance. Group editor visual control parity and organisation fallback scope explanation still open.

### 27.12.2026 04:58 CET — target-group preview UX and 04:00-cycle handoff
- On audience edits, old recipient identities/statistics are discarded immediately; late responses or unmounted requests cannot overwrite the current definition. Invalid counts and failed reloads fail closed, with explicit retry. 24 local component tests / 7 suites passed, including two new asynchronous race/error scenarios; source-focused TypeScript and final lint pass. No browser/hosted evidence from these DOM tests.
- Remaining: full production typecheck/build (resource aborts), native isolated PostgreSQL and authenticated STAGE verification unavailable in this cycle; no pending migration replay, no deployment. Previous ready STAGE b5b7dd80 / live 33972264 unchanged (read-only metadata). Role expiry activation, existing rights reconciliation, scoped structural labels, canonical PeoplePicker delegation, group editor permission controls and clean private document scanning continue. Next 05:00 Zurich: sponsor campaigns and scan enforcement after rights regressions; keep delivery/publication disabled, no paid service.

### 27.12.2026 05:05 CET — sponsor private document transactions
- Upload, archive, restore and digest-bound scan verdict now revalidate direct active tenant role, explicit DENY and actor within a serializable transaction. Each successful state transition writes minimal actor/entity/action audit atomically; a conflict or failed audit cannot release or mutate a document. Index even rechecks empty/absent storage; download rechecks after final clearance query; scanner rechecks before and after inspection. Existing grants, table and scan quarantine remain unchanged.
- 21 focused unit/route tests and seven disposable PostgreSQL cases pass, including actual Prisma permission relations, cross-tenant/sponsor, read-only, deny, impersonation, exact PDF release, archive/restore/retry and rollback on audit failure. Scoped TypeScript and ESLint pass. Scanner results synthetic only; no actual scan, provider enablement, external transfer, migration or release. Dedicated document-only sensitive right remains a separate reviewed catalogue/schema decision.

### 27.12.2026 05:11 CET — sponsor campaign planning authority
- Commercial/sponsor campaigns are a separate existing sponsor-read/select scope in addition to campaign send/view. Draft create/edit, list/search, content/detail and historical engagement/archival refuse unrelated or withdrawn sponsorship authority, including original authors. Exact active sponsor/contact ownership, late permission rechecks, draft-only classification, archive CAS and private response headers added. A commercial draft cannot be converted into an ordinary publishable notice; users create a separate non-commercial draft. Template instantiation carries the purpose in the initial draft, not a second unprotected update. Campaign writes reject impersonation. Sponsor/partner publication and recipient preview remain blocked; no delivery or automatic permission change.
- 91 focused route, service and component checks pass; two real-Prisma disposable cases verify sponsor scope, explicit DENY, private list/detail/preview, archive, exact active/foreign sponsor selectors and blocked publication. Scoped TSC and ESLint pass. Remaining: filter restricted campaign rows before pagination, tighten shared composer option and template read authority, verify stage/server outbound safeguards, authentic browser acceptance and complete build.

### 27.12.2026 05:14 CET — independent acceptance publication barrier
- Discovered campaign/club/team server publication and scheduled workers did not all enforce the draft-only UI state. Canonical acceptance runtime (or misconfigured APP_ENV=acceptance) now blocks publish/ready, formal/team/chat/event sends, active schedules and reminders before storage. Due workers, email queue and recovery no-op before claiming; test-email and unwired sponsor record delivery/reservation/dispatch/provider recovery are blocked even if an external-provider allowlist is accidentally populated. Ordinary send/preview routes and draft storage remain unchanged outside acceptance; no live grants or provider config changed. Aligned club/campaign editor draft-only signal with the server.
- Local 287 service/route/component tests passed, one skipped; four explicit isolated-runtime scenarios exercise 20+ guarded entry points with traps that fail on any DB or transport access. Scoped TypeScript and ESLint pass. This is local code evidence only, not proof of actual hosted environment/database/outbound configuration. No real deliveries, data changes or release.

### 27 Dec 05:20 CET — private sponsor audience choice and composer UX

- Unified the list/new/detail campaign sponsor option loader. Exact supplied tenant + current sponsor selection authority, active parent and nested active same-tenant contacts; repeat the permission check before returning. Restricted JSON endpoint also checks campaign send before and after and returns private/no-store; no email or linked-person IDs in options.
- A sponsor launch now rejects malformed, foreign, inactive or unmatched contacts/organisations. Specific contact launch selects that contact only, not the whole sponsor. Sponsor controls and advertising purpose require explicit current sponsor scope (default denied even if a stale option list is passed). Existing sponsor/partner drafts cannot be repurposed into publishable club communication; compound/unsupported legacy sponsor rules are not overwritten by a simpler editor. No delivery or hosted writes.
- Local: 40 focused UI/service/API regression tests passed; three real Prisma disposable tests passed (including a deliberately mismatched contact tenant and inactive contact). Scoped TypeScript succeeded; lint limited to changed files (existing unused helper warning only). Exact previous head route type generation passed; full repository TypeScript retrial with 8,150 MiB heap was killed with exit 137, so full build is still **not cleared**. Existing STAGE remains unchanged.
- Open: template sharing must enforce the same sponsor-domain boundary, authenticated mobile/desktop, full build, actual isolated database identity and release gates.

### 27 Dec 05:27 CET — sponsor template and visible provenance boundary

- Template list, management preview, detail, create, update, duplicate, archive and instantiation now independently enforce sponsor scope when an advertising purpose or sponsor audience is present. Existing restricted templates cannot be converted into a generic template; draft-to-generic-template copying refuses sponsor content; malformed legacy orchestration preserves the partner purpose. Non-campaign sponsor templates cannot be instantiated or applied to an ordinary notice. Updates/archives compare the previously read tenant/status/version timestamp; route PATCH whitelists fields instead of accepting body-overridden actor/tenant/template identifiers; impersonated mutations denied.
- Template usage counts/details no longer report all tenant-wide provenance: current club read/send + exact organisation conversation + independent sponsor read scope, including a fresh check before disclosure. Counts are bounded to 2,000 scanned rows and are explicitly labelled visible, not tenant totals. Ordinary template owners cannot discover a partner campaign via provenance.
- Template editor defaults to no standard audience, preserves purpose, uses channel switches, supports direct sponsor contacts, and refuses unsupported sponsor rules instead of broadening them. New/list/detail editor option loads share the exact-tenant active-contact guard.
- Local: 96 focused API/service/UI/scheduling regressions passed, four real-Prisma disposable tests passed (including template scope, purpose, archive, actual usage references and malformed legacy metadata), scoped TS and lint clean apart from existing unused test import warning. Hosted STAGE untouched. Next: transitive saved target group sponsor rules and cross-module usage counts, then bounded private-document input handling. Full build still blocked by host memory.

### 27 Dec 05:31 CET — bound sponsor document requests and scanner inputs

- Multipart requests are bounded by the actual streamed bytes, not only a supplied Content-Length. Oversize, truncated, malformed and ambiguous fields fail before mutations. Download and scanner queries and in-memory input checks respect the existing 8-byte to 3-MiB database limit; inconsistent metadata must not enable download. Storage exceptions in the download route return a generic private response.
- Local: 26 focused document tests, one real Prisma/PGlite document-authority rehearsal, scoped TypeScript and ESLint passed. No scanner provider, credentials, hosted data, or migrations used. A deployed browser upload (including header behavior), configured clean scanner and separate explicit document-only permission remain acceptance gates.

### 27 Dec 05:36 CET — transitive saved-audience boundary

- Saved Zielgruppen may reference other saved groups. A bounded tenant-only graph now detects restricted sponsor/domain rules, unknown/archived references, malformed rules, cycles and excess depth/budget without reading recipients. Generic group selection validates the graph; the recursive recipient resolver independently rejects restricted persisted rules. New generic communication, scheduling and already-queued email paths recheck at the server publication boundary. Existing embedded sponsor rules are not erased or reclassified.
- Campaign, club notice and template list/detail/provenance and mutation checks now include transitive audience scope. Existing unsupported grouped content cannot be edited into ordinary communication; an authorised owner may archive it. Template apply controls reject unsupported sponsor references. Scope remains stricter for legacy uncertain groups until a supported migration/editor exists.
- Local: 83 focused tests in six suites, 191 additional related unit/UI/API tests, five real Prisma/PGlite campaign/sponsor scenarios (including group mutation after draft save, metadata denial, blocked declassification and no recipient resolution), scoped TypeScript and ESLint pass. Initial test failures were corrected (cross-tenant denial now explicitly expected; real fixture owner corrected). Hosted unchanged. Open: protect generic Zielgruppen list/detail/usage references themselves, improve unsupported-group UI and authenticated verification.

### 27 Dec 05:42 CET — Zielgruppen privacy, safe editor and bounded visible usage

- Removed four per-group usage queries from each composer/list. Only the management page requests viewer-scoped usage, with at most one bounded communication and template scan (500 each); exact organisation conversation, current domain read/send scope and separate sponsor scope, no hidden usage totals or unrelated task/registration metadata. The UI explicitly labels visible references. Normal archived groups retain historic metadata visibility while remaining blocked for new dispatch.
- Generic group selection/detail now omits unsupported sponsor/domain graphs; safe legacy/advanced groups remain selectable but their lossy editor is read-only. Direct organisation member/resolve endpoints and canonical generic resolver reject persisted sponsor rules, recheck actor access before disclosure and retain private/no-store. Legacy mapper no longer shares mutable ID arrays across group/tenant requests. Selector validation precedes queries; group updates use exact tenant/version and active non-template roles.
- Local: 139 focused tests across 16 suites, 20 final subset passes (overlap, including new malformed input test), six real Prisma/PGlite scenarios including unrelated private conversation, ordinary versus sponsor usage, generic group denial, exact-tenant visibility, no per-group usage on picker. Scoped TS passed twice; lint passed with pre-existing unused ignored destructure warning. No real data copied or hosted changes. Remaining: atomic group-change audit and write permission freshness; explicit documentation and UI for legacy restricted groups and broader domain usage.

### 27 Dec 05:48 CET — transactional Zielgruppen write authority and versioned edits

- Create, edit, archive, restore and duplicate require a fresh exact-tenant active membership and the existing explicit Zielgruppen manage right (including explicit DENY); legacy menu/admin read access is preserved but cannot imply mutation. Impersonation rejected at the API and editor. Current permission, tenant-scoped selectors, source/version and compare-and-swap are enforced inside a serializable transaction; malformed requests rejected before writes. UI edit submits its original timestamp to prevent stale overwrites; legacy clients remain compatible with an optional timestamp.
- Each successful change records a minimal canonical actor/time audit atomically; no group titles, descriptions or personal selectors in metadata. Source version checked during duplication, unique-key attempts bounded. The route no longer leaks error internals. Archived/inactive status tone is muted.
- Local: 93 group/audience/UI regressions plus three API mutation/impersonation tests passed; seven real Prisma/PGlite disposable scenarios passed, including denied foreign/ordinary users, explicit DENY, stale version, five audit events, and preservation of private text. Scoped TypeScript and lint pass (initial legacy test's overly narrow TypeScript inference corrected). No hosted writes. Remaining: independent legacy permanent-delete authority review, unsupported stored-audience UI, authenticated and full-build release gates.

### 27 Dec 05:52 CET — explicit read-only legacy audience workflow

- Campaign/notice detail read models report server-derived unsupported stored-audience status. The editor and unnecessary selector queries are suppressed, with an actionable German notice and archive preserved. No false historical-delivery language on blocked drafts. Template detail separately reports unavailable (including inactive) source groups versus unsupported nested/domain rules; direct use/duplicate are hidden when unsafe, text-only templates guide users into the composer, and archived groups can be corrected in otherwise editable templates. Campaign template pickers use a batched stored-group availability check.
- Local 82 focused service/UI tests, seven disposable real Prisma/PGlite scenarios including stored-group scope after mutation and exact read-only flags; scoped TypeScript passed, ESLint only two pre-existing test unused warnings. No hosted writes. Next: exact conversation and private analytics route isolation.

### 27 Dec 05:54 CET — legacy organisation conversation and analytics privacy

- Club notices no longer accept arbitrary organisation-context records or campaigns by ID. Campaign detail/preview/engagement and formal club engagement now query the exact tenant-owned unnamed ORG_GENERAL conversation, with kind validation. Direct/private or mismatched parent threads cannot fall through to club access. Analytics independently checks the true conversation and tenant, sponsor scope, current role, draft access and recipient-detail status; API responses are private/no-store and recheck authority after aggregation. Formal club engagement now checks sponsor scope before/after retrieval; no private thread update, archive or publication triggered.
- Local: 70 focused club/campaign/analytics regressions passed after adjusting the list test to require the supported three club notice kinds. Eight disposable real Prisma/PGlite scenarios passed, including actual private threads denied across read/preview/edit/archive/engagement, ordinary allowed, sponsor analytics separately denied. Scoped TypeScript and lint clean. No hosted data or deployment touched. Open: attachment authorization and late download check, legacy hard-delete review, full build and hosted acceptance.

### 27 Dec 05:56 CET — platform attachment permission and release recheck

- Platform attachment access no longer treats the broad organisation context as public to club administrators, or team permission as access to every team. Exact ORG_GENERAL or actual team context uses current domain scope; advertising/sponsor attachments additionally need independent sponsor scope for management access. Actual immutable delivered-recipient access is preserved, and direct authors retain their own private message access. After storage integrity validation, access and immutable metadata are rechecked before bytes and success audit can escape; late revocation or quarantine blocks both.
- Local: 59 focused attachment/integrity/auth tests and nine real Prisma/PGlite scenarios passed, including a published synthetic sponsor attachment denied to ordinary club reader, allowed to sponsor-authorised reader, and private thread denied to both. Scoped TypeScript passed, lint only existing unused imports/destructure warnings. No actual object storage, scanner, outbound provider, hosted data, or deployment touched. Legacy ordinary READY/PENDING attachment policy was intentionally not changed; private sponsor document routes require clean scan separately. No live role changes.

### 27 Dec 06:06 CET — target-group permanent-removal authority and history

- The existing `org.delete` permission remains independent from manage. The canonical deletion resolver now honours a valid exact-tenant explicit DENY even on the platform fallback, including in a transaction. Existing role grants and platform access to an explicitly selected active tenant are otherwise unchanged. The group route insists on an active session tenant (global/missing/foreign rows and impersonation denied) and exposes no private usage counts.
- Permanent removal now requires an **archived, ordinary, unreferenced** group, exact preview revision, target tenant/status/version compare-and-swap, repeated uncached authority and minimal atomic actor audit. Registrations, waiting-list and requirement links, plus canonical saved-audience references from even archived communications/templates and nested groups, block removal without identifying the dependent record. Archive remains the non-destructive workflow. This is intentional tightening of the old unlink-on-delete workflow; existing roles are not changed. JSON references from other uncatalogued legacy domains and non-serializable concurrent writers still need wider dependency review. No actual permanent removal was exercised.
- Local 126 focused unit, route and component regressions across 17 suites pass; three real disposable Prisma/PGlite **read-only preview** scenarios pass (synthetic fixtures created in memory, no deletion): ordinary/global/foreign/archived groups, relational and jsonb containment including additional selectors and archived records, inactive membership and platform fallback with explicit DENY. Earlier fixture enum and UI mock corrected. Scoped TypeScript passed with a bounded 6-GiB heap after the default 2-GiB heap aborted; lint passed (one pre-existing unused helper warning). No hosted data, grants, provider or deployment touched.

### 27 Dec 06:13 CET — Finance request identity, mutation isolation and route preflight

- Finance now resolves the effective read actor, active tenant identity (id and key), live membership, current role and exact overrides before reading domain data. Explicit tenant-wide DENY removes the matching key from both grant sources; no JWT grant and no preview permission-read cache are relied on. Write-capable actions and private PDF downloads reject impersonation. Settings and structure retain their existing alternative action entry keys (service-specific authority still applies). No grants, schema, billing or bank state changed.
- Finance hub and embedded read views share request-local identity and setup; actions no longer run the workspace setup query just to obtain an actor. Publication and invoice actions now resolve fresh authority; private publication PDF accepts only positive, bounded integer version identifiers. No publication, send, bank connection or payment was triggered on a hosted environment.
- Local 52 focused tests / 11 suites, four real synthetic disposable Prisma/PGlite identity scenarios (active viewer/admin, exact DENY, inactive membership, foreign tenant, scoped/template roles, impersonation, post-revocation). All five earlier route source failures were stale assertions against extracted thin route wrappers: tests now check wrapper-to-view wiring and original panel/locale/year criteria. Two older publication-test fixture type errors and ES2017 regex flags corrected. Full application build, hosted authenticated checks and authority recheck inside every individual finance mutation transaction remain open. Broad Finance suite run separately; finer explicit measure-denial dependencies and publication snapshots need next pass.
- Scoped TypeScript now passes on production paths and touched test files, lint passes. Broader Finance regression: 167/177 suites, 1440/1454 tests passed. Remaining 14 failures (eight stale wrapper/UX contracts plus one other commitment contract, two email-logo contracts, three invoice fixture/tariff contracts) are tracked for correction; no hosted DB used. Safety guard rejected incidental audit writes from mock fixtures without a disposable TEST_DATABASE_URL. Do not bypass it.

### 27 Dec 06:20 CET — explicit Finance source denials and effective access

- Finance base and specific read denies now take precedence over compatibility/admin grants. Forecast, timing and frozen publication snapshots are conservatively blocked when a source (approved budget, actuals or forecast) is explicitly denied; an actuals-only reader still sees actuals without the budget query. Commitment read denial also blocks its mutation/policy shortcuts. Existing no-deny grants are deliberately unchanged; explicit link revocation remains available independently of publication content access, but previously issued links are not automatically revoked.
- Navigation, direct routes, reporting and private PDF endpoints consume the same source guards. Both PDF endpoints recheck tenant/actor/current rights after the private bytes have been generated/read, before release. The user access preview now exposes 17 effective Finance operations with source-dependency explanations using the same guards. No new grants, publication, bank operation or private data.
- Local 93 focused tests in six suites, 24 real disposable Prisma/PGlite Finance and domain-authority checks, and 42 repeated period/variance checks after correcting fixture types. The period fixture now asserts the exact factual review signal. Scoped types and lint recorded in the batch checks. Hosted authentication and all individual mutation transactions still require separate acceptance.

### 27 Dec 06:25 CET — Finance regression recovery and commitment status

- Restored the compact, accessible Entwürfe / Zur Prüfung / Aktiv summary in commitments, including zero counts. Kept existing approval rights and the link only for eligible approvers; no grants changed.
- Finance distribution HTML now safely escapes tenant name, title, dates, sender text, labels and links; the primary action uses the copper palette. The actual common mailer appends the shared SCE and Tulip Digital inline CID logos; tests check that local rendered delivery artifact and both inline attachments rather than the obsolete pre-mailer image URL. Nothing was sent.
- Updated stale Finance route tests to check both thin route wrappers and the actual workspace (navigation, period and version handling); comparative reporting verifies table zeros separately from the newly visible result strip. Disposable invoice fixture now contains the additive sponsor billing columns; missing tariff asserts its exact German failure message. Fixed old test fixture projection/types (no production casts or build exclusions).
- Local: 104/104 targeted regressions including disposable invoice workflows; 123/123 publication tests after the mock-select correction. Expanded Finance + component suite initially 1680/1682, 206/208 suites; both remaining stale assertions repaired and 18/18 repeated checks passed (range control and result-strip semantics). Scoped TypeScript including touched tests passed and lint completed with four pre-existing unused warnings. Full broad rerun planned after next route batch.
- Hosted read-only Vercel metadata at 06:24: acceptance still binds only stage.sportclubevo.com, READY SHA b5b7dd80, live routing unchanged at 33972264. Exact current database, costs, worker safeguards, full build and authenticated workflow verification are not cleared; no hosted release, migration, provider or data changes.

### 27 Dec 06:31 CET — single-page Finance navigation and broad regression

- The hub validates and preserves bounded period, year, workspace, filter, pagination and invoice-register query state. Unknown or denied workspace bookmarks fall back to the authorised overview; embedded views no longer eagerly load that overview. Actuals, budget, forecast and commitments retain their in-page context when changing periods. Customer/supplier registers stay inside Rechnungen, with localised accessible navigation.
- Member-fee composition resolves the active configured tenant year once; a missing year now has a localised configuration path rather than silently generating a context-free composer. Historical invoice browsing remains separate from the current member-fee year.
- Local 43 focused tests including SSR rendered route examples, scoped TypeScript and lint (one unused mock destructure warning). Expanded Finance and Finance-component regression: **209/209 suites, 1690/1690 tests passed**. This is local route, unit and workflow evidence, not a measured visual/performance score or live user acceptance.
- Hosted metadata reconfirmed at 06:29: acceptance database project is on Neon Launch and has been idle since 26 Dec 23:23 CET; no zero-incremental-cost assurance for waking it. No hosted database connection, write, migration or release. STAGE remains b5b7dd80 and live remains 33972264; exact database identity, outbound guard verification and full production build remain release gates.

### 27 Dec 06:37 CET — sensitive sponsorship handoff into Finance

- The existing Finance-admin review handoff (even without a general sponsorship grant) is preserved, but an explicit Sponsoring read denial now suppresses request counts, engagement details, review, preview/issue and new request notification eligibility. Actual invoice issuance still requires the existing sponsor debtor read grant. Issued financial-record history remains governed separately by Finance. The effective-access matrix distinguishes review from invoice issuance.
- Review requires the displayed request version, current exact tenant and a fresh authority check inside its mutation transaction. Sponsor invoice issuance independently checks current authority and exact request revision inside its invoice transaction; preview rechecks before returning bytes. New audits record workflow revision rather than duplicating private notes. In-app request/question eligibility checks active membership and current explicit denials without altering legacy permission-batch return shape. No delivery triggered.
- Local 29/29 focused tests, six real Prisma/PGlite identity checks, real disposable QR issue/revocation and fake transport workflow. Expanded Finance/sponsor regressions 1758 passed, one stale logo test failed, three existing skips; repaired the inaccessible drop-zone selector with a labelled group, then 3/3 logo/QR rerun. The canonical role suite requiring a separate TEST_DATABASE_URL was refused by its safety guard; real disposable batch/denial coverage was used instead. Scoped TypeScript passed; lint only pre-existing unused resolver helper. No hosted writes, cost or release.

### 27 Dec 06:41 CET — Finance subview performance and approval-policy privacy

- Scenario list, detail and forecast timing now use a lightweight tenant-year/account/version reference instead of loading the full annual editor, creation context, budget history and forecast lines. Scenario list computes active and archived rows once and partitions the result; detail skips even the version-pointer lookup. The validated pointer rejects a foreign forecast container. A synthetic query-budget test confirms four bounded reference calls (three for detail/unknown year); this is not a hosted latency benchmark.
- Settings independently guards commitment approval-policy data with explicit source-deny precedence, also enforced by the policy service before queries and writes. Hide the entire unavailable policy section rather than showing invented defaults. Finance setup/bank/year and eligible policy requests run in parallel; currency-only policy reads no longer fetch setup counts. Access preview now distinguishes policy read/manage. Reporting ignores ambiguous repeated deep-link filters, uses the resolved tenant year, and loads eligible publication/detail requests concurrently.
- Local 68 focused tests, 32 repeated final focused tests, three real schema-only disposable Prisma/PGlite scenarios including foreign year/pointer and policy denial, scoped TypeScript/lint passed. Broad Finance/component regression **212/212 suites, 1704/1704 tests**. No hosted data, cost, publication or banking. Further visual/performance browser measurements and exact full build remain open.

### 27 Dec 06:49 CET — granular policy workspace and Finance report query reuse

- A user with the explicit commitment-policy manage permission can now open and edit just that policy via Finance settings, including from all related workspaces. This is not a general Finance-admin grant: bank/issuer setup, year/configuration mutation and the administrative panel stay absent, and the server skips those queries. Ordinary viewers and explicit commitment-source denials are refused. Existing admins retain policy read (unless denied); edit still requires the explicit manage grant. The policy model and editor use the same server authority.
- Direct settings/report/register navigation now exposes independent eligible Planning, Verpflichtungen and Berichte destinations and preserves the selected year. It no longer labels a report-only or commitments-only route as Planning. The planning and commitments links return to the unified hub.
- The annual reporting screen builds its activity chart from the same authorized entries and tenant/year/structure snapshot as the P&L, avoiding a second set of five database calls. Legacy P&L-only callers still skip chart construction. Real disposable Prisma/PGlite verifies identical P&L and chart values, no foreign tenant data, and no chart when actuals are explicitly denied.
- Local: 35 focused tests, 19 repeated after final fixture correction, 5 schema-only PGlite tests; final broad **213/213 suites, 1712/1712 tests**. Scoped TypeScript passed after updating a legacy test fixture's required POSTING node kind; lint passed with one pre-existing unused tenant fixture warning.
- Exact predecessor 14b27618 full build attempted with cleared environment, no reachable database or delivery, bounded 7.5 GiB heap and TypeScript enabled. Prisma generation and deployment preflight passed; Turbopack compilation passed in 65 seconds; TypeScript phase returned "Failed to type check." without a diagnostic (exit 1). Previous attempt had a definite heap-limit failure. No type-check suppression or hosted release. Full green build is still mandatory.

#### Finance 14 core views — local review and remaining acceptance

Route inventory is 14 core views, two additional detail/approval views and one legacy income-statement redirect. Current local assessment is **coverage evidence**, not a 9.5/10 score or hosted UAT.

| Core view | Local focus / evidence retained this cycle |
| --- | --- |
| Übersicht | Permission-aware hub, one embedded work surface, actual-source-denial and setup-query regression |
| Rechnungen | Customer/supplier registers, exact active membership/tenant and sponsor access, local QR/PDF and fixture tests; no issuance/dispatch on hosted systems |
| Banking | Existing restricted Finance-admin route, local navigation/permission regression; no external connection or import |
| Planung | Single workspace, selected year and bounded query state, source-permission visibility |
| Budget | Draft/approval distinctions, source-denial and fixture checks, no automatic budget change |
| Ist-Werte | Source-denial before reads, period continuity and aggregate tests |
| Prognose | Exact current version and source dependency, no hidden actual/budget values |
| Prognose · Szenarien | Lightweight reference, active/archive partition and foreign pointer rejection |
| Prognose · Timing | Lightweight reference and derived-source permission guard |
| Verpflichtungen | Draft/review/active counts, separate approver access, sponsor-to-Finance handoff |
| Berichte | Same authorized annual rows for chart and P&L; exact year, eligible publication/details |
| Publikationen | Source-denial precedence, explicit revoke path, late private PDF actor recheck; no publication/delivery |
| Struktur | Existing separate manage rights and account navigation |
| Einstellungen | Separate policy manager, read-only admin policy unless manage granted, skip ineligible bank/year queries |

Detailed scenario and commitment approval routes retain dedicated permission and deep-link handling; legacy income statement redirects to the reporting workspace. Some regressions cover components and service contracts rather than authenticated end-to-end navigation. Remaining for every view: exact-head complete build, independently measured desktop/mobile/ultrawide layout and workflow, permission matrix with synthetic distinct actors, persistence/concurrent mutation where relevant, request/DB latency and browser performance measurements. UI, UX, workflow, performance and overall 9.5 (minimum 9 only with documented trade-off) remain separately unscored until evidence exists. Current STAGE is older b5b7dd80, live routing 33972264 unchanged; no cost proof, hosted migration or release in this cycle.

### 27 Dec 06:54 CET — Finance legacy direct rights reconciliation and semantic status

- The effective-access review now distinguishes the existing direct Finance configuration/structure and commitment action grants from a visible, readable module. A clear German explanation shows only existing applicable direct grants (no automatic granting or removal); an explicit root or source DENY still suppresses them. Added separate commitment submit and independent report-share revoke capabilities, so the operator can identify an existing right to close a share without reading source-denied content. No role assignment, revocation, publication or transaction was performed.
- Finance trend and comparison outcome colours now use the existing shared theme-aware success/error status tokens, with solid fallbacks. A neutral/empty net result uses normal foreground instead of always green. Income/expense chart/category colours remain distinct from status semantics. Source/interaction tests pass; no visual or contrast score claimed.
- Local 39 focused tests (five suites), 149 rights/identity/reconciliation/AccessMatrix tests (16 suites), scoped TypeScript and lint passed. Tests compare legacy action paths and readable rights, explicit denials, source-independent revoke, and rendered effective-access explanation. No actual hosted grants or data changes.
- Standalone complete TypeScript diagnostic on exact 90c1c422, using the original build tsconfig with no exclusions added and 8 GiB bounded heap, was killed (exit 137; no compiler diagnostics). This corroborates the local resource blocker, not a complete green build. Keep full production build and zero-cost isolated hosted acceptance gate intact; no type suppression, paid capacity, migration or deployment.

### 27 Dec 06:56 CET — consent worker current operator rights before next cycle

- The scheduled consent worker now resolves the exact active tenant/person/linked user and fresh tenant-wide canonical record sources for its operator. All three existing required rights (issue consent link, contact read, people read) must still be present and none explicitly denied. Scoped/template access, a stale job identity, missing/foreign membership and revocation cannot authorize a tenant-wide dispatch. No changes to delivery flags, runtime policy, authorization of public consent or cron schedules. The worker, queue and mail transport were **not** executed.
- Local 5 focused operator tests and 2 real disposable Prisma/PGlite scenarios cover exact actor and tenant, scoped role, inactive membership, explicit denial and revocation after initial acceptance; scoped TypeScript and lint passed.
- Broader consent regression with clean local environment, unreachable loopback DB, dispatch disabled and external PostgreSQL-required suite excluded: **124/126 tests, 27/29 suites**. Two existing Playwright browser tests (responsive synthetic preview and signed receipt download) failed at launch: the wrapper /usr/bin/chromium refers to missing /usr/lib/chromium/chromium (exit 127); no browser assertion ran. No executable found in installed Chromium/Playwright locations, no installation or skipped-test change. React act warnings also retained for next cycle. These are not hosted/mobile acceptance.
- Next 07:00 Zurich: finish consent/forms authority/guardian/review and independent design/status audit, keep deployment blocked until full green build and zero-cost proven isolated acceptance, continue 08:00 regression/handoff. Reconcile current branch head first. Never run offline rehearsal SQL on hosted databases.

### 27 Dec 07:04 CET — signed-in consent authority and transaction checks

- Signed-in consent operations now use the active request tenant and non-impersonated real user, exactly one active linked person, active membership/tenant and current canonical unscoped records (explicit DENY wins). Operation-specific permissions are unchanged. No automatic role or policy grant; archived/template/scoped roles or stale actor data cannot authorize a tenant-wide operation.
- The privileged session and scheduled adapters resolve again using the actual mutation transaction for template approval, recording and exact replay, authority policy/review/issuance, recipient review, campaign preparation, approval/cancellation and invitation issue/claim. Nested preparation uses the same transaction rather than another pooled read. Account-free submission retains its independent mailbox/evidence/expiry validation; nothing activates a new consent, queue or delivery policy.
- Verification: 452 local Node consent checks (deployed-receipt check intentionally excluded), 11 focused Vitest tests, 3 disposable Prisma/PGlite checks of active membership, foreign/scoped grants, denial and transaction snapshot. Scoped TypeScript passed, lint clean except two pre-existing test-unused warnings. Current actor tests include impersonation, ambiguous linkage, revoked rights and exact replays. Single in-memory connection is not concurrent hosted acceptance.
- Open: unify campaign's ancillary people/contact/audit rights and response rechecks, CSV routing mutation authority, forms and consent-history read paths, user-facing readiness explanation, full build and authenticated isolated STAGE. No hosted SQL or outbound activity.

### 27 Dec 07:12 CET — composed consent privacy rights and independent reviewer

- Campaign preparation/review, queue and scheduler use the same existing explicit tenant-wide issue-link, people-read and contact-read rights. The manual path now requires people-read as already required by the scheduled worker/member surface; this is an intentional fail-closed reconciliation, not a new grant. Authority review separately needs evidence-verify and people-read, contact verification adds campaign rights, CSV binding also needs contact-manage, and campaign audit separately needs consent-audit. Audit projection and recent recipient/authority previews recheck the current operator; CSV mutation and independent authority review verify authority/subject inside the transaction. The same composition is explained in the access matrix without modifying any grants.
- Verification: 453 local Node consent checks; 543 selected Vitest tests in 82 suites; final 29 focused tests across four suites (including the audit/identity revocation and access-matrix explanation); 3 disposable Prisma/PGlite operator scenarios; scoped TypeScript and touched-source lint pass. Initial mock campaign key rejected as designed; valid fictional UUID fixture corrected and rerun passed. Real PostgreSQL/browser/deployed-receipt tests not executed. No hosted reads of private data, migration, delivery or grant changes.
- Remaining: transactional forms/inventory and dispatch settings, browser/authenticated STAGE, full compilation and cost/identity gates. No additional hosted release before those gates clear.

### 27 Dec 07:18 CET — Forms and Material transaction authority

- Existing active-tenant, unimpersonated administration gate remains. Template version edits/archive, private assignment batches, request submission/review and inventory movements now resolve the currently active operator in their serializable append transaction; material issue/return requires fresh workspace, relevant people/team role and permission, with exact live holder/team verified where required. The other submitter/reviewer and batch targets are rechecked before writes. Role or holder change/serialization conflict cannot append a partial approval or issue twice. No new grant, migration, notification or stock change on STAGE.
- Private pages and lookup/history results recheck current authority before projection; reviewer and owner isolation remains. Existing archived follow-up, stock revision conflict, withdrawal and explicit acknowledgement semantics are preserved.
- Local: 71/71 non-browser operations Vitest tests (8 suites), 2/2 disposable Prisma/PGlite role/override/membership tests, scoped TypeScript and lint pass. First offline invocation lacked the server-only test shim; corrected. Two overbroad diagnostic tsconfig attempts inadvertently included all generated route validators and were killed (137); first narrowed attempt lacked ambient auth declarations. Correctly scoped diagnostic with declarations passed; not a full build. STAGE acceptance and browser verification still open.

### 27 Dec 07:22 CET — dispatch administration and Acceptance fence

- Scheduling, queue approval binding, dispatch settings and own-job cancellation/list now use the same current linked actor/account and composed rights as the worker; check in a serializable transaction before queue/settings changes, with exact recipient selection/campaign review in that snapshot. A relinked account cannot inherit or overwrite another account's automation settings; explicit recovery/reassignment workflow remains open (fails closed). Job cancellation still reduces risk without requiring a live enabled delivery configuration. Provider-status recording rechecks operator authority, and direct test-mail code rechecks the actor/address before its existing provider guard.
- Named custom environments (including Acceptance) cannot activate live consent or enter the worker, admin schedule/settings/cancel/status/test actions even if production-like flags were copied. Existing normal production-environment/tenant release gates stay in place. No transport, cron job, provider or hosted write called; no flags changed.
- Local 454/454 Node checks (deployed receipt omitted), 140 selected consent Vitest (33 suites; browser/external PostgreSQL cases excluded), final three transaction and synthetic acceptance action/worker tests, four disposable Prisma/PGlite operator scenarios; scoped TypeScript and lint pass. Officer role changes, provider status and actual queued sends are not hosted acceptance-tested. Do not enable delivery.

### 27 Dec 07:27 CET — consent workspace privacy and safe retry

- Private authority-review, campaign recipient/approval and audit detail are discarded after a denied or unsuccessful fresh read; a failed mutation cannot leave a stale approval/send action available. Person and campaign navigation drops the preceding private review. Campaign recovery retains only an opaque preparation key, reloads current authority/queue before confirmation and preserves the approval idempotency key on interrupted responses. Reminder failure/late callback cannot restore an invalidated queue. Recipient plan feedback and delivery state labels now use explicit semantic tones rather than matching translated sentences.
- Verification: 34 local synthetic DOM/state/unit tests across five suites (including denial, retry, navigation, switches, disabled send and delivery tones), scoped TypeScript and changed-file ESLint passed. Existing async React test warnings remain; no browser, hosted contact, delivery or actual recipient data used. Visual/mobile acceptance still pending.

### 27 Dec 07:32 CET — shared status and Sunrise workspaces

- Forms and inventory use the shared labelled semantic states (overdue/red versus due today/amber, rejected versus draft, archived explicitly neutral), including detail notices and historical consent decisions. An old grant/withdrawal display remains historical, not publication authority. Communication list/empty-state and invoice-choice signature artwork use canonical Sunrise domain glyphs; the small navigation arrow remains contextual. No change to any route/action rights, actor or tenant scoping, data or sending/publishing authority.
- Local 95 selected module/finance/state tests passed, plus the detailed 48-test final selection. Scoped production/test TS and changed lint passed. An expanded icon/communication selection originally had 988 green, 1 skip, 5 failures: the template-source assertion omitted the now-required empty named-thread slug; corrected and reverified in the final selection. Four historical SVG-geometry checks require Git baseline objects absent from this local checkout (087dc2f7/f51b7c7c); not waived or claimed green.
- Read-only app-wide icon audit: 263 route modules, 389 approved domain uses, 1,701 utility actions, 56 status/state, 63 identity, 43 decorative, 31 unknown; 58 legacy uses with a master available, 51 unresolved with an existing master, zero missing master concepts. This is static evidence, not a visual rating or completed application-wide migration. Follow-up: remaining binary settings and legacy domain icon uses, forced-colour/alternate palette and authenticated desktop/mobile verification.

### 27 Dec, 07:41 CET — one access workspace and exact post-write reconciliation

- Person access links to **Benutzer & Zugriffsrechte** for the exact active tenant account, only under the same live, unimpersonated canonical operator gate used by server actions. The central page validates the initial target and revision; mismatched or removed accounts do not render a permission editor. Canonical role change is redirected to the reviewed workflow where available; existing noncanonical role/template assignments retain their legacy path. Linked-account assignment controls use native accessible switches and serialized writes with access refresh. No automatic grants or role migration.
- Disposable PostgreSQL found two real ordinary event-grant rollbacks: the post-write assertion incorrectly required the derived event-audience capability never to change. Now the verification derives the exact changed tenant/denial keys against the previous snapshot, preserves inherited/platform/other domain capabilities, and permits only the expected event-audience delta. Review revisions also bind explicit denials and full source sets, even when effective keys are unchanged.
- Local evidence: 122 focused tests across eight UI/policy suites, 31/31 disposable Prisma/Postgres access tests, 41/41 final matrix tests (overlapping), scoped TypeScript + ESLint. Initial extraction failure (missing revision actor-role binding) and event-grant rollback fixed; all targeted cases now pass. No hosted rights changes, no live grant reconciliation or browser acceptance.

### 27 Dec, 07:49 CET — release evidence, native switches and planning resilience

- Exact predecessor `6e4a749c` generated and validated Prisma Client/schema; local deployment preflight PASS; Next 16.3.4/Turbopack compilation succeeded in 45s. Full build **failed during TypeScript** with explicit V8 heap OOM at the 6 GiB limit (exit 1), not an identified application type error. The earlier 7.5 GiB build and 8 GiB standalone check had also failed in this 9.7 GiB runtime. No disabled type checks, config bypass or extra resource purchase. Latest code needs fresh full build/CI.
- Both pending roster migration file digests match the read-only readiness SQL. Disposable checks passed for wrong database/tenant, pending/partial/failed/recorded DDL, primary assignment and consent worker (9/9). **No hosted query/migration**: acceptance database identity and incremental cost are not independently established. Vercel metadata reconfirmed 07:43: custom acceptance sole domain stage.sportclubevo.com, READY b5b7dd80; fcallschwil.sportclubevo.com still READY 33972264 on the existing production target. No new hosted deployment; no authenticated hosted acceptance on latest branch. GitHub reported the exact build-candidate performance and migration checks passed, four other governance workflows remained in progress at 07:44.
- Replaced six binary checkboxes with accessible native switches (campaign own-filter, person assignment, conflict/free filters, team acknowledgement, infoboard next activity). Multi-row and multi-value selection retain checkboxes by design. While checking touched files, fixed a pre-existing conditional React hook in the dressing-room availability rows: an occupied/free transition now mounts the conflict detail component independently; expansion resets without effect-driven cascading render. No allocation change.
- Consent live environment guard also blocks explicit non-live APP_ENV/data identity even if Vercel production and dispatch flags were copied; read-only readiness now shows the same environment policy. Existing normal stage/prod runtime remains classified as before; no activation.
- Local final selection: 131 selected workflow/UI/preflight tests (10 suites), 42 design governance tests, 454 consent Node checks (deployed receipt omitted), 9/9 disposable checks, scoped TypeScript pass and changed-file lint exit 0 (two existing unused-variable warnings). Initial lint identified real conditional hooks and stale typed synthetic fixture; repaired rather than ignored. Browser/device usability and measured performance/9.5 scores still open.

### 27 Dec 07:54 CET — broader rights regression and disposable DB gates

- Broader local rights regression: 172 tests passed across 18 suites, eight skipped; two PostgreSQL integration suites were blocked by the intentional safe-test-database guard (no explicit local TEST_DATABASE_URL); no assertion failures. Added a separate disposable Prisma/PGlite suite covering canonical workspace and scope resolution, with four passing tests including inactive tenant/membership, exact operator, explicit deny, platform separation, descendants/siblings and corrupt or foreign boundaries. Original integration suites stay intact. Neither this nor the scoped checks establishes hosted session/cache invalidation or complete legacy grant reconciliation.
- 08:00 handoff: keep the draft release gated on an exact-head full build (07:43 compile succeeded but TypeScript exhausted local heap), pending additive roster migration identity/cost/safety proof, and authenticated isolated STAGE mobile/desktop verification. No hosted data changes, deployment or publication in this cycle. Current design and performance goals remain unmeasured.

### 27 Dec 07:55 CET — person lookup privacy

- Optional person-creation duplicate checking now clears prior results on identity edits, close/reopen and fresh lookup, aborts superseded requests and accepts only the latest successful response. The pending status is accessible; no server permission change or user data copied. Three synthetic component tests passed (keyboard switch, delayed/denied results, close/reopen), scoped TypeScript and ESLint passed. Initial create-plus-assignment remains a separate non-atomic workflow; surface partial success and make retry safe in a future batch.

### 27 Dec 07:58 CET — final local transaction regression

- Seven disposable suites: six passed (46 tests), five older ledger fixture tests failed because transaction clients lacked the newly required directory delegates. Restored synthetic transaction directory delegates on the real ledger SQL, and consumed the one-shot competing-stock hook before running it (first corrected run was interrupted when its recursive hook stalled). Final ledger suite 6/6 passed including a newly added between-preview-and-append permission-loss assertion. The other six suites were unchanged and already green; changed-file lint and whitespace pass. Real Prisma authority is independently tested by the separate disposable authority suite, not inferred from directory stubs. No hosted test or authority weakened. Full-head aggregate rerun remains next.

### 27 Dec 08:06 CET — delegated session safety

- Fixed a stale impersonation boundary: trusted start and refresh reauthorize the real actor and target in the pinned tenant, fail closed for revoked rights and ineligible targets, and require sign-in recovery for invalid ongoing delegation. Ordinary sessions and stored grants are unchanged. 64 focused unit/route tests and 2 real synthetic Prisma/PGlite tests passed; no hosted session exercised. The 08:00 starting head also passed 131/131 aggregate offline checks.
- Hosted metadata at start: acceptance alias READY on b5b7dd80; live alias READY on 33972264. No SQL or deployment; cost and actual DB identity not proven.

### 27 Dec 08:10 CET — person creation and assignment recovery

- Dedicated assignment controls are exposed only for the existing live people.manage permission, not mere person-create authority. The optional custom function now has its required label; fields have accessible labels. Pending submits are serialized in the sheet; after a saved person but uncertain or rejected assignment, the only primary action opens the existing profile to check assignments. An uncertain create response requests a directory check, not a blind retry. Explicit validation/auth rejections permit correction. No authorization grant created or changed; true server-side create idempotency and a combined transaction remain future work.
- 13 local component/directory tests, exact changed-scope TypeScript and lint passed. No hosted mutation, no end-user data.

### 27 Dec 08:13 CET — person relation tenant boundary

- Assignment directory/filter, API and profile queries now validate both the owning record and linked person / unit / team tenant before returning labels or notes. Membership history similarly requires row and person ownership. PATCH/DELETE deny inconsistent cross-tenant relations and include the same predicate at the write. Existing explicitly legacy/null unit and team compatibility is retained; no data migration or grants changed. This is corruption containment, not a cleanup or full concurrency guarantee.
- 61 focused query/route tests and three disposable actual Prisma/PGlite tests passed, including intentionally inconsistent relations and denied updates/removal; scoped TypeScript passed. ESLint passed with one pre-existing unused-parameter warning. No hosted data read or changed.

### 27 Dec 08:18 CET — sensitive person profile projection

- Removed legacy guardian names, mail and phone from the serialized client profile for readers without the established contact-view right (not just the visible UI). The account link and login address are now projected only for the existing role-member identity authority; role-inspection-only viewers cannot obtain person-specific role assignments via the profile. The person detail API separately checks that same authority, uses an exact tenant predicate and private/no-store response. Existing base master-data contact permissions remain compatible rather than silently redefining their historical write/read semantics; full contact permission migration still needs a grant comparison.
- Final 58 focused projection, route, role-policy and component tests passed; scope types passed. Corrected initial JSX/type errors and three stale text selectors that matched both responsive tab labels; final selectors assert actual tab roles. No role grant, personal data or hosted change.

### 27 Dec 08:28 CET — versioned person assignments and transactional authorization

- Person assignment create/edit/remove now recheck the established tenant-wide people.manage grant inside a serializable transaction, validate the exact tenant relation, reject duplicates on create and reactivation/reclassification, and write the actor/effective-user audit atomically. Notes are neither copied into audit nor logged. Existing legacy null unit/team and optional old-client version compatibility remain. No authorization/role/membership side effects.
- Both Organisation and Overview person surfaces send the displayed assignment revision for edit/removal, handle stale or revoked writes visibly, prevent duplicate pending actions and accept fresh rows after a refresh. Access denied and malformed input fail closed; list response is private/no-store. Existing legacy removal semantics preserved, not exercised against any hosted data.
- 40 focused synthetic route/component tests and four actual disposable Prisma/PGlite tests passed (including audit, duplicates, stale edit/remove, revocation and rollback). Corrected initial audit fixture expectation, a duplicated UI text query and missing revision in the typed overview projection. Scoped TypeScript passed after correction; no actual multi-connection PostgreSQL concurrency or hosted workflow claim.

### 27 Dec 08:33 CET — roster removal rights and primary placement protection

- Legacy Spieler/Trainer removal in the person workspace now repeats current people.manage within the serializable transaction, enforces both person and team tenant boundaries on read/write, matches the revision displayed by the user, and records a minimal strict actor/effective actor audit atomically. The existing legacy secondary removal semantics remain; no live record was removed. A primary squad assignment cannot be deleted through this older path; use Vereinsorganisation → Struktur → Kader's previewed end/transfer workflow, preserving history. Before the primary migration, existing ordinary non-primary removal remains compatible.
- 59 local UI/API/query tests passed. In a separately generated disposable pre-primary schema, applied the exact additive migration in memory, exercised real Prisma primary refusal, secondary removal, foreign relations, revocation, version conflict and audit; 9/9 joint disposable tests pass. Fixed initial fixture variable typo. Scope TypeScript and lint passed (one existing unused parameter warning). Single-connection tests do not establish a multi-session PostgreSQL race guarantee; no hosted migration, publication or permission change.

### 27 Dec 08:42 CET — align person profile with seasonal roster truth

- Overview, Spieler, Trainer, role-count display and capacity resolver distinguish the selected season from historical/future active-status rows. A past assignment to the same team no longer suppresses an incomplete current placement, and explicitly seasonal assignments match that exact membership season. All historical player/trainer snapshots remain visible; no flag, permission, membership or primary marker is changed.
- Local six-suite run: 129/129 tests passed, focused production TypeScript and lint clean. The broad initial run uncovered legacy fixture drift (missing season metadata, stale Next URL/navigation mock, obsolete tab wrapping expectation and absence of explicit account visibility). Updated synthetic fixtures to exercise current routing, seasonal boundaries and separate account authority rather than granting rights in production; reruns green. No authenticated hosted or device QA.
- Build diagnostics: on predecessor snapshot f4b27b2c, all 1,077 generated Next route validator blocks passed in 17 bounded compiler runs; one 75-route attempt was killed (137), then all three 25-route splits passed. This is not a single full-project TypeScript/build pass. 944 source roots not traversed by those programs still need separate checks. Release decision unchanged.

### 27 Dec 08:54 CET — canonical primary placement and broad profile regression

- A person profile now requests primary/secondary placement only through the existing live roster management authority and exact tenant/person/team/season eligibility, rechecking the actor before returning the projection. Missing schema, ambiguous marker, wrong tenant, expired/revoked access or historical membership does not expose or invent placement. Hauptteam/Zusatzteam badges lead to canonical Kaderplanung (no prefetch), and the old primary removal button is not offered. No stored marker or grant is changed by reading this view.
- Restored synthetic Next navigation mocks and seasonal/permission fixtures, rather than weakening gates to pass old tests. The broad local People run passed 676 tests, one intentionally skipped (37 suites passed, one skipped; separately guarded live database fixture excluded). Starting predecessor comparison had 129 failures from fixture drift and older assumptions. Focused latest tests: 259/259; real synthetic Prisma/PGlite boundary suite: 5/5; Prisma runtime: 38/38; latest changed-source TypeScript passed, lint zero errors (three existing warnings), whitespace clean. Aggregate offline earlier this cycle: 138/138 across 22 suites. These counts overlap; do not total them as distinct coverage.
- Full-source diagnostic uncovered TS2589 on the runtime client constructor; pin the canonical generated options generic without an assertion or bypass. Scoped TypeScript passed on the exact changed source. Six of eight remaining predecessor source batches passed, one timed out and one initially reported TS2589. The latter is being repeated against the latest source. Full Next build still not green: build compiled, then project-wide compiler exhausted local memory. No skip-type-check change.
- Hosted CI on predecessor 0ba9d706: five of six workflows green; Clubcorner import verification (run 52076576597, job 161023256094) failed the real local PostgreSQL consent check: outdated same-person reviewer fixture rejected at lines 227 and 380, and expected ACCEPTED versus WAITING_REVIEW at line 281. The latter may be cascading from the unclosed review. Next: use a separate authorized synthetic reviewer, keep explicit denial/self-review assertions, isolate review holds and rerun the complete test against its guarded localhost clubcorner_test PostgreSQL database. No local PostgreSQL server available in this cycle; do not weaken the policy or update expectations without validating the cause. The consent schema/DDL and other CI suites passed. This is a release blocker, not a proven production failure.
- STAGE and PROD alias metadata reconfirmed 08:47 CET: isolated acceptance binds only stage.sportclubevo.com, READY b5b7dd80; live fcallschwil.sportclubevo.com remains READY 33972264. No hosted connection or SQL, no migration, no deployment. Zero incremental database cost, runtime identity, outbound suppression, exact migration ledger/schema and actual authenticated acceptance remain unproven. Keep the two pending roster migrations offline only until release gates pass. No publication or messages.

### 27 Dec 09:21 CET — Vereinsentwicklung STAGE schema incident

Two existing additive order/priority migrations applied only to the independently identified isolated STAGE database; read-only beforehand and matching checksum/definition postflight. No role, membership, grant, private-case access or app route/API policy changed. Authenticated reload and independent role denial still must be repeated. For anonymised production-derived test fixtures, never copy real user grants, identity records or meeting visibility lists; generate isolated fixture access and preserve existing authority checks. See the daytime handoff.

### 27 December 11:32 CET — effective-access identity reconciliation

The legacy tenant roles effective-access route and server page now enforce the same existing `canSeeRoleMemberIdentities` rule as role membership reads, in addition to the base tenant role-inspection permission. A role-inspection-only account keeps role metadata/counts but cannot request names/emails or an individual permission view, and the context tab is hidden. Direct links and API still independently check live tenant authority. Authorized target lookup uses only the server-derived tenant, with private/no-store response. No role/grant backfill, automatic access changes or private case exceptions. Focused synthetic tests verify permission revocation, actor/tenant binding, foreign-target not found, no identity read on denial and navigation visibility. Actual synthetic PostgreSQL multi-account CI is added on the exact draft with isolated ephemeral service; it has not yet passed on this new SHA. Authenticated STAGE desktop/mobile multi-account acceptance remains a separate outstanding gate.

Actual PostgreSQL follow-up 11:39 CET: `0a993c6d` completed 12 real-Prisma synthetic suites, 126/126 (GitHub standard runner job 161084334343). Current session revocation, protected roles, overrides, membership and platform scope exercised on an ephemeral actual database. Separate non-DB suite 1,432/6 skips; no live users or grants. Effective-access viewer also now prevents late selection responses from displaying the wrong member, rejects mismatched result identity and suppresses stale details on access denial/member removal, with accessible loading/error status. Three DOM race tests passed, and the broader organisation/roster/access regression 1,626 passed/49 skipped. New exact SHA requires its own CI and hosted authenticated acceptance. Person/User link fixture switched to canonical authorised synthetic actor; actual database validation included in next isolated job, not yet passed at this receipt.

### 27.12.2026 — strategic API reconciliation

- Strategic writes and reads must not expand the freshly resolved tenant/actor permissions with rights or role keys from an earlier hydrated actor. Intersect both; reject identity or tenant mismatches. Usable (active) SCE platform authority and active tenant are required even in the platform branch; workspace visibility alone does not grant a requested feature.
- Preserve row/private visibility and dedicated deletion controls; no role changes, membership grants, automatic access or persisted reconciliation were performed. Nine focused revocation, identity and tenant-gate tests plus broader local regressions; authenticated stage cross-account proof still open. The separate local goal transaction regression validates tenant-bound atomic writes, not the live grants.

### 27 December 12:41 CET — synthetic real PostgreSQL multi-account follow-up

The six new strategic live-authority tests use actual disposable PostgreSQL and production membership/role/override/scope/visibility resolvers, not stubbed permission results. Only the authentication session source is synthetic. They prove the tested tenant/account and stale-session denial cases, immediate override changes, private/foreign row guards and platform workspace isolation. Full local club PostgreSQL group 48/48 (including the global reference, connected development and concurrency suites), and offline access workspace 32/32 with actual Chromium. New explicit isolated CI invocation; hosted authenticated tenant/user role reconciliation, expiry/revocation and mobile/desktop still outstanding. No persisted live grant or data changes. Icon, delivery-status and keyboard corrections do not add permissions, expose any data or introduce external side effects; existing rendering/authorization contracts retained.

### 27 December 13:26 CET — requirement audience preview and shared selector semantics

The requirement-create form may omit preloaded persons. Derive labels from authoritative supplied labels plus locally picked metadata rather than synchronously mirroring props into state; an omitted/empty default must not cause a render loop. The client preview is bound to the exact normalized audience, display mode and request attempt; discard late responses, invalidate on disclosure toggle/retry, do not display a previous private list, and distinguish transport/authority failure from an actual zero-recipient result. The existing server preview still independently resolves the effective account, tenant and required create/manage right. No new capability, cross-tenant lookup, grant, communication or persisted data operation. Recipient entity artwork changes only presentation and leaves existing selection, lock and exclusion semantics intact. Four synthetic DOM regressions, real Chromium keyboard/viewport/forced-colors proof, changed-scope strict TypeScript and targeted selector regressions passed. This is not authenticated hosted acceptance.

### 27 December 13:45 CET — personalisation preview live authorization parity

The private personalisation endpoint now resolves the effective (not earlier impersonating) tenant actor, retains the existing direct route gate explicitly pinned to the tenant, rechecks live direct sender scope, and reauthorizes both context and exact eligible recipient after rendering. A club-wide to scoped downgrade, revoked send/engagement detail/recipient or team authority returns only a private no-store denial; validation/authentication responses are also no-store. No new role/permission, sender grant, delivery or publication. Composer closes while pending / empty / failed, invalidates old private content, distinguishes actual empty from denied/malformed/transport errors, lets users retry, explains partial recipient results, and does not present original text or server error details as a rendered personalisation.

Local 94/94 across 12 audience, personalisation, scope and selector suites (including two real Chromium specs); 36/36 narrower final route/browser suite, strict scoped TypeScript and changed-file ESLint exit 0. Nine added route cases include effective delegated identity, live direct denial, scope downgrade and revocation before return; existing actual server authorities are retained, test inputs synthetic. This does not prove hosted sessions or actual delivery. Freeze new noncritical work to consolidate release first.

### 27 December 20:10 CET — read-only team-season audience counts

The existing Teams destination exposes the preview inside seasonal organisation settings. Its GET requires the active tenant's own account, live unscoped tenant-role team management and the established organisation and roster communication preview permissions. Individual denies, expired membership, impersonation and platform-only access prevent the preview. The server verifies the requested team/season/primary unit and all placement ownership, and repeats grant and placement checks before returning private, no-store counts. The existing application policy resolves delivery eligibility in preview mode. Readers lacking these prerequisites receive no names, counts or other recipient data. No destination, permission key or grant was added. Local tests cover denial, revoked grants, sibling teams, inactive and foreign records, stale primary assignment, guardian/account deduplication and draft isolation. Hosted authentication and multi-account acceptance remain open.

### 27 December 20:30 CET — club sport representation

The existing branding destination shows the sport form only to the active club's own account with tenant-level users.manage. The PATCH rechecks the same own-account context and current tenant authority inside the transaction. Platform-only authority, impersonation of another actor, invalid data and stale expected values do not update the record. The update affects one sport field with an atomic audit and minimal response. No new route destination, tenant creation, grant, communication, publication or scheduling activation. Tests covered same-tenant access and a foreign-tenant denial, role loss, nullable neutral selection, stale write and an audit rollback on disposable local storage. Authenticated hosted sessions remain open.

### 27 December 20:37 CET — membership catalogue review

The catalogue reuses its existing three club-level management permissions for the aggregate review. The private GET rejects substituted actors, foreign parameters and lost permissions before any membership counts. The read resolves only the active tenant and active tenant-owned people in the current calendar window, within one consistent database transaction. It projects four legacy class totals without any names, contacts, note contents or roster identifiers. Read-only catalogue users cannot open the review. Local route, UI and disposable data checks passed. No writes, grants, fees or communications. Authenticated hosted access remains pending.

### 27 December 21:13 CET — private documents at goal detail

The existing goal detail and its private document API require actual target visibility and Workspace capability. The private list and content response exclude foreign, archived, trashed, unreadable and non-clean versions. An own-account target manager with effective target manage may link an exact, readable and clean Workspace version. Impersonation, a goal-only reader, a Workspace-only reader, a lost scope or another tenant cannot create the link. Read and write use the existing strategic API and goal visibility guards. Linked file delivery retains document access checks and uses clean-only enforcement independently of the legacy tenant delivery setting. No navigation destination, permission key, inheritance change or role grant was introduced.

Local endpoint tests cover denied identities, mismatching tenants, direct access, spoofed inputs, masked downloads and explicit clean enforcement. Disposable data checks use real Prisma with synthetic ACL scope and real composite tenant constraints. Existing hosted role tests run independently. Authenticated role and device acceptance, operational scanner coverage and live hosted migration remain open.

### 27 December 21:25 CET — aggregate membership tariff preview

The existing Finance member-fee workspace offers the disclosure only with Finance view, Finance admin and People view. Each action verifies fresh authority and the same active tenant through the own-account invoice context, independent of the rendered panel. The preview projects only catalogue labels, tariff kinds and cycles, finance-year dates and aggregate matches from the current tenant. It returns no member identities, eligibility assumptions, rates or prices. The database field selection and permission checks exclude inactive or foreign people, archived types and expired periods. No new destination, permission, grants, writes, dispatch or publication.

Local tests exercised these boundaries on a real disposable Prisma schema, including explicit People denial, lost Finance access, mismatching active tenant and substituted sessions before data reads. The exact hosted and device acceptance for this commit remain pending.

### 27 December 21:35 CET — direct record title editing

Strategy titles use the existing club-strategy route and fresh targets.manage context, with a same-tenant own-account check and an exact stored-title comparison in the audited canonical transaction. A foreign or absent strategy cannot be created through title editing. Goal titles retain the existing single-field API and row visibility guard. Task headers reuse the existing task title action, now own-account only, and the Task service requires visible record and existing edit authority before an atomic title comparison. Passive access and browsing the detail route confer no editing right. No new permission, destination, grant or notification path.

Disposable Prisma verified changed titles, preserved other record fields and single audit receipts. Foreign row and denied actor tests returned no writes. A synthetic second task writer was placed between the application lookup and mutation, and the exact title guard preserved the second writer's value. Hosted authenticated access, devices and acceptance remain open.

### 27 December 21:42 CET — task detail goal completion projection

The task detail loader resolves visible task and goal access before attempting the count. It requires the existing Vereinsleitung workspace authority and limits the projection to the active tenant's goal links and already authorized task rows. A visible task linked to a restricted goal yields no goal count. The response contains two aggregate numbers and omits progress for unrelated contexts. No added route, roles, grants, writes or publication.

A disposable real-schema check verified missing target access and lost Vereinsleitung access cause zero progress queries, while private leaves, foreign rows and mismatched initiative links cannot contribute. Normal status changes are reflected in the next read.

### 28 December 01:23 CET — stable tariff catalogue identity

The existing invoice command retains fresh active-tenant and explicit Finance view/admin requirements; the extracted persistence service repeats both authority checks before the single tenant-scoped compare-and-set. UUID assignment is a catalogue configuration change only, not an entitlement, role, invoice or payment. Local disposable Prisma verifies foreign and retired identities, missing/denied admin, stale snapshots, preserved other-tenant catalogue and zero invoices. Existing history and pricing are unchanged. No new route/permission or deployment; actual authenticated role and mobile acceptance remain open.

### 28 December 01:42 CET — effective membership contribution configuration

The existing Finance contribution workspace offers on-demand saved membership-type/tariff configuration to an active own account with Finance view/admin and People view. Every action resolves exact tenant context; persisted reads and writes repeat current database authority, including explicit denies. Reads recheck the same actor and permission before responding. The relation's category and catalogue profile are tenant-bound; tariff references resolve only to the current stable ID in that profile. An exact catalogue revision and category version protect creation; an audited end-date change uses an optimistic row version. Profile locks coordinate overlap and tariff removal. Local disposable Prisma and synthetic actors verified denial, role revocation, cross-tenant FK rejection, stale input and zero invoice/membership writes. This is configuration and preview, not entitlements or access grants; no new route/permission or hosted data mutation. Actual authenticated acceptance and migration approval remain open.

The follow-up browser evidence verifies that detected settings denial invalidates the entire contribution preview (including prior selected values/results); server authorization is unchanged and still mandatory for every call.

### 28 December 03:21 CET — aggregate family contribution preview

The existing private tariff preview still requires fresh own-account Finance view/admin and People view for the exact active tenant. Optional relationship counts require the separate People contact view/manage authority; explicit contact-view denial wins. The same identity and applicable authority are checked again after the bounded repeatable-read. The relation projection is limited to selected active tenant persons and active same-tenant contacts, no contact details or person identifiers leave the action. The ordinary tariff preview never reads relationships without explicit intent. Local disposable tests cover absent/denied/revoked rights, malformed data and foreign/inactive contacts. No billing responsibility inference, new authorization, grants, messages, invoice or hosted state change.

### 28 December 03:30 CET — optional empty membership catalogue setup

The own-tenant administration shortcut is visible only with the three existing configuration rights. The canonical view and all existing and initialising catalogue mutations require an exact own-account active club; initialization repeats current DB authority in the transaction before the empty-catalogue check. The input contains only labels, validated colours and compatibility classes; all inserted rows and their minimal audit entries commit or roll back together. Archived catalogues cannot be reinitialised. Local disposable Prisma verifies explicit denial, foreign/substituted actors, rollback and unchanged pre-existing memberships, role grants, persons, invoice and tariff-link counts. This does not provision a tenant or assign any memberships, rates or grants.

### 28 December 12:05 CET — isolated native package and client contract gate (CR075–077)

The native source imports no web route, adds no navigation to the web app, and makes no new grant or module permission. Three proposed route sources remain non-runtime in the preserved patch; their simulated tests do not approve access. The client denies incompatible/mismatched scope and conceals content on inactive/background and revalidation. Client-only synthetic tests and mounted DOM host checks pass; integrated server gate fails because no route exists. Before endpoint activation, verify exact current tenant/membership/role, verified guardian relationship authority, exact active/current team-season assignment and draft/publication rights independently using canonical services and disposable DB/test identities. Explicit deny on revocation and no feature-specific grants from team assignment; no automatic legal consent or policy approval. Existing web access inventory remains unchanged. Device revocation/cookie/offline/CSRF and rights checks, approved privacy content and independent quality scores pending.


### 28 December 12:05 CET manual cycle — exact own-account membership (CR075, AQ)

No route, grant or new permission added. Session tenant resolution and request-local render membership share the existing live predicate unchanged. Existing self-service participation APIs check the session's exact live tenant/user/membership before using the independently authorized domain scope; missing, substituted, revoked or impersonated membership denies. Lists recheck the current subject set and exact active person/team-season pairs before disclosure, then recheck membership; commands repeat membership before existing domain service. Participant training uses the canonical published visibility predicate; separate planner paths not changed. Success and mapped denials use private no-store/Vary Cookie. Synthetic disposable DB tests include relationship and roster revocation during projection, membership revocation at read/command checkpoints, unpublished/archived and foreign training, legitimate dual-child and own-player participation. These non-atomic preflights narrow stale-authorization windows but do not guarantee atomicity with a later revocation or training/event change. Existing recorded guardian relationships are not independent verified legal authority. Preserve separate trainer and admin capabilities, platform/backend release gates; no real accounts, hosted DB or deployment.
