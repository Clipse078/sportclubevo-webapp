# Connect the whole club in SportClubEvo

23 December 2026 · Product and implementation proposal · visual acceptance pending

## The experience

**Kommunikation** becomes the club's place to catch up and act. Each area opens a pre-scoped view of the same engine. A trainer can start a message from a team or an event. A coordinator can reach trainers in the departments they manage. A parent can respond for the right child. A sponsoring manager can pick a known sponsor contact and follow the external conversation in context.

### Web and mobile

| Surface | Desktop | Phone |
| --- | --- | --- |
| **Posteingang** | A compact record list and an open conversation. Filter by club area, team, child, unread, or action due. | Open on the list. Tap to enter a full-width thread. Back preserves filters, scroll, and draft. |
| **Für mich** | Unanswered invitations, polls, documents requiring acknowledgment, requests, and direct messages. Show the next action and its deadline. | A short chronological action queue. Switch the child within the household view with a clearly visible name and team. |
| **Teams & Verein** | Authorized team, season, department and club spaces. Keep messages and actionable cards in the same timeline. | Quick access to the selected team's updates, next event and files. Long names and filenames wrap. |
| **Verfassen** | Choose Nachricht, Mitteilung, Dokument, Umfrage, Terminabstimmung or Helfereinsatz. Open event invitations from their event. Review recipient and delivery summary before publication. | Same options in a full-page flow. Large touch controls, a visible draft state and an explicit final action. |
| **Verlauf** | Show chronological messages, actor, recipients within scope, replies, attachments, delivery and completion state. Show a restricted audit view to eligible operators. | Show the latest relevant entries, earlier messages on demand and clearly marked pending actions. |

Use Copper White surfaces, thin separators, crisp icons, authentic tenant assets and semantic colors. Show only useful metadata: who, team or child, what changed, due time and one next action. Use warm gradients for section headers or selected surfaces. Keep inputs opaque. Keep actionable cards useful when notifications are disabled.

### Workflows that define acceptance

1. **Officials and coordinators → trainers and staff.** Pick an authorized department or current team-season, select trainers and approved staff groups, and preview eligible/held recipients. Share a coaching document or ask for acknowledgment. Replies go to the approved conversation or club mailbox. Broad club-wide sends retain the existing publish checks.
2. **Trainer → adult team.** Announce a fixture change, attach a route plan or pitch guide, request availability and check who has yet to answer. One event shows the invitation, responses and linked communications. The trainer records actual attendance after the event.
3. **Trainer → junior team and guardians.** Show the intended subjects and guardian route summary without exposing household contacts to teammates. Contact the authorized guardian for the applicable youth rule. In a family with two players, the parent selects the correct child before answering. Missing, changed or ambiguous family authorization produces a held recipient and an operator action.
4. **Member, player, parent or volunteer → club.** Message a published role or team contact and see replies in `Für mich`. Find the latest shared document, vote or claim a helper slot. One person can switch roles without inheriting another context's access.
5. **Sponsoring and external partners.** At the sponsor profile choose from known company, billing and active contact addresses with source labels. Approved correspondence appears in its private history. Sponsor/contact emails, team household communications and internal comments live in distinct access contexts. Finance still supplies its own approval and billing workflows.
6. **Warteliste and registration.** Open the same thread and attachment components with the current applicant or verified guardian route preselected and locked. Preserve chronology and existing messages during compatibility migration.
7. **Event-day coordination.** Event date/time/venue changes show a concise diff with a deep link to the actual event. RSVP is availability. Attendance is the trainer's authorized record of participation. Late changes and corrections are audited. Medical or absence notes remain restricted to their existing workflow.

## Evidence from other systems

