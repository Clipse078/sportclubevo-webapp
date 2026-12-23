# SCE unified communication engine — audit and phased convergence

Date: 2026-12-23 (Europe/Zurich). Source baseline: `f9df28e0fcf6c345644b869b93e47d5e7151729b` (draft sponsor workspace #1115). Independent feature branch; no release or production writes. This is an incremental convergence of [SCE-COMM-01](./SCE-COMM-01-ARCHITECTURE.md), not a second communication product.

## Decision

**One engine, many contextual entry points.** Keep the existing PlatformCommunication content, audience resolution, immutable recipient snapshots and delivery orchestration; Communication Center conversations/messages are the shared external conversation/history and reply surface. Use the existing private attachment service, authorized sender identities, signature and transport services. Context adapters supply domain facts, eligible addresses, access checks and links; no adapter owns its own mail queue, mailbox or delivery retry engine.

Legacy CommunicationThread/CommunicationMessage remains readable for registrations and collaboration until a verified convergence exists. Preserve historical records, their ids, provider ids, retry lineage and attachments. Do not copy histories merely to show the same thread in a different module. A transitional façade may read legacy and canonical history with immutable identity mapping; only one definitive dispatch path per message. Do not switch off legacy writes until exact-once, attachment and history reconciliation is proven. The domain model remains the business truth (see [domain consumers](./SCE-DOMAIN-CONSUMERS-01.md)).

## Evidence and replacement map

"Source confirmed" means the named code/architecture was read at the baseline, not that all live roles or states were tested. Screenshot/preview observation is separate. Routes outside this list still need current-source and signed-in inventory review.

| Area | Existing evidence | Convergence decision | Priority |
|---|---|---|---|
| Communication Center | `lib/communication/inbox/conversation-service.ts`, `ingestion-service.ts`, `reply-service.ts`, `contact-matching-service.ts`; `components/admin/communication/inbox/CommunicationInboxWorkspace.tsx` | Canonical shared inbox, recipient-specific threads and replies; fix visibility/pagination before reuse | P0 |
| Sponsoring record | `lib/communication/sponsor/sponsor-communication-history.ts` (campaign history, **not** an external mailbox); `lib/sponsoring/sponsor-authorization.ts` | Add contextual mailbox to sponsor detail after Contacts/Contracts and before Engagements & Rechnungen. No separate mail system. Current inbound matching sees SponsorContact, not company/billing addresses; match safe, authorized context links | P0 |
| Registration / Warteliste | `components/admin/registrations/WaitingListDetailDrawer.tsx`, `components/admin/communications/EmailCommunicationPanel.tsx`, `lib/communication/recipient-resolver.ts` | Existing UX and recipient lifecycle checks are reusable. Migrate legacy history via bounded read façade and canonical dispatch; keep recipient lock, terminal state restrictions, draft and retry semantics | P1 |
| Club and sponsor campaigns | `CampaignComposer.tsx`, `ClubCommunicationComposer.tsx`, SCE-COMM-01 audience contracts and SCE-COMM-EVO-03 | Reuse shared audience picker, sender, attachment, review and dispatch primitives. Preserve broadcast, scheduled and consent policies; not a one-to-one mailbox | P1 |
| Direct person communication | `lib/communication/direct/direct-message-service.ts`, DirectMessageComposer | Extend existing recipient snapshots and recipient-isolated threads, not a new mail transport. Person/guardian access and safeguarding are context-specific | P1 |
| Teams | TeamChatView, TeamChatComposer, existing PlatformCommunication team services | Keep chat/formal announcement/poll semantics; standardize shared composing, attachments, statuses and notifications. Do not flatten chat into email | P2 |
| Events / training / participation | EventCommunicationPanel; domain audience registry and trial-training consumer in SCE-DOMAIN-CONSUMERS-01 | Reuse domain audience adapters and explicit reminder workflow; attendance stays authoritative in planning | P2 |
| Internal comments / mentions | InternalCommentsPanel; sponsor comments, person comment work #1096 | Common internal conversation UI/audit primitives, clearly separate visibility and permission model. Never include internal comments in external email | P2 |
| Meldungen | ClubMeldungReplyComposer | Audit current context/security, unify composer and sender/history seam where suitable | P2 |
| Finance invoices / sponsor invoice requests | Separate approval, QR document and payment workflow; sponsor requests are not an invoice mailbox | Reuse approved transport/attachment/status primitives only. Finance retains explicit approve/generate/send; immutable invoice snapshots, existing eligibility and locks preserved | P3 audit |
| Membership, parent consent, Datenschutz, security emails | Historical receipt work #1105; exact current consent paths need review | Domain-controlled transactional mail; read-only timestamp/recipient receipts, no generic resend or change of consent authority | P3 audit |
| Tasks / meetings / invites / protocols | Domain attention architecture; current route-specific implementations to inventory | Reuse contextual communication only for intentional user messages/reminders. Task ownership, RSVP, calendar and notification state stay separate | P3 audit |
| Website contact forms, public forms, documents, administration | Further current-code and route inventory required | Connect authorized inbound/reply/workflow contexts if justified; never grant central inbox access to public users or expose private attachments | P3 audit |

## Observed baseline and quality target

Signed-in preview (23 Dec, desktop 1348px): registration drawer E-Mail tab had a single locked recipient, subject/body composer, file picker/drop area (10 MB/file, up to 10 files and 20 MB total), draft and explicit send actions, empty history. It is a useful operational baseline; narrow drawer and fold-dependent actions limit scanning and richer histories. Provisional **7.5/10 observed desktop UX** only; no weighted visual acceptance due to absent mobile, keyboard, contrast, dense history and performance evidence. Dedicated sponsor communication was absent, so it has no implemented baseline score.

Target: 9.5/10 only after the route review rubric in `docs/design/SCE-PREMIUM-REDESIGN-2026-12-23.md`. No score from code or screenshots alone. Verify visual craft 20%, consistency 15%, hierarchy/density 15%, workflow usability 20%, responsive 10%, accessibility 10%, feedback/motion 5%, performance 5%. Critical defects block approval independently of score.

## Shared workspace design

- Compact contextual header, icon tile using the existing Copper White gradient tokens; explicit sender/readiness, status and meaningful counts. No decoration on body copy or status colors. Preserve branding and legible focus/forced-colors/reduced-motion.
- Desktop: action-first contextual inbox with searchable conversation master list and thread detail; sticky but non-obstructive composer actions; mobile: list/detail navigation, safe back/unsaved draft handling, no horizontal scrolling. Simple empty state distinguishes no history, no valid address, permission denied and disconnected sender/mailbox.
- Search/filter by unread, open/resolved, recipient/source, date; bounded pagination and per-user read/star state. Selection header states exact filtered/loaded scope, count and reset. Preserve locked records. Do not imply unseen results are selected.
- Sponsor explicit recipients from current authorized company, billing, active contact addresses, deduped case-insensitively with source labels. Do not preselect all. Show exact normalized recipients in review, support subset and clear. Avoid broadcasting contact addresses: default independent recipient-specific threads and delivery snapshots, not a blind shared To/CC list. Do not accept arbitrary address overrides. Empty/invalid/revoked choices are clearly explained; re-resolve at dispatch.
- Shared compose: draft save/recovery, sender/signature, subject/body, private attachments with real validation and size/availability feedback, review, explicit send. Existing known-recipient lock for registration and workflow-specific restrictions remain. No actual sends in previews/tests.
- Timeline: chronological inbound/outbound, direction and actual recipient/sender, date/time in locale, accurate queued/sent/failed/received state and attachment metadata. Provider accepted/sent is not delivery or read confirmation. Retriable network errors retain draft and idempotency key; safe retry is visible and does not duplicate.
- Contextual inbox must show the **same** authorized thread as the center, not provide duplicate mail stores. Historical campaign recipients come from immutable snapshots, never current labels or audience heuristics.

## Security, data and migration gate

1. Authenticated actor and active tenant from trusted server context; every referenced record checked. Context-specific read/manage/send/reply policy is separate from global inbox access. No broad inbox permission grant for sponsor managers. View-only users cannot send. Archived, terminal, inactive and changed addresses remain restricted by domain rules.
2. Link a thread to sponsor context using verified dispatch/recipient snapshots or carefully reviewed inbound matching. Exact email equality is only a candidate, especially when an address belongs to several entities or a household. Do not expose an entire shared mailbox to a module user. Preserve origin mailbox/sender and thread recipient; do not accept arbitrary reply addresses. Inbound reply association uses verified mailbox and message-id/reference chain with reconciliation/ambiguity quarantine.
3. Tenant + context + conversation visibility must protect counts, list, detail, read/unread/star, assignment/status, archive/trash, replies, retry and attachment download/upload. Existing central inbox shared EMAIL policy stays unchanged in the initial patch; no assumption that it is sufficient for context-specific history. Review shared operational mutation scope and attachment ACL before sponsor UI is enabled.
4. Private attachment links; authorize access every request, validate extension/content type/signature and size, scan/quarantine according to existing policy, no untrusted inline HTML or remote tracking images. No raw storage keys or credentials in UI DTOs.
5. Audit actor, tenant, context, actual recipients, sender identity, idempotency, timestamp and result; redact secrets. No billing, finance, consent or permission modification. Any migration must be additive and guarded, isolated first, preserve legacy records and exact historical sends. Sponsor #1115 release remains separate and migration gated.

## Iterations and acceptance

- A: source inventory + common inbox scope/pagination regression — this branch. Existing counts included nonparticipant SCE, ID-only continuation disagreed with lastMessageAt sort, personal read/star mutations did not reuse list visibility. Keep cursor wire format (ID); anchor resolved under visibility, keyset matches activity time + ID. Live inbox changes require refresh; not a point-in-time snapshot. No new routes, schema or sends.
- B: context recipient resolver (sponsor first) implemented on this draft: shared `known-email-candidates.ts` validation and deduplication, reused unchanged by the registration lifecycle resolver; `sponsor-context-email-candidates.ts` checks existing sponsor access before read, active tenant/record/contact, keeps company/billing/contact sources and explicit commercial-email opt-out evidence, bounds contacts to 100/page with continuation. No arbitrary addresses, inferred person email, transport, send authority or role grants. Must merge address origins across pages and re-evaluate purpose/preferences at dispatch; read-only address enumeration is not authorization to send. CI regression fixtures exercise denial, inactive, unavailable/duplicate addresses and pagination. UI not yet connected.
- C: canonical context-scoped history and reply/attachment policy, exact immutable links, inbound ambiguity tests, bounded thread pagination and role fixtures. Initial common reply hardening in this draft: require visible conversation before idempotent result, verify idempotency key owner (actor, conversation, outbound direction) in EMAIL and SCE replies, select actual latest inbound rather than latest message, validate single address and matching mailbox before reactivating or sending. Existing tests extended with simulated wrong recipient and cross-context retry cases; no real mail. Remaining critical issue: ingestion currently prefers the incoming message's own Message-ID over verified In-Reply-To/References and can fall back to tenant-wide subject alone; transport sends no explicit reply reference headers even though the database stores them. Provider behavior and same-mailbox recipient-verified inbound correlation must be solved and tested before sponsor history/replies are enabled; do not attach by sender/subject alone.
- D: sponsor shared workspace UI, composed on C; verified on authorized signed-in isolated preview with no actual mail. Simulated sends only through mocked transport. Full recipient review and security test required before any enabled send action.
- E: migrate Warteliste/registration into the same workspace; reconcile legacy record counts and immutable historical identity, attachments, retries without dual send. Campaigns/direct/teams/event adapters then follow the audit priorities.
- F: complete route-by-route verification register (baseline/revised evidence, role, width, interactions, unresolved defects, build SHA). Central list test at 320/390/768/1180/1600/2560/3440/5120 px, 200% zoom, keyboard and dense/empty histories, loading/error states, consent/locked selections, 4.5:1 body text and 3:1 essential icons/focus, 44px touch targets, forced colors. Follow separate repo performance gate: LCP ≤2.5s, INP ≤200ms, CLS ≤0.1 (field p75 targets), immediate filter feedback, bounded queries/records. Do not score untested routes.

## Research basis

Reference interaction patterns, not reproduced proprietary UI:
- Front shared inbox assignment, status, filters and shared drafts: https://help.front.com/ (collaboration and inbox organization documentation).
- Linear inbox and triage: https://linear.app/docs/inbox ; https://linear.app/docs/triage .
- IBM Carbon table bulk selection and batch actions: https://carbondesignsystem.com/components/data-table/usage/ .
- Nielsen Norman Group progressive disclosure: https://www.nngroup.com/articles/progressive-disclosure/ .
- W3C WCAG 2.2 and status messages: https://www.w3.org/TR/WCAG22/ ; https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html .
- OWASP authorization and file upload guidance: https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html ; https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html .
- RFC 5322 message identity and reply reference fields: https://www.rfc-editor.org/rfc/rfc5322 .
- Core Web Vitals: https://web.dev/articles/vitals .

## Handoff

Local dependency-stubbed Node fixture passed A: timestamp/ID paging, equal-time ties, mailbox count parity, starred/unread filters, out-of-scope cursor/detail/personal state rejection and scoped batch. B has dedicated Vitest regression cases in the design CI. Neither substitutes for DB-backed/security and signed-in preview acceptance.

Shared list pilot: existing CommunicationInboxConversationList uses Copper White header and avatar tokens, date-aware list timestamps with exact accessible timestamp, optional sender email and resolved label, larger selection/star touch targets, reduced-motion and focus styling. New real Chromium fixture covers eight widths, 200% text zoom, long content, loaded selection, reader action exclusion, dark and forced-colors. Exact signed-in visual review and weighted score remain pending.

CI record before reply/visual work: `04e9b254` 745 design tests passed, 2 skipped; 67 navigation tests passed; 14 sponsor candidate and 8 common scope tests passed; route/performance and Clubcorner import checks green. Latest security/visual changes require fresh exact-head checks.

No release or schema migration in this independent branch. Keep #1113–#1115 approval gates separate; do not merge this communication branch as part of the sponsor design release without separate verified scope. CI and signed-in feature acceptance are pending until evidence is recorded.