| Source | Observed pattern | SCE decision |
| --- | --- | --- |
| [Spond Club and app](https://help.spond.com/club/en/articles/219364-what-s-the-difference-between-spond-app-and-spond-club), [direct-message age settings](https://help.spond.com/club/en/articles/175925-age-limit-for-direct-messages-in-spond-club), [availability requests](https://help.spond.com/app/en/articles/158923-availability-requests) | Club-wide administration and team app share one platform, with explicit youth messaging controls and availability collection before scheduling. | Share the backend and use context-specific surfaces. Check eligibility on the server at action time. Separate interest, RSVP, and recorded attendance. |
| [TeamSnap](https://www.teamsnap.com/teams), [TeamSnap ONE roster help](https://help.teamsnap.com/article/2006-viewing-your-teams-roster-on-teamsnap-one) | Role-aware rosters, team posts/chat/email and a clear availability overview. | Create from the roster or schedule with the audience derived from current assignments. Distinguish in, out, and unanswered. Do not expose group email lists. |
| [SportEasy club messaging](https://www.sporteasy.net/en/clubs/features/club-messaging/), [team management](https://www.sporteasy.net/en/clubs/features/team-management/) | Club broadcasts with documents and no reply, direct message threads, and email/push event invitations for players or parents. | Make the reply policy explicit at composition. Reuse timeline cards across announcements and two-way correspondence. |
| [Heja overview](https://help.heja.io/en/articles/2483013-heja-s-main-features), [polls](https://help.heja.io/en/articles/9615388-how-to-create-a-poll-on-heja), [RSVP](https://help.heja.io/en/articles/14643676-how-to-rsvp-to-an-activity-in-heja), [reminders](https://help.heja.io/en/articles/2455312-when-teams-receive-activity-reminders-notifications) | Team polls, schedule responses and reminders make recurring actions findable. | Keep actions alongside context and in a personal queue. Remind only the outstanding, still eligible recipients. |
| [Pitchero's child schedule](https://help.pitchero.com/knowledge/club-app/manage-childs-schedule), [availability and roles](https://help.pitchero.com/knowledge/availability), [Stack Team App access groups](https://support.teamapp.com/en/knowledgebase/4-admin-faqs/docs/7-making-my-team-app-private) | Parents can act on a child's schedule. Teams and staff use scoped views of activities and content. | Show acting identity and subject together. Use verified active relationships and current scope for every read and mutation. |
| [Swiss FDPIC guidance for clubs](https://www.edoeb.admin.ch/en/data-protection-in-clubs-and-associations), [SFV child and youth safeguarding](https://football.ch/sfv/spirit-of-football/kinder-und-jugendschutz.aspx) | Club data is purpose-bound, and safeguarding combines policy, prevention, participation and a clear response process. | Make purpose and scope visible. Separate ordinary correspondence from sensitive reports. Keep preferences, minors' protection, retention and export under club governance. This design does not establish legal compliance. |
| [WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/new-in-22/), [Apple notification guidance](https://developer.apple.com/design/human-interface-guidelines/notifications), [Android notification permissions](https://firebase.google.com/docs/cloud-messaging/android/get-started), [OWASP file upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) | Focus should remain visible under sticky elements, messages should announce state, notifications should avoid repetition, and file access needs authorization. | Retain keyboard and zoom support, opt-in notification controls, private file delivery and placeholders for blocked content. Push contains only a generic preview by default. |

Vendor evidence is from public documentation. Comparison identifies reusable workflow patterns. It contains no independent vendor usability ratings.

## Existing SCE foundations and intended convergence

| Area | Source inspected | Direction |
| --- | --- | --- |
| Audience and delivery | `lib/communication/platform/recipient-resolution/resolve-recipients.ts`, `platform/audience/structural-targets.ts` | Keep structural selectors, current role/team/season scope, preferences, guardian expansion and frozen original audience snapshots. Recheck current eligibility before each delivery, access and action. |
| Team and staff space | `lib/communication/team/team-communication-service.ts`, `team-communication-authorization-scope.ts`, `team-audience-presets.ts` | Keep existing role and allocation resolution. Extend team entry points through shared composer and inbox components. Audit the current trainer-only role filter before labeling it all staff. |
| Mail and internal history | `lib/communication/inbox/reply-service.ts`, `ingestion-service.ts`, `context-email-history.ts`; sponsor pilot #1116 | Reuse Communication Center history and transport. Project domain context through explicit links. Compare historical reads before switching Warteliste UI. Leave ambiguous email unassigned for permitted mailbox staff review. |
| Polls and requests | Prisma `PlatformCommunicationPoll`, `PlatformCommunicationPollResponse`, `PlatformCommunicationRequest` and slots/claims | Embed canonical poll and request cards. Use actual voter authority and response rules. Clearly label named, aggregate or hidden results per existing support, and document what admins can inspect. |
| Documents and attachments | Prisma `PersonDocument`, `TeamDocument`, `WorkspaceDocument`, `CommunicationAttachment`; `lib/communication/attachment-authorization.ts` | Share an authorized, versioned document reference or a safe stored message attachment. A thread or notification cannot grant document access. Keep scans, disposition, expiry/revocation and tenant-bound authorization at download. |
| Attendance | Prisma `AttendanceRecord` keyed to person, team-season and training or event | Preserve the authoritative event and attendance record. Add an action card only after mapping the current RSVP route and record so responses do not accidentally count as attendance. |
| Access, activity and push | Existing permission resolution and tenant-aware notification producer in team communication | Scope role switching, activity and push to the same actor/tenant/recipient policy, with an authorized fetch after opening a deep link. Keep internal record handling separate from blind delivery. |

Validated in repository source. Current role mappings and complete route behavior still need signed-in verification.

## Access and delivery contract

- Model the actor, acting role, intended subject and delivery recipient separately. An address, user account or roster label cannot establish guardianship. Current allocation authorizes the staff/team boundary. Recipient snapshots document original delivery. Revocations apply to future reads and actions where the existing policy requires them.
- Show counts for eligible destinations and held cases at review. Keep locked recipients in context flows. Distinguish whole club, selected groups, loaded rows and individual selections. Backend review rejects stale target changes, malformed options, unauthorized scope or missing evidence. A coordinator sees only their authorized departments. A sponsor contact sees their correspondence only.
- Delivery candidates are explicit. In-app and email use one communication identity and event history. Publish is a single audited action. Engineering records idempotent operations per channel and recipient. Distinguish accepted, delivered when evidenced, bounced, held and unconfirmed. Retrying an uncertain send needs the same intent key and provider reconciliation. Never silently resend once the provider's deduplication window may have expired.
- Inbound linking requires a trusted mailbox receipt, same-tenant and same-mailbox parent proof and exact permitted correspondence. Shared address, display name and subject are insufficient. Keep unresolved replies in an authorized mailbox triage queue. Files require the parent object's access plus scan and lifecycle checks. Never expose recipient addresses to a group via CC or attachment URLs.
- Keep optional notifications separate from real actions in the engine. First support mobile-responsive web and email. Later native clients use the same auth, read/send permissions, versioned action contracts and cursor history. Use opaque deep links, device registration/revocation and category preferences. Use one notification per meaningful change and privacy-preserving lock-screen text.
- Audit author, tenant, context, recipient snapshot, verified claims, operation outcome and timestamps. Avoid message bodies or addresses in operational logs. Define retention, report/block behavior and an escalation route with the club before expanding junior communication.

## Delivery slices and evidence

| Slice | Scope | Acceptance evidence |
| --- | --- | --- |
| 1. Shared thread and recovery | Central inbox and sponsor contextual history. Fix false send success, persist recipient-bound intent, reconcile provider identity, enforce exact inbound and attachment scope. | Reader/manager/admin and wrong-scope test matrix, mock provider accept/timeout/replay, signed-in responsive review. Sponsor external mail remains behind its own release gate. |
| 2. Team and club audience pilot | One authorized department-to-trainers workflow and one trainer-to-adult-team workflow. Shared recipient review, internal and synthetic email outcomes, one document card. | Two teams, same person in two roles, active/archived season changes, wrong-tenant and cross-team controls. No duplicated sends or exposed addresses. |
| 3. Family participation | Guardian routing, action queue, linked events, RSVP and attendance separation. | Two children in separate teams, multiple guardians, shared email, removed authority, withdrawn consent and unresolved onboarding. Cover direct and delegated outcomes. |
| 4. Polls, requests, and documents | Existing poll/result semantics, date polls, helper requests, protected file versions and acknowledgment. | One-response limits per eligible subject, correct response visibility, closed/expired state, duplicate intents, concurrent voting, scan and revoked download. |
| 5. Warteliste parity and broader club roles | Compare compatibility reads and roll out per context after acceptance. Maintain sponsor, Finance, publishing and regulated contact boundaries. | Legacy history parity, preview authorized staff, locked recipients, inbound/outbound, large lists and independent performance checks. |
| 6. Mobile pilot | Shared engine on authenticated mobile web, then native app and opted-in push. | Real device notification permission, accessible same-action deep links, tenant/device switch, sign-out/revocation, failed offline operations and retry. |

Baseline the seven workflows before rollout. Apply the route register weights to actual routes and role/state combinations. Test eight widths from 320 to 5120 px, 200% zoom, keyboard, readable contrast, forced colors and dense lists. Measure 75th-percentile web and interaction budgets under comparable conditions. A critical access, incorrect-recipient, duplicate-send or lost-action defect makes release ineligible irrespective of the weighted score. The 9.5/10 rating remains a target until visual and workflow acceptance.

### Near-term work

Check the sponsoring release gates and the draft inbox retry slice. Next, harden attachment scope and evaluate a mailbox-bound migration against isolated data. Add a synthetic two-team club fixture exercising official, coordinator, trainer, adult player, parent with two children, member, sponsor user and foreign/inactive identities. Start the pilot with one team and one department before onboarding the whole club. Keep live email, finance and new permission grants behind their existing approvals.

### Inbound migration proof · 23 December

The current inbox relies on tenant-wide Internet message identity for incoming mail. Before adding record-bound replies, scope the identity and thread association to the receiving mailbox and retain the existing attachment, conversation and provider references. The first schema expansion must preserve current uniqueness and data. Enable the new reader and worker behavior only after backfill and parity tests. The compatibility guard remains until every active consumer uses the scoped identity. Retain pre-existing null-mailbox keys under their current rules. Treat missing or ambiguous context as an inbox item awaiting triage.

In disposable PGlite, synthetic rows kept their original thread and attachment associations through schema expansion. Before cutover the existing uniqueness constraint continued to reject duplicates. After the simulated cutover a shared Internet ID could coexist across mailboxes, while duplicate entries within a mailbox and duplicate legacy keys were rejected. Tests also preserved tenant separation and the existing intent and mailbox delivery identity constraints. This is schema feasibility evidence. No runtime migration or mail processing changed.

Before production use, validate the receiving mailbox and sender eligibility against the authorized reply context, cover simultaneous intake and provider replay, and compare the existing Warteliste thread history. If per-mailbox duplicates exist after cutover, a rollback to tenant-wide uniqueness requires a reviewed reconciliation plan.

### Family poll scope before the first club pilot

The current team poll service selects one eligible snapshot per subject and then applies the supplied choice to every selected subject for that account. A local fixture against the exact snapshot selector used one guardian with two linked children and one unrelated account. The guardian returned two separate subject snapshots and the unrelated account returned none. The service applies the single submitted choice to both snapshots. The shared family workflow needs an explicit child selection before writing. Retain the existing response behavior for an account with one eligible subject.

Keep a stable poll card and expose a separate response state for each child in **Für mich**. The server rechecks current child authority and the eligibility snapshot on each submission. Persist the actual actor and selected subject. Concurrent submissions by two authorized guardians must respect the poll's per-subject response rules. Acceptance covers a shared email, distinct choices for siblings, ended authority, a forwarded link, a closed poll, and an unauthorized document link.

Use the existing poll and date-poll service for results and scheduling, participation responses for RSVP, the Attendance service for coach observations, and team-document/service access at each document open. A poll link or a conversation membership does not extend document access. A planned RSVP never records physical attendance. Start with the adult trainer pilot while the multi-child interaction and authorization are prepared in a separate draft.
