# SCE product backlog

## R8.1 · Backlog and repository consolidation

**2 January 2027 · In progress.** Begin reconciliation alongside #1284. Complete this milestone after #1284 (OA01–OA14) and CW01–CW10 reach verified STAGE. Keep new features frozen until R8.1 closes. Existing delivery and review work continues. No PROD release.

Integration owns the register and merges. Workflow owners check their assigned branches against current STAGE. Independent QA verifies evidence and flags disputed classifications. Preserve holds and separate release candidates. For each PR record canonical CR or workflow, unique remaining changes, owner, final disposition and evidence against a named STAGE revision. Track later PRs separately. Close only proven obsolete or superseded PRs after independent review. Retain branches.

Exit requires a deduplicated outstanding CR count, one authoritative backlog, linked release and closure evidence, and documented 9.5/10 cross-module acceptance on the deployed revision. Include signed-in desktop, tablet, phone, applicable native, accessibility, tenant and role isolation, performance and workflow checks. Release only with green required checks.

### Opening inventory

Compared 58 heads to STAGE `77ddbe3c0edae972046b7ebe2f91e640904179be`. Eight descend from this revision and 50 have diverged. Counts are commits ahead / behind, not feature counts. Ancestry alone cannot detect squash merges or prove a branch redundant. Recheck live heads before decisions.

### First content review · 2 January 2027

Compared the changed paths of 46 diverged PRs against the STAGE commit above using Git blob IDs. Across 758 non-documentation path comparisons, 301 matched, 362 differed and 95 could not be verified on both sides. Counts include repeated paths across branches. A difference may be superseded work. Unavailable paths require manual review of additions, deletions and renames. Four comparisons returned 300 entries and require complete inventories before classification.

**Independent review queue** — #1194, #1195, #1196, #1197, #1198, #1199, #1200 and #1204. All listed file contents, including the additional documentation checks, matched STAGE. Reconfirm current heads, file modes, scope and acceptance before closing any PR. No closure or release implied.

| PR | Head | Ahead / behind | Next action | Scope |
| --- | --- | --- | --- | --- |
| #1284 | `d7c4cbe85847` | 78 / 0 | P0 · integrated acceptance | SCE overlap audit — reconcile 14 workflow and data-loading conflicts |
| #1310 | `d42640ec92a6` | 12 / 0 | Finish existing workflow | CW02 · Read home match readiness from scoped fixture, staff and squad records |
| #1307 | `a940d2c979b5` | 8 / 0 | Finish existing workflow | CW01 · Compare family contributions and validate split payer proposals |
| #1308 | `88743ff1b85a` | 6 / 0 | Finish existing workflow | CW03 · Validate trial training dates and stale waiting-list selections |
| #1311 | `3913c57b9fde` | 4 / 0 | Finish existing workflow | CW04 · Check expense receipts against the current document and supplier register |
| #1313 | `cfd82786a7d6` | 4 / 0 | Finish existing workflow | CW08 · Review course attendance gaps against authorised training dates |
| #1312 | `af3ab28fe749` | 3 / 0 | Finish existing workflow | CW06 · Show coaches the approved training plan at pitch side |
| #1309 | `b2cf8ff439b3` | 1 / 0 | Finish existing workflow | CW05 · Preview conflicts across proposed pitch replacements |
| #1210 | `2b62b959cdda` | 298 / 193 | Preserve hold · 300-file limit | SCE integrated release — 82 outstanding CRs, eight packages (HOLD) |
| #1240 | `0e5074eaadcb` | 20 / 18 | Preserve hold | CR058/059/061/064 — reviewed season funding and commitment integrity (HOLD) |
| #1273 | `952cc4d3fec4` | 21 / 18 | Non-doc paths · 0 same, 48 different, 27 unverified | CR068/069/073 — compact workspace search, accessible toggles and bounded file move |
| #1263 | `8a3c59933b6a` | 21 / 18 | Non-doc paths · 0 same, 23 different, 9 unverified | CR066 — capture externally placed supplier orders and physical backorders |
| #1237 | `51283f098098` | 81 / 18 | Review unique changes · 300-file limit | CR084: persistent adaptive club navigation v2 |
| #1238 | `639630963add` | 21 / 18 | Non-doc paths · 0 same, 36 different, 17 unverified | CR023/024/028 · One-page team creation, private drafts and reviewed publication |
| #1282 | `632aed25ce8d` | 3 / 20 | Non-doc paths · 0 same, 3 different, 4 unverified | Helfereinsätze — team shift planning, commitments and reminders |
| #1281 | `ee2bbb061794` | 6 / 20 | Non-doc paths · 0 same, 2 different, 7 unverified | Trainer & Staff — current roles, daily availability and private expiry review |
| #1242 | `751a79a7967c` | 48 / 124 | Review unique changes · 300-file limit | STAGE first release: six team, membership and tariff CRs with measured candidate QA |
| #1241 | `238e2dd1c6a1` | 11 / 141 | Review unique changes · 300-file limit | STAGE release train: 10 core CRs, consolidated quality and exact-head verification |
| #1239 | `059c818f8182` | 4 / 141 | Non-doc paths · 66 same, 12 different, 0 unverified | Release quality recovery · conditional hook stability and typed browser fixtures (batch 1) |
| #1215 | `b8c99412c799` | 1 / 193 | Non-doc paths · 5 same, 6 different, 0 unverified | CR034 · Seasonal team and organisation analytics (STAGE QA) |
| #1212 | `c7a2f075ccb8` | 3 / 193 | Non-doc paths · 2 same, 8 different, 0 unverified | CR047 · Material catalogue — isolated incremental STAGE candidate |
| #1213 | `2851d83ce3ce` | 2 / 193 | Non-doc paths · 6 same, 8 different, 0 unverified | CR017: Kader & Staff workspace and team-focused draft planning |
| #1214 | `8bc6d7305461` | 1 / 193 | Non-doc paths · 5 same, 8 different, 0 unverified | CR055: Material report with current stock, inventory and authorized CSV |
| #1182 | `e231355ce4f4` | 7 / 198 | Non-doc paths · 15 same, 6 different, 1 unverified | CR021: respect seasonal team publication in public event feeds |
| #1184 | `bd3a5982c224` | 8 / 193 | Non-doc paths · 1 same, 9 different, 0 unverified | CR081: global SCE search design and German query interpretation |
| #1208 | `58e7f57abb26` | 10 / 193 | Preserve hold | CR083: live Meine Aufgaben snapshot, exact urgency and browser freshness (QA HOLD) |
| #1179 | `fb0bb68cf4c3` | 4 / 193 | Non-doc paths · 15 same, 9 different, 0 unverified | CR003: check current Workspace access for strategy document references |
| #1176 | `48539404303b` | 10 / 198 | Non-doc paths · 29 same, 15 different, 0 unverified | Vereinsentwicklung: Archiv, Schreibschutz und Wiederöffnung mit Verlauf |
| #1168 | `3d3efbb16982` | 2 / 218 | Non-doc paths · 1 same, 24 different, 2 unverified | Standardize SCE document uploads and add private sponsor filing |
| #1166 | `5747bafa033e` | 6 / 606 | Non-doc paths · 0 same, 0 different, 5 unverified | Start SCE mobile for iOS and Android with a team schedule demo |
| #1178 | `81307d23c04a` | 3 / 198 | Non-doc paths · 3 same, 1 different, 0 unverified | CR079: support lists and checkboxes in Ziel descriptions |
| #1180 | `1726dce3aa54` | 44 / 198 | Review documentation | Reconcile CR001–079 against STAGE and PROD at 37713ee |
| #1177 | `2362fdfd7c9e` | 3 / 198 | Non-doc paths · 3 same, 1 different, 0 unverified | CR078: keep Verantwortlich search results and actions visible |
| #1181 | `384f3c9c5603` | 3 / 198 | Review documentation | CR080: unified notifications and unread assignment journey |
| #1185 | `50908407168f` | 4 / 198 | Non-doc paths · 11 same, 12 different, 0 unverified | CR082: shared person preview and meeting minutes target image |
| #1186 | `741bf17b80bd` | 4 / 198 | Non-doc paths · 11 same, 5 different, 0 unverified | CR076 Guard native club notice identity and approval dates |
| #1188 | `e6c219eede61` | 2 / 198 | Non-doc paths · 3 same, 5 different, 0 unverified | CR074 Verify tenant, document and version identity before storage access |
| #1183 | `4817352324cf` | 6 / 198 | Non-doc paths · 17 same, 17 different, 0 unverified | CR080: refresh web notification bell on return and cross-tab changes |
| #1187 | `97836153730f` | 5 / 198 | Non-doc paths · 3 same, 2 different, 0 unverified | CR075 Keep native action refresh and feedback within the initiating account |
| #1192 | `29686d1f09e2` | 1 / 198 | Non-doc paths · 5 same, 1 different, 0 unverified | CR026 and CR075 Save team attendance and audit entries atomically |
| #1190 | `fd677a9c8fb0` | 1 / 198 | Non-doc paths · 3 same, 2 different, 0 unverified | CR026 and CR075 Bind team documents to the current membership and roster |
| #1191 | `97518c9d687a` | 4 / 198 | Non-doc paths · 16 same, 6 different, 0 unverified | CR026 and CR075 Restrict team attendance reads to the current roster and events |
| #1194 | `40620843e9a0` | 2 / 198 | Independent review · all listed blobs match | CR075 Restore planning access and publication regression checks |
| #1189 | `07e2533207d3` | 3 / 198 | Non-doc paths · 6 same, 2 different, 0 unverified | CR075 Guard personal participation writes against stale authority |
| #1193 | `dbc67d965b77` | 2 / 198 | Non-doc paths · 8 same, 1 different, 0 unverified | CR026 and CR075 Align team participation rosters, counts and event ownership |
| #1199 | `c55118cba740` | 2 / 198 | Independent review · all listed blobs match | CR075 Use shared planning actions and guard the club event directory |
| #1197 | `b34e622ee6c9` | 1 / 198 | Independent review · all listed blobs match | CR075 Align planning team permissions with active organisational scope |
| #1196 | `bd65850d9462` | 1 / 198 | Independent review · all listed blobs match | CR075 Keep empty team permissions empty in all three planning composers |
| #1195 | `8b6eabcd8811` | 1 / 198 | Independent review · all listed blobs match | CR075 Save manager participation responses and their audit records atomically |
| #1198 | `ee67d688e885` | 1 / 198 | Independent review · all listed blobs match | CR075 Bind activity creation and draft resume to live club membership |
| #1200 | `1fd28e673949` | 1 / 198 | Independent review · all listed blobs match | CR074 Preserve private Workspace access after the final rule is removed |
| #1203 | `d8e8f92dc6ed` | 2 / 198 | Non-doc paths · 1 same, 1 different, 0 unverified | CR075 Isolate team organisation, competition and provider labels by club |
| #1205 | `cea691118389` | 1 / 198 | Non-doc paths · 2 same, 2 different, 0 unverified | CR026 Apply roster and birth-year rules before limiting people search |
| #1202 | `402664d705f8` | 1 / 198 | Non-doc paths · 3 same, 5 different, 0 unverified | CR021 Preserve seasonal visibility and require audited team publication changes |
| #1204 | `b3bd07197b93` | 2 / 198 | Independent review · all listed blobs match | CR026 and CR075 Restrict trainer suggestions to the current team placement |
| #1201 | `c9dd1017903c` | 1 / 198 | Non-doc paths · 2 same, 2 different, 0 unverified | CR026 and CR075 Recheck staff management and audit role changes atomically |
| #1167 | `6b3d06a8ac5c` | 1 / 218 | Non-doc paths · 0 same, 1 different, 2 unverified | Preserve full TLS verification for PostgreSQL runtime connections |
| #1160 | `2382f2d922c6` | 1 / 644 | Non-doc paths · 3 same, 1 different, 0 unverified | Require a clean malware scan for shared email attachment release |

**1 January 2027 · Full review scope (24 additional roadmap items):** [OA01–OA14 overlap findings and CW01–CW10 club workflows, including source archive, family UX and tenant multi-offer billing, dependencies, acceptance criteria and release evidence](SCE-20270101-REVIEW-REGISTER.md). This register is the durable handoff for the autonomous development cycle: finish and verify the 14 overlaps before the ten ordered workflows below; no item is accepted purely from candidate code, an earlier green run or a prototype. Preserve the separate 82-CR ledger and #1279. Follow exact-head gates and record each item's disposition and evidence. The original HTML reports, interactive family study and PDF are versioned under [reviews/2027-01-01](reviews/2027-01-01).

[Consolidated interactive CR001–077 status, dependencies and next work](SCE-CHANGE-REQUEST-REGISTER.md). Existing broader product requests below remain authoritative for their separate scope.

## 1 January 2027 · Club workflows following #1284

Requested in full. All ten are pending implementation and acceptance. Complete overlap reconciliation first. Review staff #1281 and volunteer #1282 before extending their models. Keep family and match-day entry points in the existing dashboard and mobile navigation. Reuse calendar, tasks, identity, finance and document controls.

Use isolated tenant fixtures, web and native permission checks, versioned UI targets, desktop and phone acceptance and measured performance before STAGE. Record evidence per workflow. Open decisions include pilot team selection, local expense policies, credential validity rules and any official J+S format. No live communication, transfers, automatic penalties, official filing or PROD changes.

### 1. Familienbereich

[Isolated offer calculation foundation and acceptance handoff (1 January 2027)](SCE-FAMILY-OFFER-FOUNDATION-20270101.md). The calculation is implemented and unit-exercised, while integration and release remain pending; #1284/CR084 retain priority.

A parent with two children sees both schedules, conflicting start times, missing responses and outstanding forms. Every action names the child. Only the actual payer can see an invoice.

Reuse guardian relationships, consent authority, household pricing, calendar and participation. Imported family links are navigation hints only. Recheck each right on every action.

Pilot — Start with next seven days and missing responses for two junior teams. Test split households, revoked authority and an adult acting in two roles.

Measure — Share of responses before deadline, follow-up messages per event, unauthorised disclosures (must stay zero).

### 2. Spieltag & Einsatzbereitschaft

On Thursday, show the weekend fixtures that still lack a pitch, referee, coach, kit, travel plan or minimum squad. Each exception has an owner and a deadline.

Read match squads, facility allocations, staff, responses and equipment. Create one linked task per unresolved issue and close it when the source changes. Never treat missing data as confirmed.

Pilot — Start with home fixtures, missing pitch and staff cover. Add referee acceptance and substitution later.

Measure — Unresolved issues at T−24h and calls made on match day.

### 3. Probetraining bis Eintritt

A coach offers two actual training dates from the waiting list. A guardian chooses one. After attendance the coach records a decision, and the office converts the same record or releases the place.

Use registration, waiting list, trial audiences and training sessions. Guard against duplicate people and two offers consuming one place. Keep a clear path back to the queue.

Pilot — Pilot with one age group and one available place. Include a no-show and an expired offer.

Measure — Median days to first session, trials awaiting a decision and unfilled places.

### 4. Spesen & Entschädigungen

Photograph a receipt, pick the team or event, submit the amount, route it for approval and show reimbursement status. Add mileage or agreed flat fees later.

Reuse finance parties, cost centres, existing approvals, document controls and bank matching. Do not create a second ledger. Prevent self-approval, duplicate claims and duplicate payment.

Pilot — One team submits travel and equipment expenses. Finance reconciles against an existing payment. No automatic transfers.

Measure — Days to reimbursement, returned claims and duplicate submissions caught.

### 5. Platzsperren & Ersatzplanung

Close one pitch for an evening. Preview affected activities, available alternatives and all groups that need an update. Confirm moves together.

Extend the weekly planner and move-request workflow. Preserve published schedules until confirmed. Recheck collisions at commit time and send one change notice per affected group.

Pilot — Test one closure affecting two teams and a shared changing room, including rollback before publication.

Measure — Minutes to replan, unresolved conflicts and duplicate messages.

### 6. Trainingsinhalte & Entwicklung

A coach builds a session from timed drills, age range, equipment and coaching points. Clone it next week and record a short observation against an existing development criterion.

Scheduling, attendance and assessments already exist. Keep private assessment notes out of shared drill templates.

Pilot — Start with ten club-owned exercises, a 75-minute session and a mobile pitch-side view.

Measure — Weekly reuse by coaches and preparation time per session.

### 7. Saisonwechsel & Verlängerung

Ask each household whether players are returning. Show undecided members, missing coach coverage, team capacity and fee exceptions before activating the new season.

Build on the season planner, team rosters, tariffs and membership end dates. Preview changes and keep prior season records intact.

Pilot — Preview one junior age transition. Do not generate invoices until membership and debtor are confirmed.

Measure — Unknown renewals, manual corrections after rollover and late fee changes.

### 8. J+S Nachweisprüfung

Show missing attendance records, sessions without a named leader and expiring credentials. Let the coordinator review exceptions and export a traceable list.

Reuse attendance, staff credentials and session dates. Confirm current official requirements and export formats separately before promising eligibility, funding or submission.

Pilot — First run a completeness review for one course. No automatic government reporting.

Measure — Gaps caught before reporting and hours spent reconciling attendance.

### 9. Helferstunden & Ersatzbörse

When a volunteer withdraws, reopen the place and offer it to eligible replacements. After the event verify hours actually worked and make corrections visible.

Extend team requests and #1282. Separate a promise from attendance. A guardian responding for a child is not necessarily the person doing the work.

Pilot — Pilot at one tournament, with a coordinator recording check-in and swaps. Avoid automatic penalties.

Measure — Vacant slots at T−24h, replacements filled and verified hours.

### 10. Sponsoring-Leistungsnachweis

Turn each promised sponsor benefit into a due date, owner and evidence link. Produce a season summary before the renewal conversation.

Extend SponsorEngagement, existing linked tasks, contracts and media. Require explicit approval for recipient-visible material.

Pilot — Track three commitments for one sponsor, such as banners, a match day and an approved post.

Measure — Benefits delivered on time and effort to prepare a renewal review.

## 27 December 2026 · Teams and organisation change requests

See the [interactive change register](SCE-INTERACTIVE-CR-20261227.md) for CR001–044, exact draft evidence and remaining acceptance. Bulk season rollover now starts new team seasons with Website and Infoboard off. Review the source season, primary organisation assignment and carry-over of sporting options next. Exercise effective channel rules separately before release.

## Family contributions · Finance draft #1162

Review mixed adult and child discounts independently of grouping. Preview only. Verify separate payer cases, durable seasonal settings, membership dates, cross-tenant denial, QR rendering, duplicate races and responsive performance before release. No grants or migration requested.

## 23 December 2026 — Shared communication engine and contextual sponsor inbox (draft #1116)

Replace module-specific mailbox implementations incrementally; retain PlatformCommunication dispatch/snapshot semantics, Communication Center canonical conversation/history, shared attachment transport and existing tenant preference safeguards. Sponsor profile now reads an explicitly linked bounded history (separate inbox + sponsor gates) and common message cards. Reading does not mark mail read. Send controls remain unavailable: verified single-recipient parent matching, fresh explicit recipient selection and provider identity reconciliation are prototypes, not live dispatch. Verify trusted mailbox sender authentication, mailbox-scoped uniqueness migration, complete selection/consent/purpose resolution, idempotent drafts/transport/archive policy, reply and attachment security, actual signed-in preview/roles and independent performance gate before enabling sending. No real emails, permission grant, invoice or business mutation. See [communication audit and evidence](../communication/SCE-COMM-21-UNIFIED-ENGINE-2026-12-23.md).

## 23 December 2026 — Sponsor detail preview migration compatibility

Signed-in Preview UAT on revision `791b2750` returned Prisma P2022 for missing `SponsorOrganisation.infoboardVisible` (runtime digest `3736381997`). Preserve tenant-scoped profile access during rollout: retry only the two exact missing publication columns, mark publication controls unavailable, keep prior date/event Infoboard approval rules, fail closed on website projection and reject new channel writes with 503 until the schema is ready. No runtime migration or live data changes. The additive migration and guarded STAGE procedure remain mandatory before publication acceptance/promotion. Verify exact candidate CI and authenticated profile access. 

## 23 December 2026 — Premium Copper White rollout

Pilot Sponsoring directory/detail with gentle reusable gradient tokens, scaled typography, compact status and metadata, section jump links, optional note disclosure, and no persistent logo format helper (upload validation stays intact). Shared SectionCard header opts into the gradient only inside a premium workspace. No permission or billing changes. Review synthetic and signed-in previews before expanding; prioritise people, registration, staff, finance, tasks, calendar, communication, administration and remaining route inventory. Keep sponsor external communication a separate security-reviewed slice: reuse Warteliste threads and attachment pipeline with explicit tenant-scoped sponsor recipient choices and send authorization. No live emails or invoices in development.

## 23 December 2026 — Sponsor billing basis and publication controls

Allow one-time engagements with a tenant-scoped contract or eligible event, independently of publication; annual manual/automatic modes still require an ongoing finite contract. Contract end is read-only; event-only engagements generate one period. Add sponsor-level channel switches with explicit independent Infoboard/website approval, atomic audit and archive suppression. Nullable Infoboard approval preserves existing event/date restrictions until explicitly overridden; website defaults off. Public-safe website projection prepared, external website consumer/synchronization is a separate rollout, no existing site data changed. Additive schema migration and preview verification only.

Next recommendation: reuse the tenant's finance invoice product catalog (not platform subscription BillingProduct) for sponsor line-item suggestions. Product labels and default prices are editable catalog records; override the invoice-specific price without editing the catalog, snapshot product ID/description/price at preparation and never recalculate issued invoices. Finance retains final approval, explicit sends and manual payment process. Separate work item; no platform transaction fee.

## 23 December 2026 — Sponsor lifecycle

Expose the existing editable name at the profile header; use the existing inactive state as a reversible archive. Default the directory to active sponsors and offer explicit archive and all filters. Existing sponsoring managers can archive/restore; only actual tenant or platform admins can permanently delete, after archive and exact-name confirmation, and only without linked contacts, contracts, engagements, financial or communication records. No additional role, data migration, invoice eligibility expansion or live mutation. Audit lifecycle operations atomically and recheck active status during invoice issuance. CI and signed-in preview gates apply.

## 24 December 2026 — Person profile privacy mail receipt (status only)

Owner approved releasing the confirmed status and Swiss timestamp using existing provider handoff records only. Preserve existing people and media-consent view gates; no recipient address displayed, captured, inferred, or decrypted. Unconfirmed and unavailable evidence remain distinct. No schema migration, outbox or provider behavior changes, retention decisions, role or contact changes, or new sends. Recipient evidence remains deferred until an owner-approved retention/hold/purge policy and verification. Two bounded tenant/subject-scoped reads concurrent with profile metadata; signed-in responsive and performance review before release.

## 23 December 2026 — Operational Sponsoring access for VL

Owner explicitly requested that all FC Allschwil VL members can work in Sponsoring, not only view it. Production #1106 `14c0c8a` deployed; existing board role received only the additive `sponsoring.manage` grant and both switches were verified after reload. Four active assignments; inactive membership unchanged. Future VL invite preset and tenant-local role diagnostic add the corresponding operational grant. Do not automatically grant other tenants, expand finance/administration/sending authority or change live data. Verify actual user-context navigation separately; signed-in role preview transition did not complete in the test session. No separate code release authorized yet.

## 22 December 2026 — Accepted CSV snapshot is authoritative; ClubCorner removed as release dependency

Owner explicitly accepted the previously supplied CSV pair as the authoritative membership/contact snapshot and removed the requirement for fresh ClubCorner exports or external ClubCorner revalidation for the consent release. ClubCorner remains an optional import adapter, not an operational dependency after ingestion. New files are only required for actual membership/contact updates or a separately authorized import. This supersedes the earlier 14 December historical-only/fresh-pair release requirement. Preserve source provenance and original accepted bytes securely; no new import, export, deletion, contact rewrite or live delivery is authorized.

Continue internal SCE import integrity, exact tenant/subject/contact binding, duplicate/replay handling and recipient eligibility checks. Individual unresolved, missing, conflicting or ambiguous contacts remain held for explicit correction/review; an accepted CSV does not prove authority or media consent. The Clubcorner import verification CI workflow remains an internal regression suite, not a requirement for a fresh source connection. No waiver of recipient safety or policy checks.

PR #1085 exact head `8af8958a03cc90f8efb3f778ec0c7dae1e000cf3`: all four workflows and Vercel Preview green, 38/38 Vitest files and 224/224 tests. Synthetic responsive lab at 11 CSS widths 320–5120 px passed; click-to-focus + two animation frames 28–66 ms (median 35 ms, lab only). Signed-in isolated acceptance and independent end-to-end score ≥9.5/10 remain release gates; browser origin review timed out. Provider conditionally approved subject to privacy/DPA, actual minimal-access/bounce/retention decisions remain pending. No merge/promote before the release gates; both approved test emails only after clearance. Member distribution, reminders and scheduled sends remain disabled.

## 22 December 2026 — Consent provider retention and bounce verification (approval pending)

Review of published provider retention and key scopes identified a delivery-evidence expiry constraint and no documented dedicated read-only API key scope. Provider original/latest record unavailable must remain UNKNOWN; a newer delivery is not evidence of the original. Added eight explicit 404/410 regression cases to the existing provider adapter suite (25/25 local Node 24.24 tests passed, synthetic fetch only). No runtime code, database, provider, live configuration, distribution or emails changed. Documented approval and count-only retention rehearsal requirements in [release readiness](../integrations/SCE-CONSENT-RELEASE-READINESS.md). Keep #1085's exact release hold and member distribution/reminders disabled. Current provider plan, approved scope/DPA, data-class retention owner and periods, actual provider contract and independent measured acceptance are still pending. No performance score claimed. Owner conditionally approved Resend in principle, subject to privacy/DPA review and no broader key; [count-only retention proposal](../integrations/SCE-CONSENT-RETENTION-PROPOSAL.md) for review only, no purge or new collection. The 14 December CSV pair is authoritative under the subsequent owner decision; fresh exports are not a software-release dependency.

## 23 December 2026 — Sponsor event labels

Add reusable multi-value label pills, search/filter, and creation and editing on existing sponsor profiles. Keep category, engagements, contracts and billing independent. Migrate only explicit website-reconciliation note lines, retaining notes and existing records. The tenant-local label vocabulary is derived from assigned labels; a new label can be created as part of a sponsor assignment. Baseline `14c0c8a55d66d8d4bd6be206da3a5c39aedc2c1f`; signed-in live list confirmed 40 after an owner-authorized directory reconciliation; 16 missing official cup logos added, all 40 have a logo. Exact classifications: 24 club, 11 MFC, 12 BGV, with overlapping labels. Verified label normalization, case-insensitive reuse, empty deletion and input bounds in local Node assertions. Preview candidate only. Budgets: filter feedback ≤100ms, LCP ≤2.5s, no added per-row requests, one tenant-filtered vocabulary read on the editor, 320/390/1440/3440px layout. CI, isolated schema migration, signed-in preview and performance measurements pending; no release score claimed.

## 23 December 2026 — Invoice recipients and release panel regression coverage

PR #1103 remains gated on signed-in preview review. Add independent Chromium tests for invoice recipient selection and approved/discovered player lists at eight viewport widths. Keep the real components, fixture-only records, read-only filters and locally mocked release data. Add a disposable PostgreSQL recipient test for membership eligibility, team metadata, CSV category labels and tenant scope; update legacy fixture columns. Retain synthetic screenshots in CI only. No live records, billing actions or dispatches. Before merging, check the current preview with an authorized session and run the signed-in verification separately.

## 23 December 2026 — Cross-team player releases

PR #1103 adds a 12-row view, name and team search, and action filters for discovery and approved assignments. Keep each request, withdrawal and assignment individual. Preserve version checks and the distinction between eligibility and a release. Use the tenant-scoped discovery batch for both event types. Confirm photo availability, actual query timing and signed-in navigation in an isolated preview.

## 23 December 2026 — Match and tournament squads

PR #1103 adds name and exact shirt number search, availability and conflict filters, separate page and all-match selection, and explicit review of additions or removals. Keep individual handling for external assignments. Reload on event changes, clear denied data and discard drafts after version conflicts. Verify both event types, read-only roles and permission changes in an isolated signed-in preview.

## 23 December 2026 — Season rosters and release planning

PR #1103 pages player and trainer rosters, supports exact shirt number and year queries, and separates selection of the current page from all matching current players. Filtered-out selections must be revealed before planning. A changed team, season or management scope starts a new draft. Confirm with synthetic readers and managers on Preview. Keep review and creation checks independent.

## 23 December 2026 — Campaign and template audience selection

PR #1103 separates sponsor organisations from direct contacts, labels primary contacts and keeps saved template contacts read-only. Bulk actions cover editable matches across loaded pages. The existing organisation query cap and server-side audience rules remain in place. Confirm the scope wording and preview counts with synthetic sponsor roles before release.

## 23 December 2026 — Meeting, task and sponsorship pickers

PR #1103 adds searchable pages of selected people. The removal count covers editable matches across pages. Task searches use the existing authorised person cursor and locally exclude selected and locked accounts. Organisation selection loads only for that visibility scope. The same grant field stays available during loading. Check end-of-list keyboard focus, mobile overlays and saved forms with synthetic users in a signed-in preview.

## 23 December 2026 — Shared selector safety

PR #1103 keeps disabled, already committed and out-of-scope results out of pending choices. The picker distinguishes loaded choices from those outside the current search, supports clearing hidden choices only and explains disabled rows. A single character shows the minimum search length. Verify keyboard, touch, failed retries and restricted roles in a signed-in preview before release.

## 23 December 2026 — Event audiences and programme filters

PR #1103 adds searchable pages of selected entries. Filtered removal affects editable matches across pages and keeps locked IDs. Mixed audiences show the target kind and commit readable labels in the same update as IDs. The auto-saving validator pool only allows individual removals. Verify long labels, touch, keyboard and read-only states in an isolated preview.

## 23 December 2026 — Team rollover

PR #1103 adds team search, selection review and a filter for teams without prior organisational assignments. All active candidates remain preselected. Selection actions cover all matches across pages and preserve other choices. Reveal hidden selections before confirming. Failed reloads clear candidates and allow retry. Verify keyboard navigation and touch in an isolated preview.

## 23 December 2026 — Existing invoice review

PR #1103 lets staff choose displayed rows or all matches when preparing a dispatch or reminder selection. Presets replace the selection with undo. The review is searchable and paginated, and confirmation requires an unchanged selection and a cleared review search. Payment and void stay single-record operations. Verify long names, short phone windows and authenticated tenant switching before release. No financial action is required for acceptance.

## 23 December 2026 — Inbox selection

PR #1103 scopes bulk actions to loaded conversations and the existing server limit. Preserve manual choices, handle overlapping pages and show the number updated. Keep all existing tenant and mailbox permissions. Verify signed-in search, folder switches, partial responses and short mobile windows on Preview before release.

## 23 December 2026 — Large lists and recipient selection

PR #1103 adds separate page and filtered selection, preserves hidden draft recipients and restores invoice mode on undo. Keep current membership eligibility, existing permission checks and the 1,000 recipient limit. Shared people, task and organisation pickers cancel replaced requests and expose keyboard focus. Player release drafts show the collapsed eligible count and allow clearing only editable entries for the current team. Pending signed-in Preview checks and device coverage are listed in the page quality roadmap.

## 22 December 2026 — Person header metadata

Show explicit gender, current functions and linked teams, active membership categories and earliest recorded current start year. Missing team warning only for managers viewing active players or coaches with no team. Keep sensitive domain alerts off this shared surface. Reuse existing reads, zero extra queries and no team prefetch. Synthetic isolated React header fragment checked with Chrome and Tailwind at phone and desktop widths. Signed-in full page, navigation, comparative timings and scores remain unverified. Target LCP ≤ 2.5s, INP ≤ 200ms, CLS ≤ 0.1.

## 22 December 2026 — People profile overview and internal collaboration

Owner requests richer Übersicht (including explicitly supplied gender) and internal @mentions. Nullable gender field, optional generic CSV mapping and manual editing, no inference from names, salutation or team, no rewriting of existing imported records. Summary surfaces identity/contact (permission-gated), membership and assignments; internal comments reuse the communication framework with a staff-only PERSON anchor, same-tenant active accounts plus people.view and people.manage; email/inbound paths explicitly deny PERSON, mention notification is in-app only and has no comment excerpt or profile name. Bounded recent history (50 + one cursor) and mention candidates, no invitation, consent, role or distribution changes.
Baseline: `60b0633de8e61925a5a66fe9d45449bff35644fa`. Target ≤1 s useful tab and API completion, ≤100 ms input feedback, 50 comments/read (plus one cursor), bounded candidate lookup. Pending exact-head CI, controlled additive STAGE migration with guarded runner, signed-in visual review and synthetic create/edit/mention validation; responsive and comparative performance scores unverified.

## 22 December 2026 — CI correction for split member/parent consent (D05 / D29 / D30)

Exact revision `b042d371b1cc49108a1c06225df6b8502c7892e0`: Vercel Preview and three governance workflows passed. Clubcorner import verification reported 222/224 Vitest tests passing; two test assertions were outdated: a secure-mail test rejected every image, including the new trusted SCE wordmark, while the editor test matched both the textarea and visible preview. Tighten the image assertion to exactly one same-origin static platform logo and reject injected markup or unauthorized remote images; scope the team-photo assertion to the visible member or parent preview, testing both. No runtime code, authorization, policy, data, provider or sending configuration changes in this correction.

The exact revision's independent CI runner passed the responsive synthetic flow at all 11 widths (320–5120 CSS px), with click-to-focus plus two animation frames 29–51 ms (median 38 ms; lab/single observation per width, not field INP). Re-run on the corrected revision. Signed-in hosted acceptance, baseline/candidate full-path metrics (including backend/database and resource efficiency), and score ≥9.5/10 remain unverified. Keep member distribution and scheduled/reminder sends disabled; no production promotion or test email before release gates.

## 22 December 2026 — Invitation-bound audiences, team-photo proposal and compact email branding (D05 / D29 / D30)

Follow-up to #1085 at `bba22d5ab143b0d04f90067e4b4df430dc8e868e`. Verified invitation subject/responder IDs now determine SELF vs GUARDIAN; public and synthetic forms do not offer the other role. Each retains explicit authority, objection, privacy and intent inputs, and the existing server verification. The synthetic admin preview allows separate Member and Parent journeys with reset on switching. Both email variants use the official SCE wordmark at 116×22 px, a same-origin static image (alt fallback, no invite token or tracking). FC Allschwil only: prospective, unsaved team-photo wording covers no response, refusal and withdrawal, effective face anonymisation and non-publication if still identifiable. Existing approved versions and sealed receipts are not changed; the replacement version needs separate approval. No automatic photo transformation is implemented.

Local Node 24.24 exact candidate modules: 5 template + 29 mailbox regression tests passed; 9 email markup assertions passed. Synthetic 1,000 warm mail renders per variant (100 warmups) baseline p95 0.0451 ms / 1,815 bytes, candidate 0.0070 ms / 1,990 bytes; provisional pure render budget p95 1 ms (not a network/browser/provider or independent performance score). Official existing image is an additional static asset fetch when remote images are enabled. Full exact-head CI and signed-in responsive acceptance (mobile and desktop), both approved test emails, and independent score ≥9.5/10 remain release gates. No member distribution, scheduled sends, reminder activation, provider, DB or retention changes; no live member data. ClubCorner reconciliation awaits new paired exports.

## 22 December 2026 — Consent introduction audience continuity (D05 / D29 / D30)

Follow-up to merged #1084 at `cac71296ff48079cc845d262228ff086474152da`. Member test mail previously opened the parent-only demo; the shared preview kept the child's sample identity and rejected an otherwise valid self-declaration. Both test mails now link to the identical signed-in preview route with audience-specific fictional anchors. Subject and responder remain consistent through code, authority and media choices, with the same declaration and choice components. An objection or mismatched basis stays in simulated review. No real invitation, member record or decision is created; no live campaign, scheduler, permissions, database, environment or provider configuration changed.

Local Node 24.24: 26 assertions passed against the pure candidate modules, including both anchors, identity bindings, mismatched authority, objection, unconfirmed authority/intent and rendered test CTA. Candidate-only 1,000 warm synthetic calculations (50 warmups, alternating audiences, one sample identity per calculation, no browser/database/network/provider) p95 0.033 ms, worst 1.871 ms; provisional pure-render p95 budget 1 ms. Full Vitest, exact-head CI, protected Preview and comparative responsive performance remain unverified. No 9.5/10 score assigned.

Open: signed-in test email to the approved login address, one member and one parent; verify actual received content and both demo journeys. Browser authority unavailable after one retry. Keep member distribution, scheduled sends and automatic reminders disabled. Further gates: signed-in staff and campaign acceptance, 72 contact exceptions / 22 unresolved player-pass matches (reconcile against current source; prior counts only), additional-address authority approval, provider/retention/wording and independent performance clearance. Explicit approval required for release and any live member operation.

## 21 December 2026 — People access · account support

Expanded rows distinguish login recovery, club contact changes, club roles, scope and effective permissions. The existing public recovery endpoint accepts the displayed login email after confirmation. UI eligibility is not a new server authorization policy. Password setting remains platform-only and changes to login email remain member verified. No change to account or membership policies.

Local scoped TypeScript passed. Intercepted Chromium checks covered restricted, pending, disabled, successful and throttled recovery plus cancellation. No mail was sent. Synthetic 5,000-account scope test eliminated 5,000 false positives for mixed roles, p95 8 ms for filtering alone. Verify signed-in workflows, protected identities, mail delivery and audit trail on an isolated tenant before release.

## 21 December 2026 — Administration review

Roles, seasons, facilities and people access. Constrain wide layouts, add searchable review filters, preserve season context and isolate assignment-level role and scope matches. Existing permission checks and mutation paths remain authoritative.

Local candidate against STAGE 9ec046ad. Three review unit tests and scoped TypeScript passed. Chromium with small synthetic records and stubbed child components exercised four workflows at 390, 1440 and 2560 CSS pixels in 171–206 ms per scripted sequence. Lab only. Target below 300 ms per interaction. Authenticated layouts, representative volumes, comparative timings and release acceptance remain open. No live changes.

## 21 December 2026 — Infoboard 3.0 · Guided launch

First-board presets use tenant branding and persist clock/date choices. Drafts open the designer. Gerät reviews current schedule availability and host ownership before explicit activation. QR opens the public URL only and does not attest device health. Local Chromium checks with simulated API at 320/390/900/1240px covered custom title retention, draft settings, mismatched host, confirmation and QR generation. Pending isolated tenant verification, true device monitoring and physical readability. No migrations or live data changes.

## 21 December 2026 — Infoboard 3.0 · First board

Empty clubs with management permission start with a tenant-branded example, editable heading and theme. The new flow creates a DRAFT in one insert. Example events never enter the request. Existing boards retain their workflow. Local Chromium component checks with mocked API passed at 320, 390, 900 and 1440px for example selection, width and draft request. Verify activation and actual kiosk typography with an isolated tenant before rollout. Custom boards still use the existing detail editor.

## 21 December 2026 — Infoboard 3.0 · Studio foundation

Request: consolidate both club displays, simulation and editing into one workspace. Dedicated branch feature/infoboard-engine-v3 from STAGE 9ec046ad. No database migration, kiosk URL change or production release.

- Shared server workspace for management and preview. Pair existing screen-1 and active Anlageplan screen-2 at one tenant-local time. Retain the authenticated preview frame and canonical kiosk presentation loaders. Existing management covers other boards.
- Local Chromium component smoke with synthetic frames, not a deployed or physical display check. 390 / 1440 / 2560 widths, no document overflow. Pair to single, time shift, editor permission and manager return tested. First +15 click through iframe URL change 457 / 83 / 199 ms including automation. Target cached interactions under 300 ms. Mobile needs more samples. Previous UI cannot show the pair at once. Field performance, concurrent reads and manual UX score unverified.
- Next: durable drafts, conflict-aware publication and rollback, integrated map inspector, coordinated assignment pages, active device confirmation and real 55-inch testing. Validate live and simulated clock, 0/1/6/12/30/100 rows, protected roles, two tenants and stale feeds. Separate approval for release.
## 21 December 2026 — Copper White review

Review all SCE routes against the Finance reference. Sponsor detail baseline 6/10 from desktop screenshot. Signed-in structure checked separately. Prioritise saved status, contacts and contracts above editing. Draft #1077 tracks 308 pages in COPPER-WHITE-COVERAGE.md. Synthetic phone and desktop screenshots revealed a shared header gap and a broken sponsor category. Check the fixes in Chromium and follow up with signed-in comparisons, longer tournament schedules and field performance. No release approved for this redesign.

## 20 December 2026 — Combined synthetic acceptance and live-runtime boundary

Draft #1061 integration baseline `b0be0e93bb92cfbf5964acc7a65a532da1f9d2e3`: all four exact-head CI workflows passed, including 429 native import/planning checks, 205 Vitest tests, 50 composed PostgreSQL checks, additive migration and immutability checks. Receipt download in simulated CI Chromium: 15 observations across 320–5120 CSS px, 25–55 ms, median 40 ms, all below the 300 ms budget. Not hosted or field evidence.

The new live runtime guard requires exact NODE_ENV=production as well as VERCEL_ENV=production, and the same canonical tenant identifier as public receipt verification. The exact combined baseline accepted a missing NODE_ENV; the new regression fails before the change and passes after. 23 related synthetic Node 24.24.0 checks passed (live runtime, invitation runtime, public registry/configuration, synthetic campaign). One generated synthetic tenant, 20 warmups and 200 interleaved valid evaluations per revision locally, no network/DB: baseline median/p75/p95/worst 0.160/0.226/1.478/3.830 ms; candidate 0.158/0.189/0.432/3.640 ms. Service-only budget <5 ms p95, provisional; no final 9.5/10 score.

Next: clear CI on updated integration head, continue independent additional-address authority and retention acceptance, keep held identities unresolved. No release, production, live imports or sending. Prior revoked access stays revoked.

## 20 December 2026 — Exact current-source mailbox route prerequisite

Draft #1054 now has a server-side-only prerequisite for an additional reviewed contact route. It rechecks the latest complete Clubcorner graph in the caller's repeatable-read or serializable transaction, requires active subject and responder records, requires the responder's canonical SCE email to equal the exact reviewed source mailbox, and binds tenant, subject, responder, source review and exact approved `CLUB_MEDIA` wording with the existing keyed consent recipient hash. Shared inboxes retain separate subject-bound route signatures. The binding contains no raw address.

This prerequisite creates no guardian relationship, authority, invitation, challenge, decision, delivery or persistent route and is not wired into campaign preparation. It adds no secret or environment variable. The remaining P0 route still needs a deliberately stored recipient route, exact-mailbox challenge issuance and response, declaration and authority evidence, current-source revalidation, campaign audit and receipt/retry acceptance. Unresolved or changed identities remain held.

## 20 December 2026 — Offline contact coverage before import

The offline checker preserves the exact consent-delivery mailbox local part, including Unicode composition, and flags canonically equivalent variants for review instead of merging them. A synthetic CLI happy path parses both files and proves the JSON output contains counts only. No raw address or identity leaves the process.

The source-only report separately counts subjects with a valid mailbox that would change under the version-one archive's NFC normalization, their distinct affected subject/address pairs, and all known pairs on those subjects. This includes single unpaired decomposed destinations and matched player contacts; no mailbox is folded or silently substituted. This is a source reconciliation hint for the #1054 contacts-only holds, not an authorization/complete import decision; other holds can still apply.

Run the aggregate source check in docs/integrations/SCE-CONSENT-SOURCE-COVERAGE.md on fresh exports before acceptance. Resolve unmatched identities, absent age-relevant contacts, shared mailboxes and local-part casing variants against the source. No assignment, eligibility or authority is inferred. Provider verification, approved policies, retention ownership, signed-in acceptance and release decisions remain independent.

## 20 December 2026 — Copper White across SCE before invitations

Apply the approved white, slate and copper palette to sign-in, recovery, shared controls, modules and public consent pages. Preserve club artwork, semantic status colours and chart distinctions. The 735a724e Preview review covered a synthetic operator. The communication and website canvases now use the app background. A first visit to empty campaign or announcement lists no longer creates a conversation. Retest both lists on a fresh tenant, verify the remaining roles on mobile and clear the performance gates in the page quality roadmap before release. No live imports or messages.

## 19 December 2026 — Copper White

The owner chose a neutral workspace for clubs across sports. Replace the Alpine Blue concept with white surfaces, slate typography and copper actions. Keep tenant colours and logos intact. The shared dashboard has no stadium or pitch artwork. See the page quality roadmap for desktop, phone and logo checks. Signed-in Preview and release approval remain separate.

## 18 December 2026 — Person roles and guardian email

Show each active role once in the people directory. Distinguish roles declared in the Clubcorner export from confirmed assignments, including when a team is unresolved. Suggest the corresponding legal representative email in an explicitly created contact draft. Staff verify the name and address and can reuse the draft for siblings. Leave ambiguous addresses for review. Existing contacts, permissions, consent and delivery remain unchanged.

Local synthetic component checks and responsive measurements are recorded in the page quality roadmap. Verify the full signed-in directory, import review and performance on an isolated Preview before release.

## 20 December 2026 — People and contact details first

The club manages people and teams in SCE. Import the known directory and contact data independently of assignments. Preserve private, business and parent addresses and matched player contact variants. Keep unclear identities and unmatched registrations for review. The contacts option creates no guardian relationships, memberships, team assignments, staff access, consent records or deliveries. Detailed team review uses active SCE seasons without federation configuration.

Contacts-only review counts private, work and parent addresses in both files for included people. It lists counts only. The same mailbox counts once per person across repeated tournament rows. Shared mailboxes do not merge subjects or grant authority. Held identities and unmatched registrations are outside these counts. Retest the summary in a signed-in synthetic review. Contacts-only review also holds malformed addresses that pass the broad archival email pattern but fail consent recipient validation. Complete the held contact review before any mailing.

The version-one contact archive NFC-normalizes text. If an address from either original export would change its exact consent-delivery identity under that normalization, hold the affected subject in contacts-only review instead of counting or storing a substituted destination. Keep other subjects independent, preserve existing archives and require corrected/verified original source evidence or a separately reviewed exact-address archival format. No address is inferred from a canonically equivalent variant. The offline checker intentionally reports such variants separately.

The next campaign must cover each distinct address per person while tracking one decision per person. Shared inboxes must preserve separate subjects. Keep the existing confirmation, authority, withdrawal and delivery checks in effect. The current responder-specific outbox cannot deliver to additional contact addresses yet. Verify this separately on synthetic data before authorizing any batch. Hold competing responder identities when they share a mailbox for the same subject; do not arbitrarily assign one or prepare duplicate mail. Preserve separate subjects sharing a mailbox. Check the same invariant at campaign preparation and when reviewing old queues. Batch pending queue authority holds and exact tenant/guardian pairs before reading invitation envelopes. Do not load review data for terminal deliveries. Keep the individual handoff rechecks and reminder eligibility intact.

## 20 December 2026 — Kinderfussball tournament groups and contact drafts

For the reviewed F2 squad, F2a, F2b and any F2c are SFV tournament groups sharing a roster. Preserve each source ID and label for review. Point the confirmed groups to the same team season and count each matched player once. Keep unknown groups unresolved. Other clubs and competitions may use suffixes differently.

Signed-in isolated Preview at 4117bfe3 with four artificial people verified independent coach choices, league labels, suppressed conflicting parent hints and the second contact suggestion. Incomplete drafts blocked review. The temporary operator and database role were removed. Follow-up in #1051 replaces the raw draft key fragment with the same person ID and contact number used in the draft editor. Local Windows tests exercise 14 players across 42 tournament rows and both empty and named contact drafts. Recheck the new label on narrow and wide screens before release. Final interaction and performance scores remain unverified. No live import or sending.

## 19 December 2026 — Individual coach and parent review

The role and parent email change shipped in #1050. Review multiple trainers individually because the source flag cannot distinguish a coach from an assistant. Keep unresolved choices open. Distinguish unmatched team labels by league and allow review when only the league is present. Show a consistent source name on a new parent draft without parsing it into names, linking a person, creating an account or inferring consent. Keep mailing and further production imports gated separately. Verify mixed roles, league-only teams and guardian hints on an isolated signed-in Preview before the next release.

## Directory after separate player and staff imports — 18 December 2026

The signed-in fictional batches and replay checks passed on e623d971. A directory defect hid both kinds of team assignment from filters. The correction passed local query and rendering checks. Before release, verify the corrected Preview shows 123 assigned people, 104 players, 28 staff and nine dual roles with no duplicate team tags. Confirm private defaults and complete the performance checks in the page quality roadmap. This fixture created no club memberships. Real trainer and assistant classifications, production migration review, live import and outbound delivery remain separate gates.

## Separate player and staff batches — 18 December 2026

Exercise the original pair of synthetic files through the tenant snapshot, active selection, then staff selection. A dual-role person stays on hold until both assignments are resolved. A removed team link invalidates confirmation. Replaying either batch must preserve the other batch and all private defaults. Keep live source and destination checks private. Hosted staff acceptance, release authorization, live import and sending remain separate decisions.

## Reviewed import selection — 18 December 2026

Allow club staff to import a reviewed group from the original paired files without editing either export. When holding unresolved records, offer all people, active people, or staff and officials. A pass alone does not count as an active role. Keep all of a selected person's assignments and checks together. Do not infer identity from a shared name, email or contact relationship. A changed selection requires a fresh review. Keep the approved source pair, tenant comparison, mapping decisions and actual counts private. No live import, delivery, migration or promotion is approved by this change.

## Member and staff rollout and campaign retry acceptance — 18 December 2026

Prioritize reviewed member and staff records while keeping unmatched passes, missing contacts, ambiguous relationships and unassigned roles held. Keep all source-specific evidence private. Never infer club access or a login from a coaching or playing role. Compare against the intended tenant and verify the exact export pair, role and team mappings, reviewed counts, exclusions, source configuration and separate owner approval before any live import. Delivery remains independently gated.

## Receipt download on repeated taps — 18 December 2026

Keep the signed receipt download button stationary while preserving colour and focus feedback. The shared press animation reduced the actionable height below 44 px and delayed repeated taps. Verify the pressed target and performance separately. The 300 ms end-to-end clearance remains open.

## CSV column conflicts and staff acceptance — 18 December 2026

Require an explicit choice when more than one CSV column matches a field, including aliases for the guardian email. Staff can skip optional fields. The signed-in Preview operator recovered and cancelled a mixed campaign without delivery. The restricted fixture had no import or campaign controls. The normal directory still lists basic person emails for people.view. Confirm that scope separately from access to guardian relationships and campaign evidence.

Keep the following release decisions open.

- Obtain approval to reconcile the original two exports privately, resolve exceptions and agree the final source totals.
- Validate the dedicated Clubcorner acceptance database and import staff permissions without weakening the consent Preview binding.
- Confirm the controller, channels, asset-specific restrictions, exact policy versions and approval references. Confirm retention periods for declarations, decisions, receipts, delivery evidence and backups, plus deletion responsibility.
- Verify provider sender and domain, suppression and delivery read access, production key custody and archival verification. Confirm reminder limits before any activation.
- Review device performance, the migration plan, rollback and the exact release SHA with the owner before merge or promotion. See the [quality register](PAGE-QUALITY-ROADMAP.md).

## Public consent link and hosted acceptance — 18 December 2026

Show a loading status while the browser reads the invitation. A valid invitation must never begin with an expired-link warning. Missing and malformed links must still show a private error without a request. Hosted refusal, grant and withdrawal with three independently verified downloads passed on 046d6a09. Keep staff and campaign acceptance, device performance, source reconciliation, operational settings and owner sign-off open. See the [quality register](PAGE-QUALITY-ROADMAP.md).

## Public signed-receipt mailbox binding — 20 December 2026

Follow-up: the atomic submission and replay gate now also requires the exact latest declaration for the verified mailbox session and approved policy wording. A newer same-session declaration (including withdrawn signing intent, which is not a staff-review hold) invalidates the earlier proof before or after receipt storage. No partial decisions or receipts are committed; existing signed receipts remain unchanged. Native regression reproduces the stale-proof bypass and disposable PostgreSQL exercises the actual public route. Added one bounded latest-declaration read per gate; CI and hosted performance are distinct release checks.

Confirmed a synthetic stale-session write race on STAGE d50d605f. A valid earlier declaration proof could survive a changed responder address between verification and atomic choices/receipt write, because the transaction rechecked the proof but not its mailbox. Reuse the existing current session reader inside the write gate before and after new choices, exact replay and receipt storage. Bind proof/declaration to the verified invitation, subject, responder, challenge, verification time and approved policy wording, preserve unresolved authority holds, strict choices and withdrawal-only retired wording. Reject session changes or expiry and roll back all writes. Six new local native checks pass; disposable PostgreSQL public route now injects a changed address before each stale new submit and receipt replay, then verifies exact rollback and original receipt integrity. No migration/credentials/data access or provider call; CI pending. Hosted performance and combined acceptance remain open, as do additional-address routing and approval gates.

## Consent acceptance and import recovery — 18 December 2026

Track refusal, grant, withdrawal after template retirement, replay and fresh browser receipt downloads together. Reject inconsistent stored counts or damaged hold records before returning counts from a committed import. Preserve legacy summaries without a hold manifest. See the [quality register](PAGE-QUALITY-ROADMAP.md) for local evidence. Hosted inbox access, signed-in staff checks and release approval remain open.

## Signed receipt envelope — 18 December 2026

Keep the submission retryable when the download contains unsigned extra fields or an unusable verification key ID. Preserve valid reordered fields and the same request key. See the [quality register](PAGE-QUALITY-ROADMAP.md).

## Refusal and withdrawal conflicts — 18 December 2026

Close stale reviews when the wording retires during a save, the media decision is incomplete, a request key is reused for changed answers or another representative has objected. Preserve the private fallback and allow retries on temporary storage failures. See the [quality register](PAGE-QUALITY-ROADMAP.md) for synthetic evidence and remaining checks.

## Receipt performance measurements — 18 December 2026

Separate browser file readiness from the end of the simulated click and compare 5120 px with and without resizing. Preserve the full elapsed time and existing integrity checks. See the [quality register](PAGE-QUALITY-ROADMAP.md) for observed delays.

## Responsive consent recovery — 18 December 2026

Cover expired links, pending verification, submission failure, retry and withdrawal confirmation across viewport changes. Keep synthetic results separate from protected Preview checks. Timing budget and follow-up are in the [quality register](PAGE-QUALITY-ROADMAP.md).

## Reminder recipient review — 20 December 2026

Require distinct provider IDs for the original and latest reminder. Conflicting records must return to review without requesting delivery. Hold a reminder if the original or latest reminder has copied or blind-copied recipients or the provider does not supply both recipient lists in the expected format. Confirm the response shape and read permissions with the approved provider before activation. See the page quality roadmap for synthetic evidence. The change grants no delivery approval.

## Reminder history and retry accounting — 18 December 2026

Keep the current reminder out of the bounded history query. A confirmed database rollback before handoff must preserve the staff retry and prior attempt budget. Protect a successor's lease and keep failures after handoff uncertain. Synthetic evidence and remaining deployment checks are in the [quality register](PAGE-QUALITY-ROADMAP.md).

## Responsive download performance — 18 December 2026

Measure receipt download time from both the automation request and the first pointer event. Retain the complete elapsed time and check touch size, clipping, repeated downloads and file integrity across screen changes. See the [quality register](PAGE-QUALITY-ROADMAP.md).

## Signed receipt download and offline verification — 18 December 2026

Reject duplicate JSON fields in downloaded receipts and independently supplied key registries. Preserve valid whitespace and escaped Unicode. Check that mobile and desktop downloads preserve the archived synthetic seal without submitting twice. See the [quality register](PAGE-QUALITY-ROADMAP.md) for limits and remaining deployed evidence.

## Import exceptions in identity fields — 18 December 2026

Preview now checks the same identity fields as the import worker. An explicit hold preserves valid people if a name, person ID or matched pass number exceeds the worker limit. Files with references that cannot be preserved in history require correction. Synthetic results and open Preview checks are in the [quality register](PAGE-QUALITY-ROADMAP.md).

## Refusal and withdrawal after access ends — 18 December 2026

Remove the private decision review when an invitation or its verification is no longer valid. Keep the current choices retryable for temporary failures. The [quality register](PAGE-QUALITY-ROADMAP.md) records synthetic coverage and remaining protected Preview checks.

## Responsive consent preview tests — 18 December 2026

Exercise the synthetic consent form with phone taps and desktop keyboard input, option retention after editing, and a long guardian name. Capture widths and review timing in CI with network requests blocked. Protected deployment checks remain separate.

## Import exceptions — 18 December 2026

Flag a person who exceeds the existing per-person limit of 36 assignments or 36 distinct player contact records before confirmation. Only an explicit hold can exclude that person. Keep valid registrations intact and show the specific reason in review and history. Synthetic checks and outstanding signed-in verification are in the [quality register](PAGE-QUALITY-ROADMAP.md).

## Reminder eligibility and retries — 18 December 2026

Require a confirmed provider result and unexpired approval at reminder handoff. A recognized serialization or deadlock abort before handoff keeps a manual retry available without spending a delivery attempt. Synthetic evidence is in the [quality register](PAGE-QUALITY-ROADMAP.md). Protected Preview staff checks remain open.

## Signed receipt downloads — 18 December 2026

Reject a mismatched or damaged receipt before displaying the download. Keep the same request retryable and preserve the signed order of purposes during verification. See the [quality register](PAGE-QUALITY-ROADMAP.md) for synthetic evidence. A fresh protected Preview download still needs verification.

## Rejection and withdrawal — 18 December 2026

Reset a stale refusal when the same verified session switches to withdrawal only. Synthetic transaction and draft checks are recorded in the [quality register](PAGE-QUALITY-ROADMAP.md). Protected Preview interaction checks remain open.

## Import review performance — 18 December 2026

Index guardian drafts once per preview. On 2,000 synthetic members and 500 drafts, local p95 for four simultaneous page plans fell from 483 to 224 ms against df5c1348 with identical results. See the [quality register](PAGE-QUALITY-ROADMAP.md) for conditions. Deployed responsive checks, browser timings and database measurements remain open.

## Import exceptions for shared guardian drafts — 18 December 2026

At a6207a1, a held source could leave another member referencing a draft whose required source slot was absent from the confirmed graph. Explicit holds now follow shared guardian dependencies before pagination. An unrelated member remains eligible. Correcting the source recalculates the dependent holds.

Local Node 24.24.0 with synthetic directory data, a snapshot stub and a simple fixture CSV reader. A reversed 1,000-person dependency chain plus one independent member took a median 218 ms before and 192 ms after across seven preview runs (local target under 300 ms). The candidate held all 1,000 affected records and kept the independent member. Cross-page, cyclic, corrected-source and hold-disabled checks passed. Hosted preview timing and signed-in import acceptance remain open. No real records or live writes.

## Reminder handoff and retry ownership — 18 December 2026

Synthetic tests on 017b3f1 reproduced stale reminder handoff after a contact change, loss of worker ownership and lease expiry. Recheck the renewed invitation and recipient in the final eligibility transaction and confirm ownership after reauthorization. Expired claims restore the prior retry state without consuming an attempt. A changed address or revoked renewed invitation holds the reminder.

Local Node 24.24.0, in-memory transactions and simulated provider only. All 33 outbox and eligibility checks passed, including four new regressions. A single-worker sample of 250 synthetic reminders after 25 warmups measured 0.50 ms baseline and 0.46 ms candidate p95. This excludes database and network latency. The extra indexed invitation lookup needs hosted measurement against the 300 ms API p95 budget. Deployed positive reminder acceptance remains open. No delivery enabled.

## Held-record history and exact import recovery — 15 December 2026

Added a protected 50-row held-reference/reason viewer in completed import history and exact original-request replay recovery before post-import canonical checks. Recovery binds files, choices, actor, tenant, source and confirmation digest, and returns saved counts without another import. Read/search permissions are checked before protected reads. Seventy-one local Clubcorner checks plus 18 native execution checks pass; types/lint pass. New PostgreSQL held-subset replay assertions await CI. No new migration, real-data changes or sending. Operator exception decisions, campaign approval lifecycle/recovery, live setup and deployed measured acceptance remain open. See ../integrations/SCE-CLUBCORNER-HELD-RECOVERY.md.


## Canonical self-contact routing — 15 December 2026

Added explicit verifier-reviewed self-contact routing for canonical members who can answer independently, without country/age or mailbox inference. Exact person/contact/policy bindings, bounded validity, revocation and audit history; UI, preparation, queue/send and reminder rechecks implemented. Forty consent UI/service tests, 32 native queue/outbox/reminder checks, focused types/lint/schema pass locally. Additive migration and new disposable SQL case await CI; not applied to shared databases. Held-source resolution/replay recovery, campaign approval lifecycle, live configuration/key/purge and deployed measured acceptance remain open. Sending remains disabled; no actual routing review/import/mail or release. See ../integrations/SCE-CONSENT-SELF-RECIPIENTS.md.


## Reviewed partial import and durable source holds — 15 December 2026

Added explicit opt-in holding of whole directory records with open review reasons and unmatched player groups. Server-derived source fingerprints/references/reasons participate in confirmation and persist with completed import history; held records create no canonical profiles or assignments. Counts cover the full upload and changes require recheck. Local full Clubcorner tests, native execution checks, focused types and lint pass; new PostgreSQL/deployed acceptance remains pending. Existing 1cc2f438 passed all three workflows. Dedicated hold resolution, changed-subset replay recovery, adult self-recipient mapping, live policy/provider/key/purge configuration and deployed independent quality/performance gates remain open. Live operations remain disabled. See ../integrations/SCE-CLUBCORNER-REVIEWED-HOLDS.md.


## FCA exact-source reconciliation and live-import gap — 15 December 2026

All three c4874417 integration workflows passed, including PostgreSQL. Actual exports parse: 724 directory identities; 609 player rows / 582 pass numbers; 560 passes matched (587 rows), 22 unmatched with no narrow directory candidate. After both files: 680 directory records have usable email, 44 do not (all 44 have active source-role flags); 50 guardian-email records lack a name in the matching slot. No invalid email values or matched-source field conflicts found. These are source counts, not invitation eligibility. Current graph rejects unresolved player groups; reviewed holds/partial execution is not implemented. Two-file execution remains acceptance-only: live execution adapter and distinct source binding are explicit remaining code work. Local workspace disconnected after aggregate audit, blocking record-level review artifacts and further local tests; none created. No real import/send/settings/migration/release. See ../integrations/FCA-SOURCE-RECONCILIATION-20261215.md.

## Consent current-STAGE integration — 15 December 2026

Synchronized STAGE e9817466 into existing feature/clubcorner-consent after 134 commits of drift. Preserved both workstreams' schema/instructions/evidence; regenerated the route inventory. Local checks: 276 native cases, 12 route lifecycle cases, focused types/lint/schema pass. UI suite had 86/87 passing; corrected Node 26 browser-storage test setup and all three affected cases pass on rerun. CI/SQL/Preview pending; deployed interaction and independent quality/performance scores remain Unverified. No real import, provider call/email, shared migration, STAGE merge or promotion. See ../integrations/SCE-CONSENT-RELEASE-INTEGRATION.md.

## Consent provider delivery checks and STAGE drift — 15 December 2026

Added mandatory reminder-handoff suppression/delivery reads using stored tenant-bound provider IDs and exact recipient matching. Blocked addresses are held; unknown/permission/rate-limit failures restore the retryable queue without consuming a send attempt. Minimal state/reason/time metadata and staff feedback added. Thirty-one local targeted checks and schema validation pass; UI/SQL/CI operational verification remains open. No provider lookups/messages/settings/shared migration. Found actual STAGE e9817466 is 134 commits ahead of the feature merge base; PR is unmergeable and recent head workflow runs absent (Vercel successful on 77d49d7). Next integrate STAGE on this existing feature branch, preserve parallel work and rerun gates. See ../integrations/SCE-CONSENT-PROVIDER-CHECKS.md.

## Provider read response and retention review — 20 December 2026

Harden the read-only reminder provider adapter against oversized declared/content bodies and invalid UTF-8 without changing the fixed origin, recipient/event/suppression evidence requirements or activation gates. Local 17 native checks pass, including three red regressions and a valid exact-byte-limit split UTF-8 response. See the release readiness register for the explicit retention/owner evidence checklist; no provider request, production config, purge, schedule, approval or release. Retention remains blocked until owner-defined periods, dependencies, backup/key lifecycle and safe rehearsal are approved. CI and exact Preview metadata pending.

Conflicting repeated JSON object fields (including escaped equivalents) must never substitute a provider absence, recipient or delivery event. Reject ambiguous bounded JSON as UNKNOWN on suppression, original and latest delivery reads. Preserve valid fields across separate objects, fixed origin, no-copy and all other evidence gates. Provider contract/retention and activation remain unapproved.

## Consent 1:n reminder rounds and reviewed delivery — 15 December 2026

Implemented one/many/all eligible selection per bounded campaign, durable original-invitation/round references, accepted-send timestamps, known reminder counts/times, explicit interval/count limits, secure renewed links, reviewed outbox preparation and separate delivery. Original-row serialization and tenant/round uniqueness prevent duplicate preparation; retry excludes its own row. Eligibility is re-read after claim immediately before provider handoff. Forty-one targeted native checks and schema validation pass locally; updated UI/SQL/CI and deployed acceptance remain pending. Sending stays disabled and no settings/migrations/email/release were performed. Bounce/complaint suppression, delivered-role/UX/performance review and remaining data/configuration/key/purge gates remain open. Six release phases remain. See ../integrations/SCE-CONSENT-REMINDERS-01.md.

## Consent reminder response preview — 15 December 2026

Implemented a permission-scoped, read-only reminder candidate preview in the campaign workspace. Completed Yes/No/withdrawal responses are excluded; partial answers, stale/invalid contacts, inactive/missing relationships, uncertain/cancelled source sends and unresolved authority cases remain held. Expired links are flagged for renewal. Fourteen local core/reader checks pass; three new UI checks await CI. This is not reminder sending: durable rounds/history, one/many/all selection, frequency/count/bounce suppression, link renewal, outbox preparation and immediate pre-send response checks remain open. No sends, shared migrations or releases. Six release phases remain; reminder completion belongs to phase 2.

## SCE-CONSENT-REMINDERS-01 — 1:n reminders — 15 December 2026

Required before launch: explicitly reviewed reminders to one, selected many, or all eligible outstanding consent recipients within a campaign. Exclude completed Yes/No responses, withdrawals, cancelled/revoked invitations and unresolved objections; recheck immediately before send. Preserve subject/responder bindings for shared mailboxes, renew expired invitations securely, use encrypted/idempotent delivery and record reminder rounds/counts/times/outcomes. Frequency/count limits must be defined before activation; automatic scheduling is not requested. Not implemented and no reminders sent. Included in release phase 2; six release phases remain. See ../integrations/SCE-CONSENT-REMINDERS-01.md.

## 22 December 2026 — Weekly report snapshot revalidation (D21)

Baseline STAGE `cac71296ff48079cc845d262228ff086474152da`. A weekly administrative report previously used the claimed operator/setting snapshot after the count queries. Recheck the exact active tenant operator, login mailbox, permissions and enabled report settings plus previous report marker immediately before provider handoff. A changed/disabled/null setting or changed recipient aborts the stale attempt. Mark lastReport only against the same operator/settings/previous marker after a successful provider result. Fail closed for invalid/future report timestamps. Existing provider idempotency key and distribution gates remain unchanged. The check is not atomic with the external provider; actual provider receipt/deduplication across dates, automated retry policy and SQL/hosted acceptance remain open. No live report or member email was sent.

Local synthetic Node 24.24: 14 assertions passed (7-day boundary, disabled flags, changed settings, changed/completed report marker, invalid/future clocks); 50 warmups/1,000 samples per variant, p95 0.00034→0.00099 ms for pure calculation, below provisional 1 ms budget. Candidate adds one exact settings read and fresh operator/permission resolution only when a weekly report is due; no SQL, provider or hosted timings measured. Full CI plus independent 9.5/10 performance remains pending. No environment, schema, provider, permissions or production data/configuration changed.

## Consent unsent campaign cancellation — 15 December 2026

Added explicit confirmation and transactional cancellation of never-attempted prepared/held/expired invitation rows: unused links revoked, ciphertext/review/lease material cleared, actor/time retained. Sent links stay valid; in-flight/uncertain attempts block cancellation. Cancelled rows remain readable after purge. Twenty-two local cancellation/queue/outbox checks and schema validation pass; new UI/SQL cancellation checks await CI. Campaign revision 00b6fcf passed the full import verification workflow including UI, SQL, lint and type checks. No real email, shared migration or release. Approval history, cancellation recovery after contact/policy changes, source reconciliation, live configuration/key lifecycle/purge and measured quality gates remain open.

## Consent campaign preparation and explicit sending — 15 December 2026

Existing feature/clubcorner-consent / PR #1044. Added resumable encrypted preparation, token-free queue review, persistent reviewer/fingerprint/time metadata, a separate bounded send action, and recent-preparation recovery. Sending is disabled by default and requires pinned production live-policy/key configuration; no real email or configuration change. Thirty-seven targeted local native checks and Prisma validation pass. New UI and PostgreSQL review-metadata checks are queued for CI; signed-in deployed quality/performance remains Unverified. Adult self-recipients, held-exception persistence, approval history/cancellation, real-source reconciliation, key lifecycle/purge and release checks remain open. See ../integrations/SCE-CONSENT-CAMPAIGN-DELIVERY.md.

## 22 December 2026 — Renewal review holds on unavailable policy (D20 / D27)

Baseline STAGE `cac71296ff48079cc845d262228ff086474152da`. Dispatch reporting treated zero/multiple approved media templates as renewal for every historical answer. Align the read model with the existing recipient review: at most 21 approved rows retrieved; a single integrity-verified CLUB_MEDIA version among no more than 20 valid approved versions is required. A missing, ambiguous, corrupt or over-limit policy is shown as a policy hold, not renewal; bulk first-invitation preparation is withheld in that state. The same historical decisions, audit evidence and explicit review/send authorization remain authoritative; no consent or approval state is changed. Actual renewal policy and member distribution require separate owner approval.

Local Node 24.24 synthetic modules (locally adapted import suffixes only), 16 assertions passed for one media policy, same/different/no prior version, zero/ambiguous/corrupt/over-limit policies. 50 warmups, 2,000 local in-memory samples per size, p95 raw baseline filter → candidate integrity verification: 0.0006→0.061 ms for one template and 0.0016→0.620 ms for 20; worst candidate 3.84/3.22 ms; provisional policy-check p95 budget 5 ms. Bounded existing template query, hash projection added, no extra SQL calls. No database/browser/network or field timing evidence. Full CI, protected responsive signed-in review and independent 9.5/10 gate remain unverified. No live imports, emails, schema, provider, environment, or production configuration changed.

## Consent invitation contact review — 15 December 2026

Existing feature/clubcorner-consent / PR #1044. Outbox revision 162c2aed passes all three workflows, including disposable PostgreSQL constraint checks. Directory contact review now supports explicit selection of up to 25 active people, named guardian/email results and held exceptions under consent issuance plus contact-view permission. Twelve local recipient/review tests pass; new UI tests and this revision await CI. Read-only review only: durable campaign approval/preparation, configured send controls and adult self-recipient path remain open. No real import, email campaign, STAGE merge or production promotion. Signed-in/responsive and 9.5/10 performance acceptance remain Unverified. See ../integrations/SCE-CONSENT-CAMPAIGN-REVIEW.md.

## Consent deployed acceptance — 15 December 2026

Exact isolated setup is approved and installed (337 tables, two fictional people, private encrypted .invalid inbox, seven Preview/feature-branch Secret settings). No live collection or production migration. The deployed simplified declaration removes both unsure options. Revision 1f14f2b passes all three workflows and Vercel, including a slow-transaction regression. First hosted choice save rolled back cleanly; a subsequent attempt correctly rejected an expired proof. Fresh submission, downloaded receipt verification and tamper rejection remain open. See SCE-CONSENT-ISOLATED-ACCEPTANCE-SETUP.md. Quality/performance score remains Unverified.

## Clubcorner explicit team review — 14 December 2026

Preview baseline c864f66: all three CI workflows and Vercel green. New source-team selection resolves only unresolved player/trainer/staff labels against current tenant active teams, preserving authoritative SFV matches and all provider data. Thirty-four native checks pass; new UI/action tests pending. Authenticated browser review blocked at the preview login page. Next sign in for rendered QA, then finish role/member/guardian review and isolated confirmed execution. [Continuity](../integrations/CLUBCORNER-CONSENT-STATUS.md).


## Clubcorner source preview — 14 December 2026

Composed graph verified by green CI run 49326520487 on 3c1a46e. New authenticated two-file source preview is implemented in the existing Mitglieder importer (Clubcorner-Dateien), with strict active SFV/season/tenant mapping and paginated privacy-minimised rows. This increment awaits CI/Vercel/browser verification; no execution action exposed. Next review the rendered flow, add explicit role/guardian/membership mappings and configure a distinct Clubcorner source namespace before reviewed execution. [Continuity](../integrations/CLUBCORNER-CONSENT-STATUS.md).


## Clubcorner transaction composition — 14 December 2026

Identity foundation verified on abf2594 by green CI run 49324051418, including real PostgreSQL identity rollback/replay/tenant constraints and schema/lint/types. New internal worker composes identities, memberships, explicit guardians, private squads, staff and organisational functions in one transaction. New full-graph PostgreSQL suite pending; 27 local core/planning checks remain green after the refactor. No route executes the graph worker. Next verify graph CI, then authenticated source preview/mapping and existing importer UI. Contacts, new guardian creation and full synchronization remain open. [Detailed status](../integrations/CLUBCORNER-CONSENT-STATUS.md).


## Clubcorner continuation — 14 December 2026

Draft PR #1044 now includes pure membership and explicit guardian-link planning, preserved private export contact fields and guardian source slots. Local core/planning checks: 27 passed. Remote Prisma validation, generation and disposable schema creation passed on 1f84c58; CSV discovery failed and is corrected by relocating tests into __tests__. Real PostgreSQL checks remain pending. No shared migration. Next verify transaction integrity, then compose complete import persistence and existing UI. See [continuity](../integrations/CLUBCORNER-CONSENT-STATUS.md).


## Clubcorner and digital consent — 14 December 2026

Existing branch feature/clubcorner-consent, draft PR #1044. [Implementation and verification status](../integrations/CLUBCORNER-CONSENT-STATUS.md). Internal transactional person/external-identity foundation added; memberships, guardians, all assignments, UI and consent remain outstanding. Twenty earlier local Node checks passed; final checkpoint and real PostgreSQL verification pending focused CI. Workstation unavailable. No shared migration, production write or email campaign. Four quality gates remain Unverified; owner UAT and release approval remain required.
## 17 December 2026 · Per-goal task priority release checks

Recheck phase navigation and layout stability with the deferred backlog, then measure 1,000-task board opening and concurrent cold goal loads. Independent order passed for 1,000 shared tasks in two Ziele at all three widths. Recheck the local compact payload and Undo toolbar before release. Apply migration 20261217121500_goal_task_rank before releasing the feature outside isolated QA. No production change authorised in this pass.

## 17 December 2026 · Goals and planned phases

- Local deferral implemented with complete ranking baselines. Checked 9af036062. Open · Trace cold concurrent Ziele delivery (6.42 s worst LCP), desktop repeat p75 (1.052 s) and recheck phase readiness after local picker removal. See PAGE-QUALITY-ROADMAP. Prior baseline follows. Isolated Preview 614669639 with cache enabled, one pair per width (390/1440/3440). Goals LCP first/repeat ms 2996/2460, 1236/2008, 788/1484. Phases 1224/648, 1204/576, 988/1072. Shared browser cache after first mobile load. First uncached concurrent goals attempt reached 6976 ms. Editor open 404–627 ms, feedback 27–100 ms, p95 frame interval 17 ms, max CLS 0.002. Repeat loads miss 1 s. Measure local changes on a future isolated build before claiming 9/10.

## 17 December 2026 · Overnight sequence to 08:00 Paris

- Finance first-load follow-up from [roadmap](PAGE-QUALITY-ROADMAP.md). Actual repeat clicks passed the one-second budget at four widths. Mobile first load and background session throttling still open.
- Vereinsentwicklung first. Ziele and Aufgaben need visible drop targets, keyboard and touch alternatives, cancellation, permission checks, persistence and conflict recovery.
- Sponsoring list with logos, category search, status filters and contact shortcuts. Keep logos visible without relying on cross-site embedding. No changes to existing contracts, contacts or invoices.
- Dokumentation and Workspace next. Consolidate browsing and search, remove repeated controls and audit permissions. Continue suitable drag interactions across backlog and phase planning, then Spielbetrieb conflicts and Kommunikation. Review small, desktop and ultrawide layouts. No releases.

## 16 December 2026 · Finance first-load follow-up

Keep 9/10 open. Profile slow mobile budget data visibility and isolate response streaming from hydration. Alternate fresh starts in the same region with representative synthetic drafts. Check repeat LCP under normal caching, interaction latency and concurrency. See [measurements](PAGE-QUALITY-ROADMAP.md). Frankfurt remains Preview-only.

## 16 December 2026 · Finance allocations

Authenticated two-editor checks passed at four widths, including nested allocation graphs and stale edits. Next isolate first-load delays, review the draft approval handoff and plan the migration before any release. See PAGE-QUALITY-ROADMAP.

## 16 December 2026 · STAGE release candidate

Release requested for board, planner, inbox and Finance improvements. Pending bank setup remains accessible. Department allocations remain local to a version-specific file. Nested team allocations and shared persistence are outstanding. No reset, import or bank connection is part of this release.

## 16 December 2026 · Board workspace and morning priorities

One-page Vereinsentwicklung with inline backlog and planning is the new default. Preserve bookmarks, permission boundaries, drafts and status updates. Next simplify Spielbetrieb, then Kommunikation. Keep production unchanged. See PAGE-QUALITY-ROADMAP.md for measures and remaining verification.

## SCE-wide creation consistency · 15 December 2026

Apply the [creation standard](../design/SCE-CREATION.md) to every new flow. Existing forms need a route-by-route rollout and verification as detailed in the guide.

## 15 December 2026 · Current priority

Use the [9/10 performance minimum](PERFORMANCE-MANIFEST.md) across SCE. Keep UI and usability at 9.5/10. Pause dedicated club editor tuning. Keep its timing gaps open for the next editor change. The separate “Anweisungen und CSVs lesen” workstream owns member import, guardian and media consent workflows, invitation delivery and consent administration. This workstream now covers Vereinsentwicklung and shared navigation. Single-occurrence club series moves verified in [isolated Preview](PAGE-QUALITY-ROADMAP.md). All-day and multi-day club moves verified with mandatory coordinator approval in isolated Preview. Keep tournaments with fixed fixture times deferred. Preserve local date boundaries, facility conflicts and other bookings. No automatic external communications.

### People across SCE · standing design requirement

Every visible person needs a portrait in the same control as their name, including assignment results, selected chips, rows, activity, decisions and people search. Use PersonAvatar and the authorised, active person for this tenant. Preserve readable names, including accessible labels for compact stacks. Fall back to initials on missing or failed photos. Leave unassigned states explicit. Retrieve photos with the existing query or a scoped batch. Never match by name. Verify photo, fallback, long names, permissions and multiple selections at 390, 1440 and 3440 px.

Shared picker support exists. Task menus, task previews, related tasks and initiative search received an initial pass. Audit independent selectors and remaining modules page by page. Goal ownership uses Target.responsiblePersonId. Display the active same-club person or a clear empty state. Assignment requires goal write access and permission to search people. Ownership never grants record access.

### Strategy to execution · 15 December 2026

From Strategien choose Ziele anzeigen to filter by strategy. Alle Strategien removes the filter. Nicht zugewiesen finds gaps in ownership. Expand a goal's Aufgabenboard to pick, replace or remove the goal owner, create a linked task, open task detail or move existing work through Offen, In Arbeit, Wartet and Erledigt. Use the status selector for mouse, keyboard and touch. Keep previous-owner conflict detection. Goal owners and task assignees may differ.

Task delivery counts eligible leaves once, including work shared through an initiative. Completed tasks do not close a goal. Goal achievement depends on the goal's explicit completion status, and metrics measure outcomes separately. No automatic stage changes, new permission grants or external notifications.

The migration 20261215141000_club_target_owner is additive and was applied only in the isolated QA database. Apply through normal release controls before deploying application code to another environment. Review owner display in detailed goal forms, direct task creation, cross-initiative boards and long lists before declaring the whole module complete.

### Current · Vereinsentwicklung across every page

Target **9.5/10 for design and workflows** and **9/10 for performance** across Vereinsentwicklung, consistent with the SCE performance minimum. Apply the [performance measurement budgets](PERFORMANCE-MANIFEST.md) separately on phone, desktop and ultrawide. Record worst cold and repeat times, interaction feedback, layout shifts and any unfinished scenarios. Use [existing visual primitives](../design/SCE-VEREINSENTWICKLUNG-VISUAL-ADOPTION.md). Keep the four main destinations. Preserve tenant boundaries and role checks.

1. **Übersicht** — show goals needing attention and the next task with its owner, due date and supporting evidence. Link through to the underlying records.
2. **Strategie & Ziele** — verify strategy creation, selection, goal creation, goal detail, edit, metrics, KPIs and links to existing records. Follow one goal from strategy through completion. Verify how direct tasks relate to goals before adding data relationships.
3. **Vorhaben & Umsetzung** — use the existing initiative links, task lists, backlog, sprint detail, board and retrospective. Test assign, reprioritise, block, move, complete and reopen using pointer, keyboard and touch. Keep status, filters, owner avatars, due dates and history consistent when changing views. Retain a simple path for clubs that do not plan sprints.
4. **Sitzungen and documentation** — trace a decision from meeting agenda and minutes to a responsible person, goal and task. Review meeting create, detail, edit, templates, print, process and guideline pages. Check document access and change history.
5. Check redirects, deep links, empty and error states, restricted roles, concurrent edits and larger boards. Report each route and workflow separately. Preview evidence and manual acceptance remain distinct.

### Spielbetrieb approval settings · implementation

Under Spielbetrieb → Anfragen → Freigabe für Verschiebungen, tenant administrators with both roles.manage and planning.allocations.manage can set the approval rule separately for Training, Spiel, Turnier and Vereinsanlass. Default on for existing and new clubs. Apply the activity type independently of duration. All assigned facilities require approval. Individual date overrides are deferred. Organisers cannot waive approval. Keep pending requests in the queue after any rule change.

When off, show “Direkt verschieben” and explain why. Recheck identity, permissions, event version, protected sources, resources, participants and the complete time interval at save. Block conflicts. Record who changed the rule or moved the booking and which rule applied. When on, show “Verschiebung anfragen” and require a different coordinator. Do not send external messages automatically. See the page quality log for isolated verification and remaining checks.

Updated 13 December 2026 · [Release plan](01-roadmap.md) · [Page evidence](PAGE-QUALITY-ROADMAP.md) · [Finance](../finance/FINANCE-PERIOD-ROADMAP.md)

Start each handoff here. Record incoming requests during work, keep older decisions linked, and distinguish proposed priorities from approved scope. Move an item to accepted only with revision, environment and owner sign-off. Record local, simulated, Preview, STAGE and live evidence separately. Keep real member details, credentials and bank data out of docs and fixtures.

## Training rescheduling · Isolated Preview · 13 December 2026

[Training overview](https://sportclubevo-webapp-stage-bqmi7gbsc-mds-projects-462da62c.vercel.app/dashboard/training) · [Deployment](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/3mxbbFchQTpL937hMLit58BjaG97) · 794ad3a34 supersedes 639790414. Applied only the request table migration SQL and scoped app grant to isolated sce_staff_preview. No production or shared STAGE changes. No owner sign-off.

Two synthetic accounts, separate requester and coordinator in Frankfurt. Browser widths 320/390/1440/3440. Both deployments passed submit, pending original unchanged, unauthorised approval refused, independent approval, history and replay protection. Verified 8 approvals, no self approvals, 2 declines, 4 withdrawals including late conflicts. No outstanding requests. Coverage is single standard training sessions. No provisional hold. Concurrency outside the request flow, large real teams, communications and external calendars remain open.

Replacement loads suggestions in parallel without a separate browser request. Five-day API (7-person fixture, ten warm requests) 102–282 ms, median 134.5 ms. Filters 71–105 ms. Approval 228–324 ms. First paired load 6.68 s, subsequent pairs 1.49–2.60 s. Browser emulation on one machine, no physical device or full load test. Visual assessment 9/10. First-load latency still below target. Local-only follow-up widens 12-hour inputs, verified with temporary browser styling at all four widths.

Focused tests 89 passing on the deployed revision. Earlier 245 count included archive copies. Broad run had 59 failures reproduced on pre-feature e2c347b2d. Local test doubles refreshed for crest, count and external-team dependencies. 262 scheduling/week-planner tests passed after repair. Six separate planning hub failures in storage, DOM environment and clipped detail theme tests remain outside the focused suite. Next profile cold route startup and coordinator list load.

## Training rescheduling · Local implementation · 13 December 2026

The owner requires Spielbetrieb approval for every reschedule. This supersedes direct save in the [design proposal](proposals/SMART-RESCHEDULING.md). First coverage is single standard training occurrences including manual edits and resets. Pending requests retain the original booking. No provisional facility hold. Requester can withdraw and a distinct coordinator reviews from Trainings → Verschiebungsanfragen. Training management permission is required to request. Decisions require planning.allocations.manage and a tenant-wide active pilot_spielbetrieb_koordinatorin or spielbetrieb_koordinator_<tenantId> role. Do not assume a tenant already has an eligible second account. History shows the latest 100 decisions.

Bounded server search checks scheduled teams, shared active rosters and Staff, squad assignments and planner resource occupancy with buffers. No inference about private availability. Recheck at approval, reject competing approvals and stale training versions. Check concurrent unrelated facility edits against a real database before release. Other activity types, alternative-plan activation, coordinator notifications, participant updates and external calendars still need separate integration. Keep existing official match authority.

Local checks only. 245 tests passed across 26 suites. Chromium component fixtures at 320, 390, 1440 and 3440 px passed filters, selection, queue expansion and simulated approval. Local 30-run five-day search with 1,000 synthetic intervals measured 4.5 ms median and 6.4 ms p95 in isolation. This excludes data loading. Next apply 20261213193000_training_move_requests on isolated QA only after authorisation, verify role provisioning, two real identities, rollback, duplicate reservations, end-to-end latency and signed-in UI. No migration run, deployment or owner acceptance.

## Spielbetrieb · 13 December 2026

Urgent proposal · [Smart rescheduling](proposals/SMART-RESCHEDULING.md). Preserve start time where possible, check everyone and all resource buffers. Local synthetic prototype only. Next deliver read-only alternatives for individual training sessions. No Preview or live changes.

## Team review · 13 December 2026

Signed-in Preview fa53a8eaa passed the team overview check at 12 widths from 320 to 4096 px. Mobile standings navigation and task form open/close worked. No records changed. Follow-up prioritises the current squad over inbound releases, simplifies the coach empty state, stacks attendance metrics on phones and offers a date selector above three events. Switching events clears the previous response and communication form. Updated direction after Preview review: both sides use grey with equal font weight. Higher numeric scores use slightly darker grey text and fill, draws are identical. This applies only to match scores. Local synthetic checks cover score, attendance and participation at 320, 390, 1024, 1440 and 3440 px. Ten focused tests passed. The broader run had 20 failures across four presentation and result suites, reproduced against fa53a8eaa. Reconcile club naming, venue and result markup expectations separately. [Preview 49686d3e9](https://sportclubevo-webapp-stage-dyq4x4ixg-mds-projects-462da62c.vercel.app) ready, production unchanged at d4eae0cfc. Scoped type and lint checks clean. Local synthetic player and coach rosters passed combined filter, empty, reset and player selection cancellation checks. Participation switching and computed score colours and weights passed at 320, 390, 1440 and 3440 px. Signed-in 49686d3e9 checked all five pages at 320, 390, 1024, 1440 and 3440 px. Confirmed 2–4 away winner, roster dialog cancellation, attendance history and event switching. No writes or sends. At 320 px the event name clipped and the reminder overflowed its panel. Follow-up wraps both, cancels outdated recipient previews and blocks blank messages while retaining default reminders. Signed-in Preview 4bafd90d7 verified all five views at 320, 390, 1024, 1440 and 3440 px. Grey 2–4 tiles have equal font weight, higher score darker. Event label and reminder now fit. No sends or saves. Empty decline group returned unavailable. Follow-up returns zero after authorisation and disables direct sends until recipients are confirmed. 32 focused tests passed. Synthetic recipient switching passed at eight widths from 320 to 5120 px. Empty audiences verified in signed-in Preview 83e77e68a. No tenant switching or write testing.

## Staff · 13 December 2026

[Signed-in Preview 83e77e68a](https://sportclubevo-webapp-stage-5v1dwiuen-mds-projects-462da62c.vercel.app/dashboard/teams) · Visual review of Staff navigation and empty roster 9.5/10, participation recipient controls 9.5/10. Overview, Staff and Teilnahmen centred without horizontal overflow at 320, 390, 768, 1180, 1440, 1600, 2560, 3440 and 4096 px. Checked the trainer access warning, disabled empty form and cancellation on mobile, desktop and ultrawide. Across two training dates, both empty reply groups showed zero. With temporary unsent text, direct actions were disabled for empty groups and enabled for populated ones. Whitespace disabled direct sends. Rapid changes respected the latest selection. Reminder stayed separate. Cleared text, no sends or saves. Populated roster tested locally only. Other roles, tenant switching, delivery and owner sign-off remain unverified.

Implemented locally on codex/sce-dashboard-live-data from 83e77e68a. The Staff tab supports Trainer, Assistenztrainer, Physio, Betreuung and Materialwart for active people in the current active team season. Team managers can search, assign, filter, change and remove roles. Count a person once on the overview across active TrainerTeamMember and Staff assignments. Keep existing Trainerzugänge separate and unchanged, including their document management rights and website settings.

Each assignment starts without additional permissions. Team document reading and attendance recording are independent and additive across assignments. Role names alone never grant management, login, publication or messaging access. Require active linked accounts and tenant membership for grants and existing team view access for attendance. Reject self-elevation, stale edits and duplicate roles. Removing one assignment preserves other grants. Inactive people are excluded from the active list and access checks. Stored assignments can resume on reactivation within the same season.

Local evidence · 80 tests across nine focused suites passed, scoped TypeScript and ESLint clean. In-memory PostgreSQL verified migration 20261213220000_team_staff, defaults, all five roles, uniqueness, foreign key rejection and cascade. Chromium with synthetic people and mocked requests verified filtering, permission editing, search, adding, removal and overflow at 320, 390, 768, 1180, 1600, 2560, 3440 and 5120 px. Stacked editor actions after narrow screen review. Local component visual review 9.5/10. No production or shared database changes.

[Isolated Staff Preview 303a91603](https://sportclubevo-webapp-stage-ms0xwfwkg-mds-projects-462da62c.vercel.app/dashboard/teams/qa-team/trainerteam) · 13 December 2026 · Vercel Preview dpl_23Z2BvE984YzE5TPhTBPVnJpQyPP from a clean Git archive. Separate empty sce_staff_preview database on branch sce-staff-7649a92af-preview in the acceptance project. Schema provisioned from Prisma, synthetic data only. Dedicated application role and deployment-scoped settings. Existing production alias remained on dpl_DhUpgEyoCA1mzLZxCPEngYY6Xq4c.

All 20 preflight tests passed. Signed in as a synthetic manager and five team viewers. Tested every combination of document reading and attendance recording on each of the five roles through deployed endpoints, including revocation, denied document uploads, another team's documents, staff mutations by viewers and a cross-tenant assignment. Corrected the synthetic player's missing player flag after the expected roster rejection. Browser review at 390, 1440 and 3440 px verified each role, filters, duplicate warning, manager-only controls and no horizontal overflow. At each width the manager added a second assignment, changed its permissions, reloaded, confirmed persistence and removed it. Five people and five roles remain. Attendance button matched granted access on desktop-class screens. Staff visual review 9.5/10 in Chromium. Physical devices, season rollover and owner sign-off pending. No live club data or credentials used for QA.

## Kader and next milestones · 13 December 2026

Match planning · A manager may explicitly share a squad or transfer remark with team managers and active trainer memberships in the destination match squad. Default off, never auto-share historical notes, reset on reactivation, transfer out and season copy. Show the note at candidate selection and in the substitution reminder list for selected players. Keep it informational and out of public lineups. No automatic substitutions. Apply the opt-in migration before deployment. Isolated QA database only, no shared STAGE changes.

Teamwechsel · Optional internal note, up to 500 characters, starts blank and resets on destination changes. Store only on the destination squad entry. Managers can view, update and clear it in Kader. Keep original notes on the source and exclude them from season copies. Playing-time instructions are informational. Local verification covered 29 focused tests, scoped types and lint, Chromium 320/390/1440/3440 with simulated saves and an isolated database round trip for source retention, destination notes, clearing and season copies. Signed-in Preview verification pending.

Local implementation on codex/sce-dashboard-live-data. Managers edit the current player’s position, availability and optional shirt number (1–99 in the new editor). Teamwechsel creates a same-season entry and archives the source. Saisonwechsel copies to an existing active roster in a later season without modifying the source. Both preserve position and availability, require confirmation and default the destination to private. Leave captaincy and remarks behind. Temporary releases remain separate.

Local checks · 48 focused tests passed, scoped TypeScript and lint clean. Chromium with simulated saves at 320, 390, 1440 and 3440 px covered filters, editing, number validation and both confirmations. Local service connected to the isolated synthetic Staff QA database verified edits, stale versions, transfer, season copy, duplicate, wrong-season and cross-club denial, visibility and audit. No Kader deployment yet. Next verify manager and viewer permissions on the integrated page, number collisions, season rollover, historical views and existing temporary releases in isolated Preview.

Proposed sequence after Kader · member import and allocation at scale, training and attendance, matches and tournaments, invitations and communication, documents, then sponsoring, governance, website and InfoBoard, administration and release review. Keep the Finance checks below in parallel. Defer Tulip Digital. Each release requires evidence from the intended revision and environment, responsive and role checks, owner UAT and explicit production approval.

## Now

Follow the [Finance-based webapp style guide](../design/SCE-WEBAPP-STYLE-GUIDE.md) one page at a time. Full rollout remains open.

| ID | Request and acceptance | Evidence and next step |
|---|---|---|
| SCE-01 | Match the warm sample across login, navigation, dashboard and every module. Beige gradient, chalk tactics, restrained use of dark colors, white rounded cards and copper selections. | [Preview d6fffb701](https://sportclubevo-webapp-stage-hh7y1swn9-mds-projects-462da62c.vercel.app/dashboard/finance) login verified. Earlier Preview dashboard was white. Signed-in comparison still open. Full-frame chalk artwork with an inline placement on member import. Keep the complete diagram visible when placing it between panels. Include ultrawide in each module review. Local importer fixture at 58c3a7ccd passed 2560 × 1080, 3440 × 1440 and 5120 × 1440 with a centred 1080 px card, 736 px drawing and no horizontal overflow. Signed-in FC Allschwil Preview 58c3a7ccd validated five columns, two synthetic members, one with two team assignments and one without. No save. Checked mobile, desktop and ultrawide through 4096 px (browser limit). At 320 px the fixed brand column clipped the profile button. Signed-in Preview 42038ccb9 passed 320, 390, 768, 1440, 2560, 3440 and 4096 px with zero sideways overflow and 12 px clearance on phones. Verify narrow layouts, scrolling, sticky navigation, dialogs and print. |
| SCE-02 | Rate each page and improve toward 9.5/10 minimum on desktop and phone. Check real interactions, keyboard, role restrictions, empty/error states and tenant isolation. | Keep screenshot evidence per route. Local samples never establish deployed parity. Check the earlier Chrome warning before live use. |
| MEM-02 | Filter memberships by type separately from status, preserving search and pagination. | [Preview f10cbfbcd](https://sportclubevo-webapp-stage-byyzvv7fx-mds-projects-462da62c.vercel.app/dashboard/mitglieder) deployed. 14 focused tests passed. Local synthetic 30-row page retained search, status and type in both pagination links with no overflow at 320, 390, 768, 1024, 1440, 2560, 3440, 4096 and 5120 px. Signed-in Preview f10cbfbcd showed zero memberships. Verified all status and type options, name and number submissions, reset and importer round trip. Populated results and pagination remain local only. Follow-up changes improve the empty state and number wrapping. Recheck after deployment. |
| MEM-01 | Import 1,000+ members with contact, postal, guardian and membership data, assigning multiple active-season teams per person. | CSV flow with team totals and Preview write protection from Mitglieder, Personen and Teams. Four tests including simulated writes for 1,000 people, 40 teams and 1,200 places. Next verify isolated database persistence, rollback, concurrent replay, role restrictions, public roster privacy and billing eligibility. No shared import authorised. |
| MEM-02 | Simple onboarding for nontechnical clubs. | Proposed follow-ups: native Excel, multiple files, create missing teams with a season and age group, staff roles, row corrections, import history and safe recovery. Establish duplicate review for siblings, shared mailboxes and existing members before any update or merge. |
| FIN-01 | Seven tabs with useful interactive graphs, season default rolling to today in club time, arbitrary periods, signed amounts green above zero and red below. | d6fffb701 Preview ready. 147 broader tests passed locally. Validate overview through today independently of forecast cutoff. Check all seven tabs and historical years. Respect tenant season rules including August for FC Allschwil and July fallback. |
| FIN-02 | Interactive liquidity line graph, lowest month, scheduled and unscheduled amounts. | Preview has cumulative change and optional opening-balance simulation. Verify phone interaction, missing periods and negative balances. Live bank balance remains open. |
| FIN-03 | Debitoren, Kreditoren, suppliers, recurring bills, separate approval, payment history, partial payments and reminders. | Two assigned roles checked, one earlier Preview session read. Nine migrations absent from shared STAGE. Obtain approval for isolated database setup, then verify with two authorised sessions. No shared migrations. |
| FIN-04 | Tenant banking and branding setup, individual and batch invoices with editable lines, member tariffs by group, discounts, sponsor billing, calm PDF and Swiss QR slip. | Test tenant logo/colors and bank setup, SIX validation, 800-recipient delivery, sender, retries and reminder history. Local sample generation is separate from live delivery. |
| FIN-05 | Simple multi-bank onboarding and automatic reconciliation. | First pilot Raiffeisen for FC Allschwil. Confirm SIX bLink access, read-only consent, transaction matching, exceptions, revocation and second bank. Later consider UBS for Tulip Digital. No bank connection or transfers authorised. |

## Continue across modules

| ID | Outcome | Next evidence |
|---|---|---|
| UI-01 | Vector icon library matching Tulip Digital and SportClubEvo. Ten prototypes per icon, rate and implement best choices. Blue favicon. | Audit coverage, library documentation and deployed favicon. |
| UI-02 | Consistent tenant and opponent logos, avatars for people including agenda owners, sender name and avatar, SCE left and club identity right in mail. Monthly platform invoices carry SCE and Tulip Digital branding. | Review actual templates, PDFs and fallbacks. |
| ACC-01 | Personal account, drag-and-drop profile photo, email display and changes, password changes. Personal dashboard, tasks, priorities and shortcuts. | Signed-in desktop/mobile review. Keep live credentials unchanged. |
| CAL-01 | Calendar density, event details and Add to calendar for Outlook, Google, Apple and others. Branded invitations with accept, decline, alternate time and response history. | Verify links, calendars, access boundaries and real Outlook, Gmail and Apple Mail rendering with authorised fixtures. No live sends by default. |
| CLUB-01 | Teams and matches, season rollover, planner, venues and schedule conflicts. Member registration, waiting lists, guardians, billing and website integration. | Next after member data. Website integration and planner remain parallel release priorities. |
| CLUB-02 | Communication, meetings, Traktanden, minutes, documents, sponsorship contracts, events and volunteer coordination. | Trace cross-module permissions and day-to-day workflows in the page inventory. |
| CLUB-03 | Publishing, InfoBoard, club development, tenant administration, accessibility and release checks. | Validate real routes and agree release sequence before promotion. |
| LATER-01 | Tulip Digital admin customer invoices, UBS reconciliation and reminders. | Deferred. Decide shared engine versus separate implementation later. |

## Import contract

Use UTF-8 CSV from Excel with a header row, up to 2,000 records and 2 MB. Mapped JSON is limited to 750,000 bytes and individual fields to 180 characters. Required fields are first name, last name and membership start. Optional member numbers retain leading zeros. Repeat a number only with identical personal details or separate multiple playing teams with a vertical bar. Omit teams for nonplayers. Blank membership type means active. Existing matches block the whole import. Never grant account access or publish a roster by default.

Use short review cycles. Live checks remain read-only. Owner retains visual acceptance and live UAT. Do not merge, promote, change credentials or change shared data without explicit direction.

## Preview review · 13 December 2026

[Preview d93f24467](https://sportclubevo-webapp-stage-g7x32ux75-mds-projects-462da62c.vercel.app/login) includes the copper login credit, compact dashboard feeds with image fallback and a permission-aware import link for empty directories. Vercel build, 22 focused tests and scoped lint passed. Chrome fixtures passed at 320, 390, 768, 1024, 1440, 2560, 3440, 4096 and 5120 px including empty and populated lists. Keyboard disclosure, feed destinations and password visibility checked at 390, 1440 and 3440 px. FC Allschwil signed-in Preview passed at 320, 390, 768, 1440, 2560, 3440 and 4096 px. Two news photos and four activities rendered with no horizontal overflow. Checked all filter values, name and number submissions, reset and the import shortcut round trip. Zero memberships on Preview, so positive matches and pagination remain fixture-only. Deployed login logos and visibility toggle checked, with sizing from 320 through 1440 px. The live ultrawide login check timed out during sign-in. 5120 px verified locally only. No production promotion.

## Teams and member scale review · 13 December 2026

FC Allschwil Preview d93f24467 had 28 teams. Similar season labels refer to distinct keys. Keep each key and mark the active season. No shared data changes.

The development Teams overview combines search, season, category, team status and publication filters. Reset keeps the season. Missing assignments are distinct from empty squads. Kaderplätze counts active, injured and absent squad entries for the selected season within the tenant. Members assigned to multiple teams count once in each squad. The existing team detail and registration workflows are unchanged.

Isolated local PostgreSQL with Prisma returned 1,000 unique memberships over 34 pages of 30 (10 on the last), all 12 status/type totals, number and mixed-case searches, page bounds and a separate tenant control. Forty teams returned 30 eligible places each including 200 additional assignments. Two inactive/archived controls were excluded. Chrome sample checks covered 320, 390, 768, 1024, 1180, 1440, 1600, 2560, 3440, 4096 and 5120 px. Combined filters reduced 40 to 1 and reset restored 40. Shared tactics stay centred on scroll, omit print and defer to the inline importer drawing.

59 focused tests, lint and changed application file TypeScript diagnostics passed. Full type check exhausted the default 4 GB heap. Next verify a new Preview with signed-in season switching, role-specific controls and mobile navigation. No shared-data creation or production release.

### 2026-12-13 · Login and shared tactics refinement

Reduced chalk contrast across the shared layouts. Clarified labels, headline, card separation and Tulip branding. Single-column sign-in uses available headroom for the play on taller screens.

Local Chrome component checks covered sign-in and Teams from 320 to 5120 px, password visibility, filtering and reset with 40 sample teams. 36 focused tests and AuthShell lint passed. [Preview eecb48dda](https://sportclubevo-webapp-stage-pe3ko2oqp-mds-projects-462da62c.vercel.app/dashboard) built successfully. 59 tests and scoped lint passed on that commit. Checked login at 320–1440 px, password visibility and signed-in FC Allschwil navigation. The signed-in redirect prevented a separate ultrawide login review. Dashboard, Teams, member directory and importer had no horizontal overflow at 320, 390, 768, 1180, 1440, 1600, 2560 and 3440 px. 5120 px coverage remains local.

All Teams filter choices responded. Junioren E1 returned one of 28 teams and reset restored 28. Prior season had 26 unassigned teams. Restored the active season and followed the import link back to the empty member directory. No upload or shared-data edits. Populated directory checks remain local. Owner review pending. No production change.

### 2026-12-13 · Team overview, Kader and Trainerteam

Moved training and roster links above photo and settings. Added active portraits and initials, assignment totals, German statuses, search and filters. Fixed false empty states when no assignment was active. Other seasons display one roster at a time. The second review prioritised adding people over row removal and increased touch areas. Existing confirmation and permissions remain in place.

Local Chrome samples with 18 players and 6 coaches at 11 widths from 320 to 5120 px showed no page overflow. Provisional roster component score 9.5/10 for populated examples. Full page scores pending. 111 tests across 14 files passed, including archived coaches, injured players, filtering and the expanded Mehr menu. Scoped lint and changed application file diagnostics passed. Next verify the complete routes and roles in Preview. No shared writes or deployment.

### 2026-12-13 · Team overview usability review

[FC Allschwil Preview f84a66101](https://sportclubevo-webapp-stage-gb07bbrj5-mds-projects-462da62c.vercel.app/dashboard/teams/cmrkh1j0v000004juw4tsumks) showed one active player and zero coaches. Both add dialogs opened and cancelled with submit disabled before selection. No record changes. No second role or historical roster on this team. Despite zero page overflow at 320–4096 px, names wrapped vertically inside the match cards and active mobile tabs were offscreen. Overview rated 5.5/10.

Use two equal name columns below crests, explicit date and score or kickoff, one competition and the live standings record. Group attendance with roster links. Keep publishing under Sichtbarkeit, editing under Team verwalten, and one task creation entry when collapsed. Use a permission-aware section picker below 1280 px.

Local visual sample at 12 widths from 320 to 5120 px shows one or two lines per sample name. Fixture uses crest fallbacks, isolated settings and no live task panel. 224 tests passed. Scoped type checks passed before final location spacing. Lint had ten unused-code warnings. Check final Preview with real crests, tasks and roles before sign-off.

### 2026-12-13 · Match planning verification
- Isolated [Preview df6b321b5](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/GL4FMh5hgcG86KJvEhfeCvSEmevH) with synthetic data. Manager enabled a roster note, selected the player after refreshing the initial conflict, then deselected and withdrew sharing. Viewer payload omitted the note before and after selection. Browser checks at 390, 1440 and 3440 px. Local transfer/copy checks also covered 320 px.
- First save previously compared the empty view's epoch version to the newly created draft. Use the returned timestamp only for the creating request. Existing drafts retain the supplied version check. Local regression suite passed (64 tests), scoped types and lint clean.
- Verified [replacement Preview 8050c3087](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/GmiMcXsoMouUsraqFeUWASFv8ymv) with an isolated synthetic match per Chromium viewport (390×844, 1440×960, 3440×1440). First UI save succeeded without refresh. Stale updates returned 409 and preserved selection. Viewers saw the player without the remark. Removal persisted and disabling sharing cleared the reminder for all three fixtures.
- Visual follow-up for Matchcenter: mobile tab text clips before Mehr and the ultrawide heading sits left of the main column. Manual sign-off pending. Production unchanged.

### 2026-12-13 · Matchcenter navigation and match status
- [Isolated Preview 14e6b4165](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/Dm1gKZJbcvrJKSernpqMwXwwG391) at 320, 390, 1440 and 3440 CSS px in Chromium. Heading and content left edges matched. No tab overflow. Verified Escape focus and Mehr → Teilnahme → Aufgebot. Heimspiel and open status achieved 8.89:1 and 8.73:1 text contrast. The 44 px target check failed for the 42 px Aufgebot tab.
- Local follow-up keeps status pills together, wraps long team names below crests on mobile, removes the duplicate breadcrumb/back link, and sets a 44 px minimum for match tabs. All 39 focused tests and scoped types passed. Local header fixture with placeholder crests verified grouped pills and tab fit at all four widths.
- [Final Matchcenter Preview 4b7859d54](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/6xYYsVqc38zMy6daC3E42Eqe9XCV) verified with a synthetic manager in Chromium at 320×800, 390×844, 1440×960 and 3440×1440. Team names fit, pills stayed together, heading offset 0 px, no duplicate back link or horizontal clipping. Aufgebot, Mehr and Aufbieten measured 44 px. Verified Escape focus return and navigation to Teilnahme and back at all sizes. Pill contrast 8.89:1 and 8.73:1. Production deployment ID unchanged. Fixture used fallback crests. Physical device and owner visual sign-off pending.

### 2026-12-13 · SCE performance baseline and location experiment
- Matchcenter [US comparison](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/7fAAbPcr8iW6Ec1HeAuwQdrsT9vz) and [Frankfurt comparison](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/F3RdBVCYLXpnLGPbtBeA4bLJv1T9) both ran cd3092167 with deployment-only QA credentials and synthetic fixtures. Only the second used the CLI Frankfurt region override. No production changes. Vercel production inspection showed iad1 functions. Neon reports both sportclubevo-production and sportclubevo-acceptance in aws-eu-central-1. Confirm the exact deployment-to-database mapping before any separately authorised change.
- In US Preview, switching between five already loaded Matchcenter panels twice dropped from median 3490.5 ms (4b7859d54) to 116.5 ms (cd3092167). Ten clicks using Chromium, click to selected tab plus two animation frames, not a measure of completed panel API loads. Route requests during clicks fell from ten to zero. Browser history worked. Six panels at 320/390/1440/3440 px had no horizontal overflow or browser errors. Real crest rendering tested with local FC Allschwil and FC Therwil fixture assets. Isolated match used initials shields. Scoped types and 123 focused tests passed. Shared context hook lint finding predates this revision. Review provider and standalone callers together.
- Regional comparison on cd3092167, synthetic manager, three fresh Chromium contexts per deployment, alternating order FRA/US/US/FRA/FRA/US. Direct navigations in order dashboard, teams, match. Timings in ms with uncapped device and network variance.

| Milestone | US East trials | Frankfurt trials | US / Frankfurt median |
| --- | --- | --- | --- |
| Dashboard heading visible | 6091, 4462, 3519 | 3586, 3551, 2746 | 4462 / 3551 |
| Teams heading visible | 2482, 2286, 1755 | 1211, 1146, 677 | 2286 / 1146 |
| Match roster action visible after the above pages | 14217, 13866, 10123 | 1712, 1556, 3862 | 13866 / 1712 |
| Direct roster first in a fresh context, separate series | 13977, 15727, 13588 | 5356, 5522, 2143 | 13977 / 5356 |

- The synthetic user was redirected from Mitglieder. Timings there are excluded. No personal data or real club transactions used. These small samples do not establish production percentiles.
- Local follow-up outside both builds reuses the existing per-request session, overlaps independent shell, dashboard and directory work, batches tenant-filtered player lookups and loads availability alongside the authorised roster. Preserves current permissions. Updated outdated route test paths and pinned the release fixture clock within its validity dates. Scoped TypeScript, 144 squad and 21 dashboard checks passed.
- Next benchmark the combined changes in Frankfurt, profile dashboard data and background route prefetch, and repeat with authorised directory access and realistic rosters. Original performance goals (score target superseded on 15 December 2026) at p75 on representative devices are <200 ms for loaded tab changes, <1.5 s to a useful dashboard and <2 s to an interactive roster. Validate with a larger sample and production observations before scoring the whole application.

## 24-hour clock · 13 December 2026

Local follow-up to 533a896cb. Shared numeric clock entry across 65 input locations and explicit 24-hour display for locale-sensitive formatters. Scoped types, field lint, 45 tests and local Chromium field checks in en-US and de-CH at 320/390/1440/3440 passed. Full signed-in page review and Preview publication pending. No database or environment changes.

### Clock Preview verification · 13 December 2026

[Replacement Preview](https://sportclubevo-webapp-stage-i16zszcxj-mds-projects-462da62c.vercel.app/dashboard/training) 3d711389c supersedes e0dc56a07. Existing values select on focus. Complete invalid times show associated feedback before blur to avoid moving click targets. 46 focused tests and field lint passed. Signed-in Chromium en-US and de-CH at 320, 390, 1440 and 3440 px passed midnight, 23:59, invalid 2500, suggestion recovery, reset, approval history and overflow checks. Four-digit input 79–126 ms, editor DOMContentLoaded 677–3756 ms in these runs. At 390 px two isolated users moved 18:30–20:00 to 19:15–20:45. Original held until approval, self-approval 403, decision 200 in 294 ms, duplicate 409 and persisted after reload. Production unchanged. Physical devices, other forms and visual sign-off remain open. Pitch icon concepts awaiting selection before integration.

## Pitch and venue selection · 13 December 2026

Approved 01 and 05 applied to shared resource identities, planning selectors, search and day planner. Selected pitches keep a checkmark and subtle tint, occupied pitches explicitly show Belegt. White-edition viewport edges use warm sand and the organisational preview inherits the active theme. No change to explicit legacy mode. Local Chromium component fixtures passed at 320/390/1440/3440 in white and legacy themes including click, keyboard search, assignment and overflow. 154 targeted tests passed. Broader checks flagged an unrelated tournament publication assertion and existing effect lint errors in VisualResourceAvailabilityPicker, TrainingSeriesRowContextMenu and OrgUnitContextualPreviewLayer. Signed-in Preview and physical-device review pending. Production unchanged.

### Pitch Preview verification · 13 December 2026

[Protected training Preview](https://sportclubevo-webapp-stage-dyq90pgkn-mds-projects-462da62c.vercel.app/dashboard/training/new) c6934aef8 replaces 4a9542527. Removed empty assignment spacer, shortened the unassigned state under the resource heading, and scrolled the workflow strip horizontally to reveal the active step. 77 focused tests passed. Signed-in Chromium at 320/390/1440/3440 with isolated QA verified the assigned pitch, copper venue pin, warm background, separate dressing-room glyph, open/cancel, and unsaved draft selection by touch and keyboard. No horizontal page overflow. Ressourcen was visible and the unassigned message fit one line at all widths. Picker opening 82–112 ms, editor DOMContentLoaded 801–3347 ms in these samples. No booking writes. Search tested locally only. At 320 px the facility subtitle truncates and the adjacent tab is partially visible. Physical devices, other modules and manual sign-off remain open. No production changes.

### Narrow training layout · 13 December 2026

[Protected Preview](https://sportclubevo-webapp-stage-5sn1sb2yx-mds-projects-462da62c.vercel.app/dashboard/training/new) 7a3208a42 supersedes c6934aef8. Pitch and facility names wrap. The step strip fits whole tabs to the available panel width. 77 focused tests passed. Signed-in Chromium verified two full steps at 320 px, three at 390 and five at 1440 and 3440 on the resource step. No clipped venue names or page overflow in the synthetic fixture. Verified assignment display, venue and dressing-room icons, cancel and draft selection by touch or keyboard. API writes blocked during browser interactions. Picker opening 84–118 ms. First editor DOMContentLoaded 6474 ms, subsequent samples 589–801 ms. Investigate first request independently. No production change. Physical devices and manual sign-off pending.

### SCE Preview workflow · 13 December 2026

For comparable SCE verification runs, publish one protected Frankfurt Vercel Preview by default. The user authorises reusing the dedicated staff_preview_app connection to sce_staff_preview as per-deployment build and runtime variables without a repeat prompt. Keep secrets out of source and logs. This applies only to isolated synthetic QA. Leave shared STAGE, production, external distribution and project-wide settings unchanged.

### Training performance · 13 December 2026

[Frankfurt QA Preview](https://sportclubevo-webapp-stage-l3k2y52we-mds-projects-462da62c.vercel.app/dashboard/training/new) b6d17cea7 compared with 7a3208a42. Started the release check alongside the planner, used one request-scoped permission read keyed by user and tenant, and reused request authentication for governance and draft resume. 108 tests passed, lint and scoped type diagnostics clean. Ten alternating warm authenticated HTML requests per route per revision after a warmup pair gave median editor 280 → 244 ms and new training 145.5 → 121.5 ms. This does not measure full rendering. Chromium editor repeat DOMContentLoaded 423–619 ms. Fresh contexts 2.245–6.130 s, with requestStart 2.784 s and final headers 5.373 s on the slowest. No reliable cold-load gain. Next isolate initial connection, deployment protection and server time via scoped traces before changing shared infrastructure. No production inference. Verified picker open/cancel, draft selection, icons, full step names, participant panel and overflow at 320/390/1440/3440 px using synthetic data with API writes blocked. No booking changes.

## 14 December 2026 · Full release candidate

Include all changes since d4eae0cfc. Preview 752b76f3f on dpl_HzgNF6e1A6tv57RheWUUetE8K3Xd verified Finance bank settings, Raiffeisen instructions and planning-to-reports navigation at 390, 1440 and 3440 px. No live transactions. Temporary QA grants and capabilities removed. Populated planning verified locally only. Final theme indicator scope and route contracts checked locally, 486 passed and 2 skipped. STAGE publishes to FC Allschwil. Never promote the isolated QA deployment. Confirm migrations and live alias before claiming release. Next priority is first-visit latency on dashboard and training, keeping permission and tenant boundaries intact.


### Member import — provider neutrality, canvas and explicit detail review (14 December 2026)
CSV remains the neutral default. Clubcorner is an optional adapter shown only with an explicitly enabled tenant integration (initial SFV binding), never from country. Shared people/member/consent concepts remain independent of provider.

Feature preview f8240e0 passed the full Clubcorner CI suite and deployed background review: both source views now inherit the shared fixed tactics canvas. Previous signed-in checks covered 53 synthetic members, three team choices, recheck, pagination, invalid files and recovery across five viewport sizes, with no horizontal overflow and no record creation.

Next implementation adds explicit source membership category choices, per-person entry dates and existing guardian person selection/search. All decisions are revalidated against the upload and tenant snapshot; existing membership status and guardian relationship/primary conflicts remain unresolved. Guardian candidates are capped to 100 search matches plus current page selections; export contact data is not returned. No new guardian creation or import execution is exposed. Native checks: 44 passed. New UI/action/integration checks and deployment are pending CI.

Remaining: guardian creation/new imported guardians, trainer/staff/organisation function review, distinct provider namespace, final confirmation and isolated execution, contact synchronization/history, original-file verification and consent. Dedicated provider configuration is needed as more adapters are added. Performance and final quality acceptance remain unverified.


### Member import — explicit guardian creation and function review
Baseline f2dc20f: Clubcorner CI and both governance workflows passed, but Vercel failed at ClubcornerDetailReview.tsx:35 (TS2367, membership review state inferred away). Read the signed-in Vercel build page after connector team-scope denial. Corrected empty-array membership status branching and expanded tsconfig.clubcorner.json to include rendered import components.

Current increment: explicit new guardian drafts with separated names and optional manually entered email; one draft may be deliberately reused by several children. Existing/imported/same-draft name collisions require review; no automatic name/mailbox merge. Validated original source slots, tenant scope, used drafts, and bounded metadata. Worker creates new guardian people and all child links inside the same serializable graph transaction, with no user/accounts/permissions. Added real PostgreSQL rollback and replay cases (await CI).

Explicit independent trainer/staff roles and organisational function/referee mappings now use canonical values and current active tenant organisation units. Choices reset on source edits and are revalidated on each request. Generic CSV stays the default; provider-specific rules remain in the adapter.

54 native checks passed. UI/action/projection/snapshot and PostgreSQL checks, expanded component typecheck and Vercel build await CI. Next: construct the server graph from validated choices, wire final confirmation under isolated acceptance policy with a separately configured Clubcorner source namespace; then contacts/history/consent. The public workflow is still read-only. No shared migration, real import or release performed.


### Member import — final review and isolated execution wiring
Baseline 15871df: Vercel succeeded; all 40 import tests, native checks and PostgreSQL exercises passed. Expanded dedicated component typecheck failed only because it omitted the repository's types/next-auth.d.ts augmentation. This increment includes that existing declaration.

Connected reviewed CSV data to a server-built graph, read-only canonical review and digest-bound confirmation. Every request reauthorizes the current actor/tenant and reopens/revalidates both files and choices. Execution additionally requires organisation view/manage permissions. Client-supplied graphs, actor IDs and source namespaces are never accepted. Changed source/targets/actor/date invalidate confirmation; committed exact retries recover safely even after a guardian now appears in the tenant snapshot.

Execution is disabled by default and in production. Acceptance requires VERCEL_ENV=preview, the existing feature branch, SCE_CLUBCORNER_ACCEPTANCE_ENABLED=true and SCE_CLUBCORNER_ACCEPTANCE_TARGET binding tenantId, the actual Clubcorner clubNumber, exact databaseHost and a dedicated sce_clubcorner_acceptance_* database name. The DATABASE_URL host/name must match, with a Neon host. Do not infer Clubcorner source namespace from country or SFV API IDs. No live binding or database migration was configured in this increment.

UI includes final counts, explicit approval, stale/blocked feedback and committed/replayed success. Metadata edits/file changes clear approval. Its scope is identities, memberships, guardian relationships and team/organisation assignments; additional export contact/address synchronization remains excluded and is stated before confirmation. No accounts, invitations or publication rights are created.

65 local native checks passed. Added public-action permission/environment tests, confirmation UI cases and actual CSV-to-confirmation PostgreSQL checks covering read-only review, commit, exact replay, permission denial and rollback after a late assignment failure. New CI/build results remain pending. Next: verify CI, configure the isolated acceptance binding and synthetic UAT; then full contact/address synchronization, run history and consent.


### Member import — contact provenance and completed history
Baseline 1003f63: 42 Vitest tests passed; one new action suite failed initialization because several vi.hoisted declarations shared a statement. The actual CSV-to-confirmation PostgreSQL test, rollback/replay checks, lint and dedicated typecheck passed. Corrected the hoisted mock setup.

Current increment adds provider/country-neutral private contact snapshots and an explicit new-only/fill-empty policy. Own directory email/phone/address fill new profiles; existing fields are never overwritten. Existing partial addresses stay together. No guardian mailbox or ambiguously owned mobile number is inferred as a child's own contact. Both directory and matched player-export contact variants are retained through a strict allowlist, including business values, address additions, region and original guardian slots. AHV, J+S and unrelated notes are excluded.

Contact versions, profile fills and import summary counts are written in the same graph transaction. Source lookups are indexed by external record; profile patches use one parameterized batch update. Private source records are loaded on demand in the person's contact workspace and require fresh people.contact.view. Completed import history requires fresh import access and people.audit.view, exposes counts only and uses bounded composite-cursor pagination. Generic CSV and international tenants are unaffected by Clubcorner-specific rules.

72 native checks pass locally. Added private-read permissions/state tests, contact-fill preservation/rollback and composite-tenant FK database cases, plus a disposable transaction that verifies the exact additive migration DDL. CI/build and deployed review are pending. The migration is prepared only; no shared database was changed.

Acceptance setup: Neon acceptance project is visible; no dedicated Clubcorner target is configured. Vercel team grant remains unresolved (team authorization endpoint returned not found). User said they will enable team access; this is not yet verified. Continue independent code/CI work meanwhile. Next: CI fixes if needed, isolated acceptance binding/migrations and synthetic UAT, guardian source-contact reconciliation where explicit choices are still needed, failure-attempt history and consent/email workflow. Do not infer consent from contact values.


### Member import — verification closure fixes
Baseline 247c7ac: 72 native and all 53 Vitest cases passed. Exact additive migration, contact/profile fill preservation, tenant-FK, replay and late rollback checks passed against disposable PostgreSQL. Scoped lint passed. Remaining failures: two nullable timezone assignments in the source/history components; design governance rejected the raw confirmation checkbox.

Corrected both timezone boundaries with UTC fallback when tenant timezone is unset. Replaced raw approval input with the canonical SwitchToggle; retained the shared switch thumb size inside import cards and updated approval/nullable-timezone tests. Local complete governance execution is blocked by absent clsx/dependencies; full verification runs in CI. No acceptance/release scores are inferred from code.

Vercel connection was rechecked: no teams are visible and MD project access remains forbidden. The team ID was verified against the deployment bot comment, so it is not a guessed identifier. User has said they will enable access; completion is not yet confirmed. Do not repeatedly request the same permission or modify another project's configuration.


### Consent decision foundation and verified import baseline
49d4bd3 passed import verification, route governance, design governance and Vercel. Baseline includes 72 native cases, 53 Vitest cases and actual migration/identity/member/contact PostgreSQL tests. Final visual/performance/UAT gates remain unverified.

Reviewed the original initiative requirements: nine independent consent purposes, initially pending for FC Allschwil; no imported photo permission exists. Added an internal provider/country-neutral decision core with exact tenant/subject/version/wording/authority-evidence binding, per-purpose sequence/withdrawal handling and a minimal media projection. Twelve new native cases passed. See SCE-CONSENT-DECISION-CONTRACT.md for boundaries and official Swiss source references. This is PKG-04 foundation, not a completed consent module; no public submission endpoint, verified-authority issuer, database migration or email sending was added.

Vercel connection still reports no visible teams; deployment configuration remains blocked pending the user's team grant. Original CSV byte-level verification was attempted privately: Library text retrieval is unsupported for these files and the signed download failed on host DNS. Stopped transfer recovery, removed temporary helpers and did not download or commit any source rows. Preliminary member counts remain unverified.


### Consent storage foundation — 14 December 2026
- c713573: import verification, route lifecycle and design governance all passed.
- Additive PersonConsentTemplateVersion, PersonConsentAuthorityEvidence and PersonConsentDecision schema/migration prepared; composite tenant/person/template/evidence constraints, append-only history and draft/approved/retired lifecycle.
- PostgreSQL DDL regression exercise added to disposable CI; pending new revision verification. No shared migration applied and no public write endpoint enabled.
- Remaining: authenticated approval/verification/decision services, sequence allocation and replay comparison; public-link/guardian workflows, media permissions/projection, delivery previews and approved campaign.
- Vercel connection still returned zero teams on access recheck. Original CSV verification remains blocked by download DNS. No production actions, real import or campaign.


### Consent internal write services — 14 December 2026
- cdd1fee passed all three CI workflows, including the seven consent DDL subcases.
- Internal template approval and single-purpose decision services added with operation-specific authorizer dependency, active tenant actor, exact wording validation, actor-bound evidence, serializable subject locking, bounded conflict retries and exact request replay comparison.
- Nine native service checks pass locally. Six disposable PostgreSQL service cases added for concurrent replay/sequence allocation, scope and rollback; pending new revision CI.
- No production authorizer or public API is wired. Proof issuance/policy validity, atomic multi-purpose submission, permission integration and guardian/public-link workflow remain. Shared database, real imports and mail remain untouched.


### Atomic consent submission and session access — 14 December 2026
- b3e5d0e: all three CI workflows green, including six real Prisma service subcases.
- Added atomic 1–9 purpose submission with whole-request replay comparison; single-purpose API delegates to the same transaction.
- Dedicated consent permission constants and internal signed-in authorizer/factory added. Fresh active-tenant/RBAC checks, live active membership/user, canonical active Person and impersonation rejection. No default role grants, reconciliation, public route or shared database write.
- Fourteen write-service + six session-access native checks pass locally; two more real PostgreSQL cases added for whole-set concurrent replay and batch rollback, pending new CI.
- Remaining: verified public capabilities/proof issuance and validity policy, consent role provisioning, public/guardian form, media projections and delivery previews. Vercel access and original CSV verification still unresolved.


### Consent invitation and authority boundary — 14 December 2026
- bc01f9c: all three CI workflows green, including atomic whole-set replay and real multi-insert rollback.
- Added tenant/subject/responder/template-bound invitation model/migration: random opaque 256-bit tokens, stored hashes only, explicit expiry up to seven days, immutable bindings and one-way revocation.
- Added internal issuer with dedicated consent.link.issue permission and read/verification boundary. Link possession is insufficient; independent short-lived verification and exact actor/child/template evidence binding are required. No public endpoint, identity provider, delivery or real invitation enabled.
- Eight native link cases added, plus dedicated permission test; two DDL cases and one real Prisma linkage case added for new CI.
- Next: connect vetted proof verification/validity policy and atomically recheck link/verification state in decision submission; then account-free guardian/public forms, media views and delivery previews.
- Shared databases untouched. Vercel access, source CSV verification and final quality gates remain open.


### Verified invitation submission bridge — 14 December 2026
- 1209377: all three CI workflows passed, including invitation DDL and real link/evidence checks.
- Internal verified-invitation submit orchestrator derives identity/template/evidence only from independently verified server bindings.
- Transaction gates lock and recheck invitation binding, expiry, revocation and verification deadline before/after writes and replays; failures roll back all selected purposes.
- Two native transaction-gate and two public boundary-denial cases added; three real Prisma cases added for spoofed form IDs/replay, revocation before transaction and expiry after actual inserts. New revision CI pending.
- No public endpoint or verifier provider enabled; no role grants, shared migration, real import or invitation sent.
- Next: vetted authority verification/proof policy and actual guardian/account-free form integration, then media permissions/views and delivery previews. Vercel team access and original CSV checks remain unresolved.


### Consent form component — 14 December 2026
- 3c0da6f: all three CI workflows green, including linked submission race/rollback coverage.
- Added reusable account-free ConsentForm component with verified-only identity projection, nine explicit purpose choices, exact approved wording, review, retry-key stability, memory-only drafts, session reset and private-data-free unavailable/receipt states.
- Withdrawal-only mode cannot grant consent; no-change purposes are not submitted.
- Three pure draft checks pass locally; eleven Vitest interaction cases added to import/consent CI. UI types/lint/DOM and actual deployed visual/performance acceptance pending.
- No public route/provider/action or real delivery enabled. Next: vetted proof issuance/authority validity policy, server-derived form view and route integration, then media permission views and delivery previews.


### Consent proof issuance and server form projection — 14 December 2026
- ae955d1: types/lint/DDL/Prisma and governance passed; form Vitest selectors failed by including the privacy details group. First test-only fix 958660d reached 10/11 form cases; remaining zero-match getAllByRole assertion corrected in this package.
- Internal authority issuer added under explicit consent.evidence.verify, with separately trusted verification, named reviewer, hashed proof reference, bounded stored validity, exact concurrent replay and post-verification invitation/wording rechecks.
- New nullable reviewer/expiry columns preserve legacy records; no backfill infers authority. Public access excludes legacy/expired proofs and submission gates recheck persisted expiry.
- Server form projection returns authorised names, tenant and exact wording only; shared view type replaces component-owned DTO. No public route/provider/delivery is enabled.
- All 63 native consent checks pass locally. New schema/type/DOM/DDL/Prisma checks pending CI; no shared migration applied.
- Remaining: actual reviewed identity/guardian verifier policy/provider and public route/action, tenant logo/public shell, token transport/throttling, role provisioning, media views, delivery previews and final deployed quality gates.


### Public consent request boundary and synthetic preview — 14 December 2026
- Owner choice confirmed: email code + explicit authority declaration; ambiguous/disputed cases require club review. Do not equate mailbox access or imported guardianship with authority.
- Added strict provider-independent public HTTP handler: configured origin, POST/JSON, 16 KiB streamed body limit, strict fields/purpose scope, mandatory shared-throttle dependency, private/no-store responses and minimal receipts.
- Added /sce-preview/consent with fictional people, demonstration wording and simulated saving/retry only. No real API/database/email calls. Actual public consent collection remains disabled.
- Six HTTP native checks pass; two preview DOM cases added. Generated route registry adds exactly this preview, with existing entries unchanged; local route governance passes.
- Next: implement email challenge/session plus declaration/review policy, wire concrete public route and shared throttling, then media views/delivery previews and deployed acceptance.


### Consent mailbox codes and onboarding lifecycle — 14 December 2026
- Added account-free mailbox challenge service: canonical responder email only, explicitly enabled delivery adapter, shared-throttle dependency, 60s database resend cooldown, scoped HMAC codes, ten-minute expiry, five committed attempts, single-use verification and hashed short-lived mailbox sessions.
- Mailbox possession remains separate from guardian authority and consent decisions. No mail/provider/public route is enabled, no accounts/roles created and no actual delivery performed.
- Added challenge schema/migration and disposable DDL/Prisma coverage for immutable binding, persisted attempts, one-use sessions, resend invalidation and concurrency. New CI pending.
- New owner requirement: new-player/new-parent consent belongs in standard onboarding. Seasons do not reset completed choices or trigger yearly campaigns. New guardians verify separately; version/purpose changes renew requests; missing contacts and disputes go to staff, with disputed publication review.
- Pure onboarding planner uses season-independent task keys; five checks pass. Seven email-code native checks pass. Actual registration/import/manual-create hooks, outbox/reminders and multi-child household entry remain to integrate.
- Next: declaration/exception-review policy and persisted authority workflow, secure cookie/public route wiring, shared throttle/delivery test adapter and household flow, then media read model and acceptance.

- Consent evidence requirement added by owner: server UTC time, verified responder/child and exact authority declaration/wording/choice snapshots, supporting validated trusted-edge IP with restricted encrypted audit handling and justified retention, immutable history and an exportable verifiable receipt. Do not label ordinary OTP/typed-name/audit logs as a qualified signature. Actual evidence metadata/seal/export integration remains to implement.
- c5347fa import/consent pipeline passed, including all form/preview UI cases. Its two governance jobs failed only on the previous exact introduced-route count. Update the explicit expected set to include /sce-preview/consent and assert the preview remains unverified/exempt, while keeping all existing authenticated verification assertions.


### Verification-code handoff safety — 20 December 2026
- Synthetic regression reproduced on STAGE d50d605f: a code prepared in the database could reach the provider after the bound responder email changed or the invitation was revoked. Verification would reject later, but the stale handoff was still possible.
- Recheck the exact tenant, invitation, subject, responder, approved/retired template wording, challenge/code/recipient binding, active address, pending unused state and effective expiry in one bounded serializable read after preparation and immediately before handoff. A shortened expiry, invalidated challenge or failed check stays fail-closed. Keep existing verification, cooldown, authority and delivery enablement unchanged. The small gap between final read and external handoff cannot be atomic across systems.
- 12 local native tests pass (including post-commit changes, expiry crossing and serialization retry); added disposable PostgreSQL change-after-commit test. No real address, provider, secret or hosted application access used. CI and exact Preview pending. Additional-address verified authority routes, hosted combined acceptance and policy/provider/retention approvals remain open.

### All-member authority declaration and review — 14 December 2026
- Owner clarification: applies to ALL members, not just children. Self declarations for members able to act for themselves; separate representative checks where needed. One tenant/person consent profile across roles. Privacy notice acknowledgment remains separate from optional media permission and cannot condition membership.
- Added versioned immutable authority policies, mailbox-bound immutable declarations, server assessment/typed-name/intent/time snapshots and append-only named staff reviews.
- Uncertainty/objections/subject-rights questions route to review. WAITING_REVIEW prevents repeated submissions from creating review loops. Every approval explicitly resolves authority, objections and subject-rights checks; no media permission is granted by declaration/review alone.
- Added pure policy/native service tests, adult self-onboarding case, disposable DDL and Prisma declaration/review integration tests. Local executor became unavailable before these checks could run; new CI pending.
- db60af7 governance jobs passed. Import verification exposed P2010/40001 raw row-lock serialization and unknown challenge-ID typing; shared bounded retry classification and explicit type guard fixed, with dedicated tests. Unrelated SQL failures stay non-retryable.
- Next: explicit approved-policy provenance for automated proofs, concrete rights/representation policy and declaration UI, secure cookies/public route/household flow, publication holds/conflicting responder choices, receipt/seal/IP evidence, onboarding outbox/reminders and delivery previews.
- No shared migration, real data import, real mail, production release or new permission grant.

### Returning mailbox authority review — 20 December 2026
- Confirmed synthetic regression on STAGE d50d605f: a newly verified but different mailbox could reuse an earlier staff authority review because only tenant, subject, responder and policy version were checked. Imported contact hints must not extend verified authority.
- Preserve the latest exact tenant/subject/responder/policy wording review and require matching historical and current verified challenge recipient hashes and secret version, exact invitation/challenge IDs and verification times. Keep a fresh same-address session eligible after resend invalidates old sessions. A changed address, missing retained evidence or mismatch requires new staff review; unresolved objections remain globally held. No guardian assignments, no new identities or decisions.
- 16 scoped native checks pass; disposable PostgreSQL scenario added with initial hold, staff review, verified same-address resend and changed-address hold. No database schema or live policy changes. CI pending. This is a prerequisite, not additional-address invitation routing. Reviewed current-source address binding and combined hosted acceptance still open; retain owner policy/provider/retention and release gates.

## 14 December 2026 · Delivery order after STAGE d3f334363

1. Confirm live domain and build identity. Smoke-test logged-out entry and protected redirects. Keep authenticated UAT separate.
2. Performance. Measure first and repeat login, dashboard and training loads on the same Frankfurt Preview setup. Dashboard translations, shortcuts and secondary reads now start together locally. 227 dashboard tests passed. Measure latency and database load before further promotion.
3. Spielbetrieb. Extend the training request workflow to matches, tournaments and club events. Prioritise nearby dates within two hours of the original time. Check people and places, recheck conflicts on coordinator approval and leave the original reservation intact on rejection. Keep 24-hour time.
4. Members and teams. Verify 1,000-person imports, duplicate handling, guardians, multiple team assignments, directory filters, staff permissions, squad transfers and availability notes.
5. Finance. Exercise populated planning, two-user approvals and 800-member fee batches. Complete Swiss QR validation and the Raiffeisen pilot before live automatic matching or reminders. Tulip Digital remains deferred.
6. Communication. Check calendar add, replies, proposed times, sender identity and club branding across Outlook, Gmail and Apple Mail.
7. Documents, sponsoring, governance, website, InfoBoard and administration. Review accessibility, visual states and performance page by page on mobile, desktop and ultrawide. Target 9.5/10 for UI and usability and 9/10 for performance.

### Release confirmed · 14 December 2026

STAGE fast-forwarded 103 commits to d3f334363. [Production deployment](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/9m7D4QXw7WQTZG3gcV5S7fECojq4) Ready and verified on fcallschwil.sportclubevo.com. Read-only Finance redirect reached branded login with HTTP 200 and no overflow at 390, 1440 and 3440 px. No signed-in production UAT. All 12 migrations applied with zero unfinished and unchanged user and tenant totals. Older unmatched migration history remains. Individual permission reconciliation timed out twice. Two aggregate checks confirmed 3,080/3,080 required assignments. Optimise reconciliation before next migration. Dashboard changes d47af7912 remain local.

### 14 December · Dashboard speed

[Preview ed1a2d27d](https://sportclubevo-webapp-stage-1s485crx7-mds-projects-462da62c.vercel.app/dashboard) verified on three widths. See [measurements](PAGE-QUALITY-ROADMAP.md). Prioritise first authenticated request timings, populated agenda and other role-gated creation flows. Production unchanged.

### 14 December - Shared navigation performance

[Preview eef0f152c](https://sportclubevo-webapp-stage-jgrar3plc-mds-projects-462da62c.vercel.app/dashboard) verified across three widths. [Results and next steps](PAGE-QUALITY-ROADMAP.md). Follow up on first authenticated request timing, desktop variability, populated agenda and broader route coverage. No production changes.

### 14 December - First visit remains open

[Candidate d995b7df3](https://sportclubevo-webapp-stage-c6511iprj-mds-projects-462da62c.vercel.app/dashboard) and [paired comparison](PAGE-QUALITY-ROADMAP.md). Keep lazy engine startup. Next isolate protected Preview overhead, measure real cached reloads and reproduce the phone shift with a populated agenda. No promotion.

### 14 December - Vereinsleitung and dashboard

[Isolated Preview 961ebf9c3](https://sportclubevo-webapp-stage-681kfgc9c-mds-projects-462da62c.vercel.app/vereinsleitung). Query batching and responsive card checks completed. [Verification record](PAGE-QUALITY-ROADMAP.md). Pending signed-in performance, permitted and denied sessions and dashboard first visits. No production changes.

### 14 December - Signed-in dashboard and Vereinsleitung

[Preview 961ebf9c3](https://sportclubevo-webapp-stage-681kfgc9c-mds-projects-462da62c.vercel.app/vereinsleitung) passed allowed, denied and revoked access checks. [18 visit measurements](PAGE-QUALITY-ROADMAP.md). Next measure populated records and first request delays. No temporary grants remain.

- 2026-12-14 · [Performance manifest](PERFORMANCE-MANIFEST.md) applies to all modules. Sitzungen remains below target. Verify local 0987486db with and without task access in isolated Preview, investigate initial loads and ultrawide frame gaps, then repeat with populated lists. See [measurements](PAGE-QUALITY-ROADMAP.md#2026-12-14--sitzungen-and-traktanden-performance).

- 2026-12-14 · Replacement ca11d3f82 verified reader navigation and agenda across three widths. [Measurements](PAGE-QUALITY-ROADMAP.md#2026-12-14--replacement-meetings-preview). Remaining work includes variable mobile entry and layout shift, manager and task-authorized flows, cold traces and physical device verification.

- 2026-12-14 · [Meeting entry results](PAGE-QUALITY-ROADMAP.md#2026-12-14--meeting-entry-and-task-permissions) on 92b47c149. Header stability, private creation and task access verified in synthetic Preview. Keep the cold first mobile request, slow desktop response tail, physical device validation and ten baseline sidebar test failures open.

- 2026-12-14 · [Server startup and delivery](PAGE-QUALITY-ROADMAP.md#2026-12-14--server-startup-and-delivery). Use b247aca3f for QA. The later placeholder experiment was reverted locally. Keep cold startup open, correlate server phases with final response headers and first real row. Validate device performance before assigning 9.5.

- 2026-12-14 · Cold startup remains open after 2d6ddb8bd. See [meeting measurements](PAGE-QUALITY-ROADMAP.md#2026-12-14--meeting-startup-trial-2d6ddb8bd). All three first-after-idle LCPs exceeded 2.5 s. Separate browser connection setup from database client initialization before scoring 9.5. No promotion.

- 2026-12-14 · Keep 2d6ddb8bd for meetings. Membership trial reverted after mobile and desktop slowdowns. Compare cold startup with reused browser connections, recording pre-DNS time separately. [72-visit evidence](PAGE-QUALITY-ROADMAP.md#2026-12-14--cold-initialization-comparison). 9.5 remains open.

- 2026-12-14 · [Connection reuse and pool trial](PAGE-QUALITY-ROADMAP.md#2026-12-14--connection-reuse-and-pool-trial). Keep 2d6ddb8bd. Reverted five-connection experiment. Trace access and tenant reads separately before changing pool settings. Cold target open.

- 2026-12-14 · [Shared membership trial](PAGE-QUALITY-ROADMAP.md#2026-12-14--shared-membership-and-cold-start). Keep 908ab7a8a in Preview only. Median parallel LCP improved but p75 reached 2588 ms. Separate first session initialization from browser rendering before deciding on release.

- 2026-12-14 · [Meetings rendering comparison](PAGE-QUALITY-ROADMAP.md#2026-12-14--meetings-rendering-comparison). Reject c40f6d067 and 6f145cb39. Keep 908ab7a8a as development reference, 2d6ddb8bd as control. Isolate load generation from foreground paint before further changes.

- Meetings performance follow-up · [isolated load](meeting-isolated-load-2026-12-14.csv). Measure first database connection on hot workers separately from cold starts. Recheck all widths including confirmed ultrawide cold and distinct synthetic accounts before scoring.

- Independent meetings sessions verified. [Cold evidence](meeting-independent-2026-12-14.csv) rejects both startup trials. Next benchmark a smaller client with equivalent live authorization.

- [Multi-club capacity and recovery](CAPACITY-READINESS.md) pending. Compact client stays QA only until typed read coverage and cold end-to-end budgets pass.

- P0 capacity follow-up. Reduce 24 local checkouts per list read, enforce tenant fairness and test bounded read backoff. Organize an approved hosted capacity test before claiming a concurrency limit.

- 2026-12-14 · [Meeting read capacity](CAPACITY-READINESS.md) passed four local 100-request bursts with synthetic sessions. Pending sustained mixed traffic, restricted-club load and multi-instance checks before rollout.

- 2026-12-14 · [Mixed capacity trial](CAPACITY-READINESS.md) passed 300/300 reads and 642 regression checks. Warm p95 passed. Fresh application pool missed 750 ms. Next isolate connection latency before full-page testing.

- 2026-12-14 · [Cold pool and full-page checks](CAPACITY-READINESS.md) · 44,623 reads passed in 60 s locally. Isolated Preview 37b6d0060 had 3 LCP misses in 24 loads. Trace the first Dashboard document and repeat with populated clubs before scoring.

- 14 December 2026 · [Page performance roadmap](PAGE-QUALITY-ROADMAP.md) · Preview d5b2abe81, 54 authenticated observations. Open mobile Dashboard shift, first paint and repeat timing, 60 inherited Matchcenter failures.

## 14 December 2026 - Preview performance follow-up

[Dashboard, Finance and Matchcenter evidence](PAGE-QUALITY-ROADMAP.md). Layout shift cleared in synthetic checks. Keep 9.5 pending for first and repeat paint, populated match interactions, cold instance attribution and device checks. No promotion.

## 14 December 2026 - Dashboard delivery

[Frankfurt evidence](PAGE-QUALITY-ROADMAP.md). Same-tab repeats meet the lab budget. Keep cold first paint, new-tab latency, the inherited navigation checks and device interaction verification open. No production promotion.

## 14 December 2026 - Dashboard startup trial

[Preview evidence](PAGE-QUALITY-ROADMAP.md). Recheck cold starts with correlated request and browser traces. Desktop and ultrawide new tabs remain over budget. Keep the reader comparison confined to Preview.

## 14 December 2026 - Dashboard startup follow-up

Keep 9.5 open. Trace server response chunks through first paint and asset execution on multiple fresh instances. Repeat protected new-tab checks with order balanced and collect interaction latency. See [startup comparison](PAGE-QUALITY-ROADMAP.md#14-december-2026---dashboard-startup-isolation).

## Dashboard shell trial - 14 December 2026

Keep early streaming opt-in only. Profile browser pre-send time, response chunks, CSS and long tasks. See [trial results](PAGE-QUALITY-ROADMAP.md#14-december-2026---dashboard-shell-streaming-trial).

## 14 December 2026 - Resume product delivery after performance work

Last recorded production release d3f334363. Signed-in UAT still open. [Dashboard evidence](dashboard-e541fa15b.csv) and [capacity report](CAPACITY-READINESS.md). No promotion of performance trials.

1. Close cold-start and Dashboard first-visit gaps alongside product work. Check Vereinsleitung tasks and meeting creation and permission reconciliation.
2. Next product milestone is Spielbetrieb. Extend training rescheduling to matches, tournaments and club events. Suggest nearby days within ±2 h of the original time. Recheck people, facilities and buffers on coordinator approval. Keep the original booking until approved. Verify notifications and history.
3. Close member and team acceptance with 1,000 people, duplicates, guardians, multi-team assignments, staff permissions, transfers, private notes and season rollover.
4. Exercise Finance with populated planning, two-user approvals, 800 member fees, group rates, Swiss QR validation, reconciliation exceptions and reminders. Pilot Raiffeisen first. Tulip Digital deferred.
5. Verify email invitations, replies and calendar links in Outlook, Gmail and Apple Mail. Continue with documents, sponsorship, volunteers, publishing, InfoBoard and administration at all three widths.

## Matchcenter · 15 December 2026

- Follow up cold mobile paint and intermittent slot visibility, planner drag and drop, concurrent resource edits and external notifications. Verify the existing planner theme test independently. Expand coordinator requests to tournaments and club events. See PAGE-QUALITY-ROADMAP.md for isolated Preview evidence.

## 15 December 2026 · Spielbetrieb follow-up

- Profile cold club event editor and initial availability load. Verify large invitee lists and permissions with synthetic people. Recheck the eight existing failures separately. See [page quality evidence](PAGE-QUALITY-ROADMAP.md).
- Define approval semantics for recurring, multi-day and all-day events and tournament fixtures with fixed times before extending moves to those cases. No speculative hold or automatic external notification in this change.

## 15 December 2026 · Club event performance after large group verification

- [Preview evidence](PAGE-QUALITY-ROADMAP.md) covers 1,000 direct invitees. Profile the interval between first byte and editor delivery with separate function initialization, query, serialization and hydration timing. Repeat cold mobile trials, desktop wheel traces and touch input on physical devices before rating. Preserve the eligibility checks and original booking. Team and role expansion at equivalent scale is still open.

## 15 December 2026 · Editor performance follow-up

Desktop scroll lab budget passed. Trace first mobile streamed response chunks against runtime initialization, session and database connection timestamps. Recheck repeat ultrawide LCP, communication tab and physical touch devices. See [measurements](PAGE-QUALITY-ROADMAP.md).

## 15 December 2026 · After club startup trial

Keep shell streaming opt-in. Compare server response flush and browser HTML arrival using matched deployments and cold worker samples. Profile participation list first fetch and desktop scroll variance. See [trial timings](PAGE-QUALITY-ROADMAP.md).


## 20 December 2026 — Stop outstanding initial invitations for an answered subject

Original invitation handoff additionally revalidates the exact live recipient, tenant/subject/responder, approved template and wording, current self route or existing association, authority holds, response, reviewed queue entry and immutable approval after claiming. The ownership CAS binds the reviewed queue and lease fields. Changed evidence holds; unavailable reads wait without spending an attempt; existing uncertain attempts remain recorded. Synthetic regressions cover a changed mailbox and removed association in disposable rows and other stale-bindings in native tests. This narrows (not eliminates) the external handoff race; no provider is activated.

P0 safety increment, based on STAGE d50d605f: existing original-invitation handoff now checks for any recorded media decision for the same tenant, subject and exact approved wording before claiming the delivery and again after claiming, before attempting provider handoff. This preserves independent sibling decisions at a shared address, current authority and explicit review requirements, and reminder recipient evidence. A newly answered subject holds the row; an unavailable post-claim check waits and restores the pre-claim attempt ledger; stale ownership cannot overwrite a successor. No transport configuration, contact-route expansion or guardian assignment change. Six focused native regressions and the disposable PostgreSQL campaign lifecycle cover the gate with a fake handoff. See quality register for local timings. The multi-address route model, unresolved identity review, current-source reconciliation and final policy, provider, retention and release approval remain separate P0 items. Concurrent response immediately after the final read and already handed-off provider messages cannot be recalled by this guard. No production, live imports or sending.

## 20 December 2026 — Renew campaign approval after an answered subject is held

Final handoff clock follow-up on #1056: original and reminder delivery now check the invitation expiry, review deadline, lease deadline and retry window together using one final clock observation after the ownership write, with no asynchronous gap before the provider call. A missed deadline or unavailable/regressed clock releases the unsent claim using the appropriate existing hold/wait path; it cannot be recorded as an uncertain new provider attempt. Previous uncertain attempts and provider keys remain unchanged. The synthetic boundary and invalid-clock regressions exercise both delivery types, with no provider access or new permission.

Confirmed regression on #1056 e45a0eff: an initial response-held delivery blocked fresh approval of an unanswered sibling after the 30-minute review expired. The queue now derives ANSWERED only from a durable initial HELD row with an exact tenant/subject/template/wording media decision, after the existing active-link, authority, relationship and contact checks. A grouped read is bounded by the held-subject count; no email-based authorization. Shared selection rules between server and UI exclude only confirmed answered rows and sent rows from renewal, retain generic holds, explicitly audit just the remaining eligible IDs, and keep the durable state, prior attempts and history unchanged. The user still confirms approval and separately initiates sending; no new transport/permission/guardian mapping or migration. Local red/green tests and fake-handoff rollback fixture cover the exact shared-mailbox case. The #1054 contact action changes locally compose without conflict. Operational policy/provider/retention approval, multi-address verified authority and isolated hosted acceptance remain open. See page quality register and #1056 CI; no real imports, sending, STAGE merge or production release.

## 15 December 2026 - Consent campaign recovery

Expired worker claims can be reviewed and resumed with existing provider idempotency and retry limits. Queue approval requires a recorded reviewer; unknown delivery states cannot send. See docs/integrations/SCE-CONSENT-CAMPAIGN-DELIVERY.md for local evidence and remaining lifecycle gaps. Current-head CI, durable preparation intent, immutable approval history, live configuration, source resolution and deployed acceptance remain open. Live sending disabled; no STAGE merge or promotion.

Focused `tsc --noEmit -p tsconfig.clubcorner.json` and changed-service ESLint completed successfully for this recovery increment. All 36 targeted native/UI checks pass locally. CI for code revision 55b88ea3 is in progress.


## 15 December 2026 - Atomic consent campaign preparation

Whole invitation/reminder lists now commit atomically and persist exact-set fingerprints/counts. Incomplete or legacy queues cannot be approved/sent; changed-key requests fail and exact retries reuse the committed list. 223 native + 40 UI/service checks, focused TypeScript, lint and schema validation pass locally. Actual PostgreSQL rollback/concurrency and DDL checks are in CI, pending execution. Keep approval audit history, cancellation recovery, live configuration, source resolution, deployed acceptance and independent performance verification open. See docs/integrations/SCE-CONSENT-CAMPAIGN-DELIVERY.md. No live import/delivery or promotion.


## 15 December 2026 - Consent approval audit and recovery

Implemented append-only approval/cancellation events, idempotent approval requests that preserve expiry, matching audit checks before sending, an authorized latest-50 history viewer and cancellation-only queue recovery without current mail configuration. Never-attempted links remain cancellable; attempted/uncertain delivery remains protected. 234 native + 44 UI/service checks pass locally, along with schema validation/client generation. Focused TypeScript/lint completion and current-head PostgreSQL/CI are tracked in the integration report. Eight synthetic component renders at 320/390/1440/3440 px passed overflow/control/privacy checks; full authenticated visuals and independent 9.5 performance remain Unverified. Prior 3227b081 passed all CI. Next: exact live configuration, migration plan, source exception decisions and deployed acceptance. Live import and sending remain disabled; no promotion.


## 15 December 2026 - Release configuration and isolated acceptance

Audit/campaign checkpoint d9f074616 passed all CI after correcting explicit parameter types in the SQL test fixture. Applied eight committed additive migrations only to the verified one-tenant synthetic database sce_consent_acceptance_20261215 on br-silent-truth-b21et4s2; confirmed preparation columns, routing/audit tables and immutable audit triggers. Deployed synthetic public key registry responds. Browser project inspection found only existing synthetic consent settings; no live consent/outbox or Clubcorner configuration in that project's list. Added production public receipt-key publication independent of mail activation and a redacted offline configuration checker. Nineteen focused local checks pass; workspace disconnected before final local types/lint completion. See docs/integrations/SCE-CONSENT-RELEASE-READINESS.md. Next: isolated full-app staff/session fixtures plus synthetic campaign adapter, deployed UAT, real source/policy/provider/key/retention decisions and a reviewed shared migration/release plan. All live gates remain disabled.


## 16 December 2026 — Deployed consent campaign acceptance

Preview Dvrsduer291rjJ8cCvuQYboH5XbH (a0251b8f) is Ready. Signed-in synthetic preparation, explicit approval, reload recovery and cancellation passed; cancelled payload was cleared, link revoked and attempts remained zero. Directory-only and revoked-membership access checks passed. Corrected synthetic authority policy missing privacy notice using a new approved version; original approved wording retained. Added bounded redacted read-only database policy inspection and regression checks. See [deployed acceptance](../integrations/SCE-CONSENT-DEPLOYED-ACCEPTANCE-2026-12-16.md). Next: fresh public single-choice submission/receipt/withdrawal, positive reminder cases, real source/configuration/provider/retention decisions and measured responsive/performance acceptance. No real sending, import, STAGE merge or production promotion.


## 16 December 2026 — Bounded campaign/reminder review reads

Batched authority holds and exact guardian pairs remove per-person lookup bursts. Six 25-recipient fixture comparisons reduced ORM read calls from 52 to four with identical fingerprints; seventeen targeted checks, focused TypeScript and lint pass locally. See [lookup evidence](../integrations/SCE-CONSENT-REVIEW-LOOKUP-BUDGET-2026-12-16.md). Live database latency, concurrency and signed-in candidate rechecks remain Unverified. Temporary synthetic staff fixtures are disabled and signed out. Public single-choice acceptance remains next.


## 16 December 2026 — Fresh public consent save

Deployed synthetic mailbox verification, separate privacy acknowledgment, explicit authority declaration, single Yes choice, review and save passed on ce2d7b03. Database decision rows match the signed v2 receipt. All three CI workflows pass. Added the wholly fictional deployed receipt and archived public key as signature/tamper regression fixtures. Fixed missing shared touch-target/title classes found at 320px. Browser download stalled; withdrawal, No response, positive reminders, candidate rendered sizes and full performance acceptance remain open. Workspace execution/browser control are blocked by incompatible sandbox paths; continue cloud verification while unavailable. See [deployed acceptance](../integrations/SCE-CONSENT-DEPLOYED-ACCEPTANCE-2026-12-16.md). Test staff disabled, zero sending attempts, no real import or production activation.


## 16 December 2026 — Public receipt confirmation UX

Shortened confirmation heading, explicit saved status, labelled subject/actor/time, separated JSON download and expandable seal explanation. Scoped CSS preserves shared forms and mobile targets. Local public-flow suite: 4 passed; ESLint passed. Browser layouts and performance at 320/390/desktop/ultrawide remain unverified; no numerical score claimed. No new requests or dependencies. Real sending/import remain disabled.

## 20 December 2026 — Current contacts-only address coverage (P0 follow-up)

- Additional-address source membership follow-up: share the current review's exact snapshot/tenant/subject validation with an internal, read-only single-mailbox check. It confirms only that the requested normalized mailbox occurs in the current reviewed archive and returns a non-secret review reference; a changed review, missing/held subject, absent address, or invalid binding does not qualify. The reference alone never identifies or authorizes a responder and must not be reused as a mailbox token. No new guardian relationship, route, invitation, or delivery. Coverage now preserves the exact mailbox local part used by actual delivery rather than NFC-folding a distinct READY destination into a source match. Remaining: verified responder identity, keyed exact mailbox + approved-wording route binding, revocation and handoff/submission checks, disposable DB and isolated signed-in acceptance.

- Exact current-source provenance follow-up: new contacts-only reviews bind each accepted subject to the exact reviewed snapshot IDs and fingerprints using a tenant/source/subject-scoped version 2 manifest. Missing, substituted or changed historical snapshots fail closed even when association counts are unchanged. Count-only version 1 manifests remain unavailable; replay must not fabricate newer evidence. No raw address is duplicated in the manifest, no route or authority is granted, and no new schema is required beyond this PR's existing association migration. A fresh reviewed source is required for legacy evidence. Synthetic native and disposable PostgreSQL regression coverage exercises same-count archive substitution.

STAGE baseline `d50d605f` includes the independently integrated #1051, #1052 and #1053 changes. Archived member/player contact snapshots are not current recipient authority. A newly confirmed contacts-only import now records the exact reviewed snapshot associations without copying contact data or creating guardian, team, role or membership assignments. Exact legacy replay does not backfill proof. A later graph import without current proof or a deleted association makes coverage unavailable; do not look up historical addresses instead. The authorized campaign review compares those subject/address pairs only against existing READY routes and reports counts, not unverified addresses. Shared inboxes remain separate per subject. This does not expand READY, alter the preparation fingerprint, create links or deliver messages.

The additive migration is a development candidate; it requires independent database/release approval before application outside disposable CI. Current reviewed addresses with no verified responder, subject-specific authority/mailbox verification for additional addresses, full hosted acceptance, final policy/provider/retention decisions and separate real import and mailing authorizations remain P0. No shared database, production, import or sending action was taken.

## Sponsoring and club invoice requests · 21 December 2026
- S01–07 · Existing SponsorOrganisation → SponsorEngagement → ClubInvoiceRequest → ClubInvoice. Club finance already resolves sponsor recipients. Retain a single ledger and live payment states. Sponsor managers prepare requests, Finance administrators review and issue. No automatic dispatch.
- S08–12 · Published event selection, calendar anniversaries, bulk preparation, prefilled task links, display eligibility, annual totals. Annual requests can opt into the daily sponsor job. The Preview simulation runs without a database migration. Remaining work includes cancellation and renewal controls, task completion sync, display rendering, communications and budget comparison. Cost center is a reporting label pending integration with the accounting structure.
- S13 · Local synthetic checks only. PostgreSQL migration, unique period, foreign key isolation and state checks passed. Three calculation tests passed. Component harness with test actions and Tailwind utilities measured no page overflow at 390, 1440 and 2560px for the open sponsor and finance forms. Provisional 7/10 for these fixtures. Full theme, signed-in persistence, performance baseline, PDF and payment reconciliation remain release gates. No shared migration or mail.


### Admin-assisted login email · #1079

People & Access initiates a verified change. Only the account owner can complete it in Mein Konto. Contact data stays separate. Preview only, no live email or account mutation.

Recovery option · The admin can request one code at the new address only. Owner session and current password remain required. The stored challenge separates recovery from ordinary two-inbox changes. No schema change.

## 22 December 2026 — Bounded onboarding review (D19 / D26)

Baseline STAGE `cac71296ff48079cc845d262228ff086474152da`. The scheduler selected the first ten NEW subjects in ID order, even when contact review held every one, so an unchanged blocked prefix could starve later eligible new members. Rotate a bounded, up-to-25-subject candidate window by elapsed onboarding hours, reuse the existing tenant-scoped review and prepare at most ten READY rows per setting run. One review call maximum (unchanged count); no additional queries, no new schema, no new authority, no automatic first-send approval. The rotation is a best-effort review window, not a durable fairness ledger; changing populations or delayed cron execution may affect time to review. Actual consent, contact verification and delivery guards remain authoritative.

Local synthetic Node 24.24: 231 assertions passed; fixed 724/2,000-person pools covered over a full uninterrupted hourly rotation, no within-window duplicates, held prefix no longer monopolizes later READY subjects, preparation cap maintained, invalid clocks fail closed. Local in-memory calculation only, two synthetic pool sizes, 50 warmups and 1,000 samples per baseline/candidate: p95 0.0018→0.0063 ms (724) and 0.0010→0.0048 ms (2,000), both below the provisional 1 ms calculation budget. Worst candidate 1.38/0.29 ms. Baseline reviewed ten rows; candidate at most 25, so this is not comparable PostgreSQL/provider latency. No live data, credentials, mail, database schema or production configuration touched. Full Vitest/CI, signed-in Preview, real query plan and scheduler throughput remain pending. Independent performance score unverified; distribution, automatic reminders, scheduled sends and onboarding activation remain disabled.

D20 (version and renewal) still requires explicit approved renewal policy and same-tenant review; D21 weekly notifications require actual delivery and retry acceptance; D28 bounce correction needs supplier/retention policy and operational verification. Do not use a historical decision as authority to send a new version. Contact reconciliation and both approved test emails remain pending signed-in access. #1085 is a separate audience continuity change.

## 22 December 2026 — Bulk read-only member/CSV contact review
Owner requested all filtered contacts be selectable for review (25, 100, 250 or all), without manually repeating 25 contacts. Baseline STAGE d981b218: 746 visible imported profiles, 112 contact data exceptions, 182 CSV parent assignments open; single invitation group capped at 25 and member distribution disabled. These are count-only observations, not eligibility evidence.

Candidate: separate bulk panel with frozen selection, sequential read-only batches of at most 25, completed-count progress, stop after the current batch, exact response-set validation and manual resume from unresolved contacts. Recheck current tenant, issue-link authority, person/contact permissions and active member/import scope per request. CSV profile status and recipient suitability remain distinct; imported-only records are excluded from preparation, no membership/guardian/consent changes, message preparation or sending. Existing campaign/group/delivery and release-master controls are untouched. No live ClubCorner call or current source-reconciliation dependency.

Budget: feedback ≤100 ms, first batch acknowledgment ≤1 s, ordinary warm request p75 ≤300 ms, 746-contact run 30 sequential requests (29×25 + 21), target ≤30 s end-to-end under warm realistic conditions; no parallel batch fan-out, response contains only ID, contact group, exception flag and eligibility. Native six-case synthetic run passed locally; UI, fresh auth, error and route checks added to CI. Browser, DB latency, responsive viewport/scrolling, concurrency and independent ≥9.5/10 performance remain unverified until measured on an authorized deployment. No release claimed on code-only evidence; test-only mails previously confirmed by SCE, distribution remains disabled.

## Consent initial load · 22 December 2026
STAGE baseline 44e7be88, signed-in dashboard, 746 profiles, 1348×936 viewport. Five browser-control reload-to-visible samples (ms): 1260, 803, 745, 685, 649 (median 745; nearest-rank p75 803; not LCP). Vercel route GET initial bucket TTFB p75/max 2083 ms (2 invocations); warm bucket p75 75/57 ms (6/4 invocations), max 379/58 ms; mean function output 57,732 bytes per warm invocation. Budget: initial TTFB ≤800 ms, LCP ≤2.5 s; warm TTFB ≤800 ms and warm visible proxy ≤1 s; unchanged contact counts, read-only scope and no dispatch. Candidate defers unrelated member import, directory, guardian and template modules, preserves independent permissions, runs associated profile/history/CSV reads concurrently, selects only matching template IDs, omits empty NEW reports (retains mail state and all existing details). STAGE-only bounded count/timing diagnostic; no new collection of identity data. No schema, distribution, provider, invitation or source changes. Independent score remains unverified pending same-deployment measurements, CWV, query/concurrency and other viewport checks; missing metrics are not assigned passing scores.

## 22 December 2026 — Accepted SFV directory as consent campaign scope
Owner explicitly accepted the existing SFV CSV as the membership/contact source of truth and approved deterministic CSV routing only. Supersedes the prior import-only exclusion for accepted, subject-bound member-directory records. No live ClubCorner reconciliation, membership changes, account grants, consent/authority acceptance, invitation preparation or member sending. Scope = active canonical membership or exact accepted member-directory binding; player-only rows do not establish scope. For an adult, bind the existing canonical own mailbox only when supported by accepted CSV. For a minor, choose one unambiguous explicit named parent slot; contact-only parent records and associations may be established without accounts. Existing account-linked people, conflicted source archives, changed/revoked routes, authority holds and unmatched existing relationships remain exceptions. Source fingerprint, subject ID, tenant, age, source identifiers, exact normalized email/name and approved policy bind routing; actual consent still requires recipient verification and declaration. No automatic role grants. Setup is explicitly confirmed, STAGE-only, 25 at a time, resumable and audit-counted; the existing distribution and reminder switches remain disabled. The summary distinguishes real route readiness, automatic setup pending, exclusions and unresolved routes. Do not equate contact availability with consent or completed delivery. 
Verification: synthetic route tests for scope, conflicting records, adult versus parent workflow, sibling separation and 746 subject bindings passed locally; six bounded sequential native batch tests pass. CI, signed-in STAGE counts and all independent performance metrics remain to be verified before release. 
Provider review (owner conditionally approved Resend subject to DPA/privacy review; no broader API key): Resend's current documentation states standard email/log retention is 30 days (https://resend.com/security/gdpr), and hard bounces/complaints suppress future sends (https://resend.com/docs/dashboard/emails/email-suppressions). Existing reminder checker rejects missing/ambiguous provider evidence, blocked events and unknown delivery. Provider handoff is not delivery; review suppressed/bounced/complaint cases and keep reminders disabled until provider evidence and privacy approval are complete; no automatic retry to an unresolved address. Owner decisions outstanding: document DPA and Swiss transfer review; approve operational bounce owner and review process; approve retention proposal only. Suggested retention: count-only inventory of expired, resolved transient challenges/session tokens, technical delivery metadata and obsolete drafts; retain verified consent receipts, current decisions, audit dependencies, unresolved delivery/authority cases and legal/dispute holds. No data removal, new key, retention change or provider purchase authorized. Signed-in stage performance and final explicit GO remain mandatory independently of these technical changes.

Owner confirmed 22 December: club DPA/international-transfer review completed and Resend provider approved. Bounce/suppression/complaint procedure approved: hold further delivery and reminders, surface to IT/secretariat, verify any correction, explicitly review retry. No wider key. Retention principles approved for count-only review first, not deletion or settings. Add on-demand tenant- and audit-authorized inventory of expired unverified codes, expired rate windows, expired synthetic deliveries, receipts, decisions, delivery records including unresolved counts, authority declarations/reviews and campaign audit events. Candidate counts do not certify legal or dispute-hold clearance. Preserve all evidence and unresolved records; no purge action.

### Module access and administration review (2026-12-23)
- Scope: access alignment and eight admin workspaces; see [module access review](MODULE-ACCESS-REVIEW.md). Candidate only; CI, signed-in preview, device and performance evidence pending. Retain sensitive permissions, role locks, tenant scope; no data deletion.

### Sponsoring labels and billing master data (2026-12-23)
- Candidate PR #1108: independent reusable sponsor labels, optional website, invoice address and invoice email; create/edit in existing Stammdaten, always visible billing fields, no additional invoice eligibility or automated dispatch. Existing tenant and sponsor authorization rules preserved.
- Local normalization/omission/invalid input checks passed; read-only comparison of exact tenant-local migration predicates returned 44 classified sponsors, 52 labels, 8 multi-label and 5 confirmed website URLs. No inferred billing details. Four new sponsor logos and existing Tulip verified on signed-in live directory, separate from candidate code testing.
- Browser fixture asserts accessible controls at 320–2560 px. CI, signed-in preview, isolated additive migration, permission checks, visual & performance measurements and explicit release approval remain pending. No verified design/performance score yet. Public-site content tracked separately in fc-allschwil-website PR #167.


### Sponsor label colors (2026-12-23)
- Owner request: edit label color in sponsor profile; one shared tenant-local color for each normalized label. Neutral default, seven restrained contrast-safe colors, explicit reset. Existing label membership unchanged; color changes apply to every sponsor with that label in the same tenant, never other tenants. Existing sponsor management permission only; no billing, sends or role changes.
- User-authorized separate FCA record reconciliation: SportClubEvo, Tulip Digital and Visam Sport classified as Partner instead of Vereinssponsor; existing BGV/MFC labels retained. No automatic tenant data migration for that classification.
- Baseline a344197ec116b11905898feb7f792626d61e60ae. One extra parallel tenant-filtered color-map read per sponsor page, zero requests per directory row, change-only atomic writes bounded to 30 labels. Budgets: visible feedback ≤100ms, 320/390/768/1440/2560/3440px no overflow; record isolated Chromium and deployed review separately. CI and preview verification pending. No production schema migration or release without separate approval.

### 2026-12-23 — Sponsor Finance handoff (feature/sponsor-finance-handoff)
Draft: dedicated structured billing address and email, recipient-source review, permanent Finance inbox, internal request/question notifications, non-payable PDF preview before issuance, grouped gross revenue by event/sponsor/calendar billing year. Legacy free-text addresses are retained and never inferred. Existing eligibility and permissions retained. Synthetic QR/PDF, fake transport, replay and tenant-scope checks added; CI and signed-in synthetic workflow verification are release gates, not claimed complete. No live migration, invoice creation or dispatch.


### 2026-12-23 — Sponsor company master data (feature/sponsor-company-metadata)
- Add optional, international-format organisation address, business email and phone. Reuse existing website URL. Expose saved contact data separately from invoice recipient and named contacts; editable during create and profile management.
- Existing sponsor permissions and tenant-local API scope stay unchanged. No automatic backfill, no change to invoice eligibility or delivery.
- Additive nullable migration; verify on isolated data and sign-in preview before separate release. Unit/API and responsive browser fixtures cover partial addresses, invalid fields, read-only access, cross-tenant protection, and accessible inputs.
- Replace the nested native label-colour dropdown with the exact colour palette, visible swatches, checkmark and live draft pill; keep global tenant label semantics and explicit save. Keyboard focus, Escape, selection and six-width layout tests.

### 2026-12-23 — Sponsor billing address link and contract-led engagements
- Baseline 70181e36b1bfff3b177fe8513e2112507a49ff99. Add opt-in company-address linkage with QR validation and independent billing email; show saved source and clickable invoice email. Existing sponsors default unlinked. Company changes update canonical billing columns only when opted in; invoice snapshots unchanged.
- Move engagements after contacts/contracts, before internal comments. New engagements select a sponsor-local contract with finite end date; derive read-only end on server and synchronize schedules atomically on contract end edits. Existing unlinked engagement dates remain intact; historical requests remain visible. No changes to role permissions, existing invoice eligibility, delivery or live data.
- Additive migration and tenant/sponsor composite FK, synthetic unit/API and responsive controls checks. No extra page reads, draft feedback target ≤100ms; signed-in preview/device/performance review, isolated migration and green CI required before separate release approval. No final UX score claimed.

- Follow-up: recurring annual billing activation requires an active, currently running contract with at least two annual invoice dates inside its finite term. Both manual and automatic annual modes are disabled until eligible; switching contract/date resets selection. Server action validates independently. New linked annual requests are held for non-active contracts or dates outside term; historical requests, legacy unlinked schedules and one-off invoices remain unchanged. No new schema, no billing, no sends, no release.

## Whole-club communication proposal (2026-12-23)

Build one shared inbox, composer and action timeline for club staff, coordinators, trainers, players, guardians, members, volunteers and sponsors. Reuse the existing poll, request, attendance, document and audience sources. Separate intended subject and authorized acting guardian, RSVP and actual attendance, and transport state from the activity stream. Start with inbox and Sponsoring gates, then one department/staff and one adult team pilot. Add family and event cases after synthetic safeguards. See the [whole-club design and evidence plan](../communication/SCE-WHOLE-CLUB-COMMUNICATION-2026-12-23.md).


## 23 December 2026 — Persons route create-action/access parity (independent preview)

Source audit at STAGE 7a6c6517: existing People directory defaults to active records and renders only 40-at-a-time, retains classification and parent links; its header and empty-state create controls were exposed even for readers. Share the exact existing POST people.manage OR teams.manage gate with SSR, suppress create sheet and action when unauthorized, preserve directory read and all deletion authority. No user/record/role changes. Further work: verify contact visibility against existing policy, bounded server data projection versus client paging, status/scope reset, avatar/metadata gradients, actual responsive and performance acceptance. Team directory already has search/category/status/visibility and counts; prioritize visual consistency, not new permissions. No 9.5/10 score or release.


## 23 December 2026 — Team directory filters

Draft #1117 includes People create action parity and independent Teams list work. Use accent-insensitive name search and individually removable filters, keep remaining selections, and return keyboard focus to search. Add focused tests and record responsive/pending evidence in the page quality roadmap.


## 23 December 2026 — Membership directory

Show and search the canonical display name and render beginning/end dates in the existing bounded list. Keep People access, status/validity meaning, consent, billing and import workflows intact. Record evidence and remaining signed-in and performance checks in the page quality roadmap.


## 23 December 2026 — Task management paginated results

Verify keyboard page transitions and focus in the signed-in task manager, including an empty result after a restrictive filter, a one-page result, a deep page link, reader and manager view boundaries, and the intercepted task detail back action. Compare linked-page network activity and the original result count before acceptance.


## 25 December 2026 · Organisation hub checkpoint · private discipline workflow

From eccf6e2b, existing /dashboard/vorfaelle-disziplin. Private per-case ACL on current revision, tenant roles, factual timeline, measures, reasons, archive and reopen. No outbound activity. Applied additive DisciplineRevision only to isolated sce_acceptance on crimson-wave-79566060 and ran guarded scripts/stage/discipline-fixtures.mjs output twice. Nine synthetic cases, no duplicate rows. Do not replay existing tables. Actual SQL checks for list/detail/history returned 9/1/3 for authorised actor and zero for each unrelated actor or foreign tenant. Three Vitest workflow tests passed. Local Chromium with React/Tailwind and mocked save, 35 synthetic rows, 320/390/768/1180/1600/2560/3440/5120 widths no horizontal overflow in list, create or detail. Created, started, added and completed measure, assigned, closed, archived and reopened locally. Signed-in STAGE release, reload, denial tests, responsive shell and performance still pending. No full Next build or project typecheck here. Provisional only, target LCP 2.5s, INP 200ms, CLS .1, API p95 300ms. No PROD. Batch release later.

### Material & Inventar and Formulare & Freigaben · after d38e33cc

Separate stock route with variant, responsible person, debounced bounded lookup, dated loans per person/team, oldest-first partial returns, loss in custody, workshop and archive. Current request ACL replaces historical access. Independent approval can atomically issue a team's request with both revision guards. STAGE-only guarded inventory fixtures applied twice, 9 articles / 124 units / 3 in repair. No PROD. Six Vitest tests across incident/stock/approval. Local mocked SSR with Tailwind (without app shell/global styles) 320–5120 no horizontal overflow list/create/detail and request editor. Check real build, desktop and mobile, duplicate approval race, server round trips and review with independent admin (only one eligible now, do not grant). Next: versioned template editor, assignment, consent/withdrawal and guardian checks. Organisation, private sponsor scan and Finance verification still open. No deploy this iteration.

### Internal templates · after 7c467a0a

Additive OperationTemplate applied to isolated sce_acceptance only. Three fictional templates, seed rerun unchanged. Internal admin assignment, immutable version snapshot, 5 validated field types, preview, acknowledgement at submission, archive/restore. Eight tests pass across all three areas and local 320px Chromium template creation/preview/save used mock save. No legal signature or consent claim. Consent withdrawal and guardian routing must reuse canonical authority and policy, not infer authority from contact relationships. Full Next/Prisma typecheck and authenticated verification pending. Continue work on Organisation and remaining priorities. No deploy yet.

### Organisation · Website & Teams · after 9431da49

Internal ?view=website review, source is TeamSeasonOrgUnit for each tenant and season. Active unit/ancestor opt-in and public team opt-in. Approval separate actor, stale draft invalidation. No website connection/publication. Private data excluded. Inline primary and secondary assignment with version check, serializable write and audit. OrgWebsiteReview table created on isolated sce_acceptance only. Read-only count shows 28 active seasonal teams and one missing assignment, left for explicit review. Eleven local Vitest tests total. Synthetic chart preview at eight widths passed overflow and eligibility checks. Performance, signed-in review and independent approval pending. Next: communication recipients reuse existing policies. See other checkpoints above.

### Sponsor documents · after fd2f2d86

Private document UI and download now agree on active sponsor, archive and scan requirements. Active tenant-wide management guard, no impersonation. Four mocked route tests for scope, tamper, origin, upload, archive/restore. Fifteen local tests total. No private scanner executable available in worker. Do not claim CLEAN or release unscanned documents. Existing communication transitional PENDING policy must never apply here. No signed-in deployment this iteration.


### Organisation audiences · after 36cc5259

Org unit selection reuses canonical recipient resolution, including safeguarding and delivery preferences. Count unique active in-app users and guardian routes without disclosing identities or sending. Local 16 tests plus Chromium synthetic client at 8 widths. Fixed checkbox reset after preview and verified stale totals clear on edit. Live actor, actual route counts and performance pending. No deployment.


### Discipline follow-up · after 8113ed73

Club-wide category suggestions via versioned DisciplineCategories, additive table applied only to sce_acceptance. Priority and follow-up changes include reasons in case history. Detail request skips unrelated summaries. 18 local Vitest tests. Rendered 8 sizes with mock saves incl priority, date change, closure and reopen. On isolated DB used temporary synthetic table with actual summary SQL, 12 revisions including revoked reviewer. Visibility 1 before revocation, 0 after, creator 1, foreign tenant 0. Retried last four inserts, remained 12. Versioned category save replay left one version. No real record edits. End-to-end authenticated role and reload tests still pending.


### Forms · after 0c922b0e

Bounded read-only consent lookup (latest 50 decisions). Reuses canonical PersonConsentDecision, evidence and category labels. Current relationship alone cannot create a decision. No legal or publication entitlement implied. Missing linkage or expired proof marked for review. No invite, decision or withdrawal writes and no synthetic signatures. Local tests 20 across 7 files. Synthetic Chromium history, clearing a subject, 8 widths and rendered main forms/stock passed. Authenticated verification and actual authorised user availability pending.


### Request review · after 09765117

Three unsubmitted test drafts seeded twice on isolated sce_acceptance. No acknowledgments or reviews fabricated. Review choice and non-empty reason required, no default approval on Enter. Status filtering, search and 25-row pages run client-side on summaries only. No template or stock fetch in review list. 400 synthetic rows across eight widths passed search/filter/pagination. Local 21 Vitest tests. Executed temporary SQL rehearsal scripts/stage/approval-atomicity.sql on isolated DB, replay and stale stock collision left one issue and no stale approvals. This tests conflicting snapshots, not concurrent HTTP sessions. End-to-end two-account test needs second eligible administrator. No permission changes, no deploy.


### Organisation usability · after 925b17cc

Collapsible branches, search restores ancestor paths without losing folds, mobile focus return, archive/list to correct chart view. Iterative outline covers cyclic legacy paths and 12k levels without stack recursion. Local 23 tests across eight files. Chromium synthetic 70-unit workspace with stubbed inspector/list/canvas and router passed selection, folding, search, focus restoration and 8 widths. Real inspector, team links and responsive shell remain to verify on STAGE.


### Test discovery and persistence · after d7e7da2f

Include the module .test.mts files under the existing Vitest config in addition to all existing tests. Focused isolated Vitest using same include glob and resolver stubs: 27/27 in 9 files. Local in-memory PGlite executed actual save.ts/store.ts against both migrations with synthetic session, directory and Prisma adapters. Ten revisions with readback including parallel same-revision edit (one winner), unrelated actor read/write denial, foreign tenant read denial, revocation, assignment, triage, completion, closure, archive and reopening, invalidated account, impersonation, category CAS. Not a deployed login test. No runtime dependency added. No full CI, TypeScript or Next build here.


### 25 December · development checkpoint 22.43 Zurich

Continue on feature/sce-org-hub-20261225. Read head first. Baseline eccf6e2b READY on stage.sportclubevo.com (verified alias and sole verified custom environment domain at 22.42). Automatic branch previews canceled per ignore policy. No manual deployment, website publication, sends, banking, PROD changes or paid services. Keep release for 06/07 and recheck routing, exact revision, CI and build logs first.

- d38e33cc + 0c922b0e private cases, 7c467a0a stock and approval, 9431da49 templates, fd2f2d86 + 8113ed73 + d7e7da2f organisation structure/website preview/audiences, 36cc5259 sponsor docs, 09765117 consent history, 925b17cc forms queue, 484acc1b test discovery. This checkpoint adds deterministic 1,000-operation stock regression. No application changes since d7e7da2f.
- Isolated sce_acceptance only, do not replay existing ClubOperation, SponsorPrivateDocument, DisciplineRevision, DisciplineCategories, OperationTemplate or OrgWebsiteReview. Verified aggregate demo data in sce-stage-fca, key fc-allschwil-stage: 9 cases (2 new/5 active/1 closed/1 archived, 0 unexpected grants), 9 articles, 3 templates and 3 unsubmitted drafts. Do not invent users, permissions, approvals or scans.
- Local focused Vitest 28/28, nine files with test-only stubs. Checked esbuild transform of 48 changed code/script files before last stock test. Synthetic mobile and desktop checks described above. Local PGlite actual case SQL on d7e7da2f application code, synthetic 300 cases x 10 revisions. Warm 25 sequential runs in local worker, no network, session mocked. List p50/p95 49.11/64.69 ms, detail with history 4.71/11.52 ms. Not deployed API or browser performance. No verified 9.5 score.
- Next priorities: full project Next/Prisma typecheck and regression coverage including older demo-specific tests. Confirm real admin gates in authenticated shell. Verify confidential route reload and blocked access, signed-in role matrix, consent policy/guardian writes via canonical workflow only, team assignment and private documents. No scanner available here, downloads locked pending CLEAN. Only one eligible reviewer on isolated STAGE, independent approvals not exercised. Organisation website projection is internal only, no published integration. Finance QA still pending. Never claim local checks as deployed evidence.


### 23h · Material · 25 December 2026

Based on c6a76de5. One revision now returns damaged stock directly into repair or writes off irreparable units. Mandatory incident/loss reason on the server action, scoped history, same-holder same-deadline extensions and FIFO after rescheduling. Local search, status counts and pagination over reduced summaries keep search terms out of URLs. A single pass groups open loans for display.
Local only: 30/30 focused Vitest. PGlite with actual action queries, stubbed context and Prisma adapter: concurrent issues (one stale), holder permission, cross-tenant denial, archive guard, damaged and partial returns, extensions, repair write-off. Returned request edit + resubmit + approval, conflict rollback then retry issued exactly once. Local Chromium + React/Tailwind fixtures, 320–5120 px, 500 items, filters/search/paging and mandatory reason. No horizontal overflow in sample states. No production, STAGE, scanner, full Next build or authenticated performance evidence. Follow-up: measure real tenant list cost, verify native shell on release.


### 23h · Vorfälle & Disziplin · 25 December 2026

Added server-enforced case leadership boundaries and matching UI, restriction without reopening, a seven-day calendar view, filter reset and concise change history. Latest revision selected before reader check and measure aggregation. No schema or fixture writes.
34/34 local focused Vitest. Local PGlite actual queries + test-only Prisma/session adapter: revision reload, concurrent edit, unrelated / other tenant / deactivated / impersonating denial, triage, actions, close/archive/reopen, withdrawal of committee and prior lead access after archive verified against list and detail. Chromium workflow in component harness, 320–5120 px. At 11cc2834 plus candidate, identical 300 x 10 synthetic list results, 5 warm-up pairs + 50 alternating in-process pairs, p50/p95 32.10/45.54 → 12.79/22.54 ms. No network, signed-in server or production performance claims. Confirm real STAGE admin context after batched release.


### 23h · Organisation · 25 December 2026

Only visible opted-in primary assignments enter internal team navigation. Added menu view, preview reset and independently checked label confirmation for second-person internal approval. Reject common contact-like labels, hidden characters and invalid parents on server. Active paths only, fallback to existing design when selection or snapshot drifts. One primary assignment may be reordered with a serializable update, version check and tenant audit. New secondary links require an active primary. No external consumer or publication.
37 focused Vitest checks including unsafe labels, withdrawn visibility, reordered teams and stale links. Local preview harness toggled menu, rejected hidden and unassigned teams, saved selected IDs at 320–5120 px. Still need authenticated DB writes, 2nd reviewer, actual website integration and explicit approval for publication.


### 23h · Inline organisation · 25 December 2026

Inspector now uses existing edit form in place, lazy-loads an active unit's functions, and permits assigning and changing non-authorising person functions. Checked current actor and tenant, serializable duplicate and stale-edit guard, transactional audit. Team/season-specific staff remain in the dedicated workflow. Builder staff and governance joins constrained to active identities in the current tenant, membership period checked, contact emails omitted.
42/42 local focused Vitest, isolated Chromium staff add/change and custom label fixture plus 70-unit workspace at 8 widths. Real router, canonical unit endpoint and database-backed permission and concurrency tests still pending. No destructive action, grants or external workflows.


### 23h · Sponsor documents · 25 December 2026

Reject ambiguous uploads and invalid PDF boundaries. Added an internal scan adapter with content and verdict binding and conditional update. 46 local focused tests plus a PGlite route exercise with mocked identity and synthetic scanner passed upload, duplicate, pending lock, clean download, scoped denial, archive, restore and inactive sponsor. No live scanner connected. Keep downloads locked until a trusted scanner is configured and verified. No deployment or migrations.


### 23h · Formulare & Freigaben · 25 December 2026

Partial drafts plus direct submission in the editor, validated versioned answers, assigned reviewer pinned on new delegations, explicit confirmation, reasons and corrected resubmission. Availability check before submitting without reservation and atomic recheck at approval. Only full selected form read, reduced history and no team or stock lists for review. Changing back to no material removes stale values.
49/49 local focused Vitest. PGlite adapters with synthetic accounts exercised real template SQL, version and owner binding, archive and retry, draft privacy, approval race rollback, issue once, denial, correction, rejection, withdrawal and reload. Isolated Chromium views and interactive material selection 320–5120 px. Compare af251a60 vs candidate on 400 applications x 4 revisions x 2 tenants in local PGlite, 5 warm-ups and 35 alternating pairs, identical 325 visible rows. JSON result 1,082,463 → 58,583 bytes, p50/p95 14.45/36.61 → 12.69/23.72 ms, no network. Browser lab with test styles, server gates mocked, no full build or live score.


### 23h · Material access and browser coverage · 25 December 2026

Apply both existing Material layout checks to stock actions and eligibility for team issues via Forms. Validate unique form fields and extensions to still-active holders. Keep returns possible for inactive holders. Replace the old static demo harness with the real client components and 500 synthetic items. Keyboard, forced colours, zoom, 8 widths, paging, local search, status and mandatory damage justification covered.
Local extended Vitest 62/62 including existing material layout guards, new context and browser checks. PGlite synthetic workflow rerun passed with injected context, distinct from testing a real sign-in. Verify STAGE operator has all permissions before review. No new grants.


### 23h · Follow-ups and explicit team changes · 25 December 2026

Show the new lead and exactly who gains or loses private history access before saving. No implicit first option if an owner is no longer eligible. Add a dated follow-up result and optional next appointment, independent of action deadlines. Reject ambiguous case field values. Keep sensitive search local, disable spellchecking on free-text facts and notes.
65/65 extended focused Vitest including new Chromium client workflow at 320–5120 px. Synthetic case action SQL run reached revision 17 with reloads, revocation surviving reopening, overdue follow-up, next date, clear and stale denial. No real case, live access, email, upload or publication.


### 23h · Organisation audience verification · 25 December 2026

Filter large unit lists locally, disclose retained hidden selections, send only selected unit IDs to the preview action and clear stale counts. Deny inactive tenant, ambiguous account, invalid and oversize selection. No send or dispatch.
68 focused Vitest tests passed including preview scope, canonical selector validation, duplicate guardian count and inactive account filtering. Local esbuild harness executed branch resolver, safeguarding evaluation and preference rules with six synthetic scenarios, covering siblings, multiple guardians, combined member and guardian, blocked preference, primary-only policy and inactive account. Candidate set, permission source, Prisma and scope ports simulated. Chromium selection, hidden choices, clear and 8 widths checked. No real recipients or STAGE dispatch.


### 25 December 2026 · 23h Zurich integration checkpoint

Feature branch only. Code through 77232fb4. Inventory 11cc2834, discipline 416c807d and ea07d4bf, organisation 59724a3c, e81291e8 and 77232fb4, sponsor documents af251a60, forms 6614c562 and access checks fb06ab56. This checkpoint adds three website review regression tests covering tenant roles, separate team mutation permission and scoped source projection.

- Latest local focused Vitest run 71/71 in 18 files, including isolated Chromium component checks. All 63 source and test scripts changed against eccf6e2b before this checkpoint matched GitHub locally and parsed with esbuild. Partial source checkout and local test adapters only. No complete Next build, typecheck or authenticated browser verification. No GitHub workflow runs found on 77232fb4.
- Local ephemeral PGlite with synthetic identity and service adapters. Rechecked concurrent stock issues, damaged returns, approvals with atomic stock rollback and retry, version-pinned submissions, review, resubmission, withdrawal, sponsor pending download denial and fixture-only scanner release, case revision 17 and revoked access. Seed SQL twice in ephemeral fixtures produced 9 cases and 31 revisions. Wrong database, wrong tenant key, absent or ambiguous eligible admin denied. No STAGE seed or migration replay.
- Ran the real internal website review write and read SQL with synthetic users, unit and team ports. Competing creation produced one draft. Self-review, missing acknowledgment, changed name, hidden team, wrong actor and stale save denied. A second fixture reviewer approved. Empty opt-out persisted as revision 3. No website publication. Actual STAGE independent review remains unverified.
- STAGE observed READY on eccf6e2b via Vercel metadata only. Automatic feature builds cancelled as expected. Keep batching. Before releasing verify exact tested branch head, isolated custom environment, database, tenant and outbound safeguards again. Do not replay existing tables or grant test identities access. No real scanner verification. Keep pending files locked.
- Next focus on reconciling seasonal assignments with team counts in the main organisation inspector, transactional team and function audit tests, guardian consent integration, sponsor scanner readiness and signed-in role checks. Reserve 06h and 07h for isolated release and smoke checks. No PROD changes, merge or external delivery.


### 26 December 2026 · 00h · Seasonal structure

The organisation selector and internal website review share the same active team seasons and default. A team contributes to its single active primary unit. Show additional assignments separately. Zero, multiple or inactive primary links need review and do not inflate totals. Use the legacy team aggregate only for clubs with no eligible season. Team and season website flags must both permit preview. No live changes.

Local 74 focused tests in 18 files passed. PGlite fixture runs exercised the review SQL and seasonal action with synthetic permission and data ports, including rollback on audit failure, competing edits, stale order and inactive primary. Chromium overview at eight widths and 70 synthetic units passed with mocked dependencies. Aim for zero per-unit queries and <=300ms p95. One season metadata query plus a batched, ID-only link read replacing the legacy group query. Live latency, signed-in controls, full Next build and Prisma typecheck remain unverified.


### 26 December · 00h · Guardian evidence

Forms now consults the existing authority review hold reader. When unresolved or over limit, no positive guardian attribution appears. Current active actor tenant, relationship, evidence validity and original wording bindings remain mandatory. A purpose filter is applied before limiting to 50 rows, in sequence order for a single purpose. The read path cannot issue consent, change decisions or infer authority from a normal request.

77/77 local focused Vitest. Synthetic Chromium at eight widths (320–5120) showed the review hold and cleared stale results when changing purpose or person. Local case, forms and inventory action runs passed on ephemeral PGlite with synthetic session ports. No live writes or notifications. Canonical authenticated consent submission and receipt journey still independent.


### 26 December · Sponsor documents

Native multipart submission retained. Enhanced upload, archive and restore use the same endpoint, private 204 acknowledgment and in-place refresh. Hold a selected PDF on validation failure, report duplicate conflicts inline, only clear the file after confirmed success. Additional role check after asynchronous scanning before verdict persistence.

79 focused tests passed across 19 suites. Local Chromium 320–5120 px with mocked transport and permissions checked single clean link, large-file rejection, conflict retention, successful reset, archive and restore. PGlite actions passed with synthetic scanner. The existing HTTPS candidate requires separate approval and a protected service. No scanner activated, no external transmission. Pending PDF downloads remain blocked.


### 26 December · Private case responsibilities

Within the existing case team, allow an explicit responsible participant on open measures. Show personal pending counts, a personal filter, handover reasons, outcome and an access-change preview. When a person loses access, ongoing delegations follow the case lead. Existing completed entries remain historical. No schema changes.

80/80 focused Vitest including the extended responsive workflow. Local PGlite synthetic integration reached revision 23 with two handovers, revocation, inaccessible history after removal, current personal counts, completion result and reload. Active membership, other-tenant and stale edit checks passed with synthetic sessions. Signed-in stage verification is pending.


### 26 December · Inventory return deadlines

Surface overlapping overdue and next-seven-day quantities in club-local calendar days. Show earliest repayment dates per filter and sort time-sensitive articles first. Extension now starts after the selected deadline and requires an active borrower. Existing permitted returns remain available. Limit summary transformations to current revisions.

81/81 local tests including mixed dates, leap year, undated loans, partial returns and eight Chromium widths. Synthetic PGlite with real inventory server actions and SSR, stubbed session and directory passed inactive borrower, correct extension date, overview privacy, other tenant denial and competing issue checks. No migration or deployment.


### 26 December · Material approvals

Reviewers see available and remaining quantities or an exact blocker for stale items, team changes, elapsed due dates or shortages. Return and rejection remain possible. The editor suppresses unavailable edits after access loss. A live quantity hint and native constraints help requesters correct shortages. Existing transactional recheck and unique revision guard remain authoritative.

83/83 local focused tests in 20 files including a new eight-width Chromium test. PGlite server actions and rendered forms passed synthetic approval, expiry, revoked team access, handback, resubmission, competing stock changes and duplicate prevention with stubbed session and directory. No deployment.


### 26 December · Seasonal team editor

A shared searchable editor on the org overview and internal website preview replaces repeated per-team forms. Filter to ambiguous, missing and inactive primary assignments. Edit order, add a secondary link or promote a unit while retaining the prior assignment. Explicit duplicate feedback. Only a single editor is mounted. Counts reuse the same seasonal rows when the full editor is allowed.

84/84 local focused checks in 21 files. Chromium exercised 250 synthetic teams and 80 units across eight widths, keyboard opening, conflict resolution, ordering, duplicate guard, rejected save and retry. PGlite-backed test adapter covered concurrent edits, inactive primary, actor and tenant checks, ordering and rollback on audit failure. Full application build and authenticated checks remain pending.


### 26 December · Communication audience preview

The default remains selected units. An optional roster switch derives active players and coaches from the selected season and primary links only. The standard team selector would include every active season, so this server builds a union of scoped person ids plus selected units through the existing recipient resolver. No delivery. Counts clear on context and scope changes.

86/86 focused tests passed locally. New resolver-port tests cover deduplication, wrong actors, ambiguous primary links, grant loss, canonical batch limits and forged fields. Synthetic Chromium run passed eight widths, filtered selections, roster toggle and clearing. Actual signed-in guardian delivery preferences still need read-only verification.


### 26 December · Private incident forms and timeline

Private incident edits stay disabled while React hydrates. All case forms have an explicit POST fallback and suppress autocomplete. Shared staff and audience controls also avoid native query-string submission. Authorised case detail has an in-memory search over the visible timeline with numbered entries and 20 at a time.

87/87 focused local tests. Server-render test checks initial fieldset protection and all form methods. Chromium covers filtering and clearing after reopening at mobile and desktop sizes. A racing assertion now waits for the added measure's history entry before checking the close control. No schema, deployment or external actions.


### 26 December 2026 · Organisation audience preview safeguards

Reproduced an opted-out guardian counted after a stale notification lookup and a detached account counted from an older profile. IN_APP organisation counts now use the same tenant-active subject projection and guardian links for preference lookup, safeguarding and expansion. Skip redundant channel profile, display name and second guardian queries. Check both Person tenants on the shared guardian lookup. The preview collector stays unreachable from dispatch. The normal non-collector preference path still uses notification contexts. No messages or publication.

Focused suite 92/92 in 22 files. The five new tests run real communication validation, sender intersection, preferences, safeguarding, identity mapping and aggregate counters with synthetic candidate, policy, directory and preference storage ports. Covered siblings with overlapping guardians, dual role, opt-outs, absent guardians, scope exclusion, expired membership, detached accounts and channel isolation. No live resolver or send test.


### 26 December · Unit appointment dates

The canonical organisational recipient selector now constrains unit reads by tenant before validating every ID. ACTIVE appointments must already have begun and not yet ended. This affects all consumers of this shared selector including task audiences. It does not grant membership, send or publish.

94/94 focused local tests in 23 files. Two new query-contract tests cover tenant lookup, deduplicated direct and login-linked people, open time bounds, exact interval comparisons and denial before membership reads. Mocked Prisma, pending integration.


### 26 December 2026 · 00h Zurich verification and handoff

- Head before this docs checkpoint a5a892db. Organisation 3684b7e5, d613f651, 7cf8ddb1, 5dce3127 and a5a892db. Operations 3fe21659, 82aea8d1 and 5a7bedc5. Sponsor documents b23933ba. Discipline 17bd3c4a and 9020d9de. No merges or deployments this session.
- 94/94 focused local Vitest checks across 23 files. Compared all 83 non-doc changes since eccf6e2b with GitHub in batches, including previously unchanged files. All 75 TS/JS sources transformed with esbuild. No GitHub workflow runs found at a5a892db. This workspace has a partial checkout, without a full Next build, Prisma generation or project typecheck.
- See PAGE-QUALITY-ROADMAP for synthetic browser, PGlite and performance evidence. Additional local checks covered two case seed executions retaining nine cases/31 revisions and refusing foreign or ambiguous contexts, consent history, website opt-out and stale approval, reviewer separation and revoked grants. All locally simulated actor and directory data. Pending real guardian, separate reviewer, scanner and authenticated route verification. No legal signature, no canonical consent write and no website publication.
- Vercel metadata only around 00:31 Zurich. Custom environment limited to stage.sportclubevo.com at eccf6e2b. fcallschwil.sportclubevo.com at 33972264. No database access or new grants. Do not replay existing migrations or seed real profiles.
- Next check latest branch, real fixture coverage and stale form input retention. Check season-bound team edits and preview freshness, approval expiry and denied unrelated users. Keep batching. Reconfirm alias isolation, database, tenant and outbound safeguards before the 06h/07h release window. No PROD, messages, banking or public release.


### 26 December · Inline operations feedback

Hydrated material, request, review and template forms now keep entries on validation errors without storing drafts in the browser. Preserve the exact clicked action, lock the pending form, focus the failure message and require a deliberate reload after a revision conflict. Native actions retain the original redirect flow before hydration. Server actions expose fixed messages only.

Local 95/95 focused tests in 24 files. Chromium verified a retry, draft versus submit, focus, stale lock and eight widths. Synthetic PGlite and SSR drivers passed stock, form, review and partial return again including dedicated inline failures and foreign tenant rejection. Next hydration and signed-in STAGE still pending.


### 26 December · Private measure results

A current delegated reader can submit an outcome against their own open measure. The creator or lead confirms it or asks for a correction with a reason. Pending reviews have a private filter. The deadline and closure guard remain until confirmation. Removing a reader returns unfinished work to the lead without removing historic entries.

98/98 focused tests. A local Chromium and PGlite scenario recorded 13 revisions with two synthetic operators, five changes of view between reader and manager, handback, correction, confirmation, archive and reopening at 320, 390 and 1440 px. Verified separate counts, reloads, denied unrelated reader and foreign tenant. No hosted data accessed.


### 26 December · Website review at club scale

- Search and page through units and seasonal teams, including parent labels. Switching lists or filtering to selected items keeps the full explicit selection. Editing requires hydration. A selection restored in another click order no longer creates an unsaved draft.
- Ignore unchanged snapshots on the server to preserve approval. A changed source still requires a fresh review. No publication or live routing.
- Local checks passed · 100 focused tests in 25 files, including 8 Chromium widths and the 80-unit, 250-team picker. Synthetic PostgreSQL adapter verified stale changes, simultaneous writers, opt-out and independent approval. Picker-only static HTML fell from 70,593 to 5,491 bytes with no selections. No deployed performance claim.


### 26 December · Sponsor document controls

Added separate active and archive filters by title, date and category plus download state for larger collections. First ten rows render with a reveal control. Refresh the explicit management grant after reading the payload or body and before returning bytes or saving a change. No new route or migration.

105/105 local tests in 27 files. Synthetic PostgreSQL and Chromium tested duplicates, pending files, digest-bound fixture scan, sponsor and tenant mismatch, inactive sponsor, archive, restore, filtering, form retry and 8 widths. No real scanner or hosted workflow verified. Downloads still require a clean matching scan.


### 26 December · Person selection and consent history

Do not silently submit free text as an assignment. Added keyboard and touch selection, stable duplicate-name suffixes, visible focus after selection, and distinct unchanged versus removed staff assignments. Closing the consent panel discards the selected person and history, even with a pending response.

106/106 focused checks. Local Chromium covered a late search, Enter without selection, explicit selection, Escape, clear versus unassign, purpose change, closed-panel stale response and eight widths. No consent decision written.


### 26 December · Incident agenda

A private case may now appear in both overdue work and the upcoming seven days. The scope-filtered summary returns the earliest open deadline and the next current or future one using the tenant's day. Added Today and category filters that combine with urgency, owner and status.

107/107 focused tests. Local Chromium checked combined filters and overflow at eight widths. Synthetic PostgreSQL verified simultaneous past and future dates on the same case and the 13-revision workflow with unrelated and cross-tenant denials. No STAGE queries.


### 26 December · Organisation audience preview

Show parent labels for active units, explicitly add active descendants and inspect or remove any selection before computing counts. Block bulk expansion on loops or overflow instead of silently clipping. The seasonal roster path now checks for a current active team belonging to the tenant before calculating audience totals.

39/39 local organisation tests, including a 10,000-deep synthetic hierarchy, overlapping branches, invalid season, combined selection and removal in Chromium at eight widths. Counts remain a preview. No messages sent.


### 26 December · Internal template assignments

Choose one administrator as before, or select up to 25 other active tenant administrators. Search preserves selected recipients. Each target gets a separate private versioned draft. The assigning administrator can review after submission only. An atomic insert compares the template version and uses the first bound ID to reject a replay of the entire batch. No dispatch.

113/113 local checks in 31 files. Synthetic PostgreSQL exercised simultaneous submits, replay with a changed order, duplicate and invalid targets, draft isolation, the existing review/issue race and rollback. Browser verified single and multiple modes, hidden selections, retry, eight widths. No live recipient data used.


### 26 December · Dated inventory returns

When one borrower has several deadlines, choose the correct return group or keep the earliest-first default. A scoped transaction cannot move a larger quantity from another date. Handles legacy undated stock and repeated issues with one deadline. Selected dates appear in the movement history.

115/115 local checks in 32 files. Chromium verified quantity constraints, retained choice on retry, repair details and eight widths. Synthetic SQL checked excess refusal, partial return, stale submission, damaged stock, reread and movement history. No live stock changed.


### 26 December · Reversible unit responsibilities

The inline staff editor now resets completely on a unit, actor or tenant change. Eligible administrators can explicitly end and later restore a unit function. No hard deletion. Ended functions load separately. Added ambiguity checks for person and label edits.

118/118 local checks in 33 files. Synthetic tests verify CAS, duplicate restoration denial, missing roles, scoped query and audit payload. Browser verified unit changes during editing, explicit confirmations, end and restore, and eight widths using stubbed persistence. No hosted write.


### 26 December · Versioned form authoring

Preview and save use the same definition parser. Reject malformed, empty, gapped or excess rows instead of silently reindexing the submitted questions. Move fields up and down with keyboard-focus transfer. Keep the editor mounted and test answers outside the form. Existing versions remain bound to their assignments.

120/120 focused local tests in 34 files. Chromium exercised invalid save, row order, options, required flag, answer exclusion, stale controls and eight widths. Reran synthetic SQL workflows for version locks, assignment replay and stock. No STAGE write.


### 26 December · Private closed-case access

A creator can remove one grant from a closed or archived case with a recorded reason. Preview the remaining readers and any lead handover before saving. The case stays closed or archived.

122/122 focused local checks across 34 files. The local Chromium and PGlite bridge completed 14 persisted revisions at 320, 390 and 1440 px including assignment, delegation, feedback return, confirmation, close, archive, revocation and reopen. After the removal, fresh detail/history and save calls were denied to the removed account and its list count was zero. Synthetic records and mocked identity only.


### 26 December · Case reviewer clarity

Distinguish same-name accounts and blank display names in the authorised reviewer list and private assignment history. Uses an opaque account suffix or a roster-local number for short or colliding IDs. Matching is case-insensitive and normalizes spaces. No change to eligibility.

123/123 focused local checks. Reran the 14-revision Chromium and PGlite flow, concurrent-write and access checks. No deployment.


### 26 December 2026 · 01h Zurich verification and handoff

- Resumed 682903ec. Feature code head 0f17da6a. Organisation d2800c53, caeb5fa9, 8a5ee0fe. Material and forms 9c4e0688, c378d01f, 7c1dd2e0, c1fed63a, 6240edbc. Sponsor d7e06d53. Discipline 6104432f, 79007565, 62fa762f, 0f17da6a. Compared GitHub STAGE 21aa16f3 to this code head, 52 commits ahead and zero behind. No merge.
- All 99 non-doc files changed since eccf6e2b matched GitHub after trimming trailing whitespace. All 91 TS/JS files transformed. 123/123 focused local Vitest tests in 34 files. PAGE-QUALITY-ROADMAP records Chromium, SQL and synthetic performance evidence. No GitHub workflow runs returned at 0f17da6a. Partial local source only. No full typecheck, Next build, Prisma generation or authenticated integration proof.
- Vercel read-only around 01:33 Zurich. Custom environment env_gR9mYIW67SJrX1aCaweUaZP2HYyc bound only to stage.sportclubevo.com, alias ready at eccf6e2b. Live fcallschwil.sportclubevo.com still 33972264. No deployment, hosted database, role change, send, publication or scanner activation this session. Existing six isolated tables and fixtures recorded above. Do not replay.
- Next check GitHub head first. Prioritise full build/type safety where available, invitation-free independent review, inactive access and guardian workflows, actual website integration fallback with no publication, and whether an existing private scanner is safely usable. No real clean verdict has been verified. Keep dispatch, downloads without proof and public outputs blocked. Reconfirm tenant, isolated database, outbound guards, alias and exact head before the 06h/07h release window. Never promote to production.


### 26 December · Fresh website reviews and explicit opt-in

Bind draft and approval to server-side update stamps for selected units, seasonal and underlying teams, and their primary placement. A recorded change that restores the old label or visibility now requires fresh independent review. Legacy selections without stamps require review too. Offer missing parents by name in one explicit step. Clearing the entire selection remains reversible before saving.

125/125 local checks across 34 files. Temporary PGlite tested five successive revisions, races, independent review, same-label refresh, opt-out and tenant/season isolation. Chromium exercised blocked selection, explicit parent restoration, clearing, undo and eight widths. No live consumer, publish or deployment.


### 26 December · Private draft archive and review inbox

Owners can park and restore the saved draft without sending, approving or affecting stock. Added Meine Aufgaben, archive and material filters with reset and pagination. Detail refuses stale content if latest history is no longer visible. Synthetic PGlite tested owner archive and restoration, competing submissions, denied reviewer, empty history after a simulated loss of access, template workflows and exactly-once issue. Chromium exercised eight widths. 127/127 focused local tests. No hosted change.


### 26 December · Count usable stock on the article
- Added inline Inventur with signed delta, reconfirmation on quantity edits, mandatory explanation of differences and last count date. Existing stock revision handles concurrent saves, including matching counts. No migration.
- Local focused 128/128 including offline Chromium at eight widths. Synthetic PGlite verified zero, matching, missing reason, stale correction and reload with preserved loan and repair. No hosted write or release.


### 26 December · Case access picker
- Search larger committees without dropping checked grants when the search changes. Enter in search never saves. Show the impact on pending delegate replies. Server refuses duplicate, malformed and unchanged reader sets.
- Focused 129/129 plus synthetic PGlite and Chromium through 14 revisions at 320, 390 and 1440 including selective revocation and denied read/write/count, unrelated account and other tenant. No hosted access.


### 26 December · Private sponsor document release
- Immediately before returning the PDF, query the same tenant, sponsor, file and approved digest again after hashing and rechecking the role. No second payload fetch.
- 130/130 local tests. PGlite confirmed denial on archive, deactivation or loss of clearance while the download is in flight. Browser covered conflict retention and eight widths. Synthetic provider only, real scanner still unverified.


### 26 December · Review amendments on the same page
- A returning reviewer sees a concise list of changed fields. Compare only their immediately previous submission, withhold earlier answers. Distinguish same-name reviewers and assignment targets with the existing restricted-roster label helper.
- Approval now rechecks the applicant's active eligibility. Inactive account test prevented both decision and stock revision. Synthetic SQL and server rendering covered partial changes, old answers withheld, rollback and single issue. 131/131 focused checks plus 14 persisted incident revisions after extracting the shared helper.


### 26 December · Website season transition
- A new website review can suggest the previous season's approved units and teams on demand. Match by server-only parent identity, unchanged public label and primary placement. Respect current active scope and both visibility switches. Never overwrite a saved selection, reuse approval or publish.
- 132/132 local tests. Synthetic two-season PGlite workflow reloaded seven revisions, rejected stale and same-actor approval, skipped a private team and required an independent decision. Chromium checked discard and explicit save. No website consumer activated.


### 26 December · Purpose-specific evidence history
- Added older history beyond the initial 50 for a single purpose. Page by subject-purpose sequence with an independently refreshed latest decision. Return to latest and focus on the result. A guardian link added after verification or an unspecified relationship is marked for review.
- 135/135 local tests. Chromium checked past grant and newer withdrawal, clearing stale history and keyboard focus. Mocked data ports checked invalid cursors, lost grants and bounded scoped reads. No change to canonical consent decisions.


### 26 December · Find teams in the organisation overview
- Show seasonal placements on demand, or search by team name through collapsed branches. Distinguish additional units. Jump to the exact existing editor and focus its selector without leaving the page. No second query or list of team objects.
- 137/137 local tests over 36 files including real chart and editor components under an isolated shell. Seventy-unit synthetic chart at eight widths. Verified conflict suppression, editor focus from a secondary link, no writes and no team names outside the authorised context.


### 26 December · Stock follow-up on approved requests
- Show current units across all issues of that article to the same team and a direct link to the item. No return implied against a specific request.
- 138/138 focused tests. Synthetic PGlite and React rendering showed the correct total to the owner and reviewer after concurrent booking and approval retries. Hidden when team access is removed. Another user could not open the request.


### 26 December · Forms and inventory at phone and desktop widths
- Added an active review tab, readable dates, paired responses, and a clearer decision history. Group issued and repair quantities with availability and leave deadline exceptions in their own column. Replaced white-on-white legacy surfaces with shared palette tokens.
- 138/138 focused tests passed. Local synthetic SQL and static server renders using repository CSS, 7 screens × 8 widths from 320 to 1440 × both palettes. No measured horizontal spill. No browser sign-in or full Next build in this check.


### 26 December · Case work by deadline
- Show open measures by deadline, preserve original revision positions for saves. Personal tasks and results queues open the measures section. Show filters only where choices help. Switching between pending, personal, review and completed entries preserves typed feedback.
- 139/139 local tests. Isolated Chromium and PGlite with shared application styles exercised 14 synthetic revisions at 320, 390 and 1440 px with reload, assignment, result hand-back, completion, archive, revocation and reopen. No deployment.


### 26 December · Website structure review
- Detect repeated labels on the same level of the selected website chart or under the same team group, including spacing, case and compatibility characters. Preserve the same team label in distinct groups. Give the editor the affected label and parent. Keep independent review, opt-in, fallback and no publication.
- 140/140 focused tests. Synthetic SQL rejected duplicate selections without a new revision. Chromium checked blocked review at phone width and immediate recovery when unselected. Shared theme surfaces for organisation controls.


### 26 December · Private sponsor index
- Separated the narrow metadata read. Revalidate the current grant after the query, before rendering any private title. Clarify pending scan status and improve contrast.
- 143 focused tests in 37 files passed after a new revocation test first exposed missing protection. Local PGlite verified pending, approved fixture, archive, other-sponsor and other-tenant scope. UI checks at eight widths. The repository default workspace provider is unconfigured and the sponsor scan helper still needs a trusted byte adapter. No real scanner verification or release of pending documents.


### 26 December 2026 · 02h Zurich verification and handoff

- Resumed 931ed3d1. Code through e7ab86b89f22f2a98b5f30cec0fec4bca871c0fc, 67 ahead of STAGE 21aa16f3 and zero behind. Organisation 1dd27f7e, 396f5c2b, 8014d2db, 1f3fab2c. Forms and stock 9f8a54e3, 032b3330, cada2402, 41063a9d, bebc7eb4, 7358e902. Discipline 6a666462, d712d9c7. Sponsor 78336d14, e7ab86b8.
- Compared all 104 non-documentation files changed from deployed eccf6e2b with GitHub, matched after trimming trailing whitespace. Transformed 96 TS/JS files. 143/143 focused tests in 37 files. See PAGE-QUALITY-ROADMAP for isolated SQL, Chromium, dependency and timing evidence. No workflow runs returned on the code head. Partial local source only, no complete Next build, generated Prisma types or full typecheck.
- At 02:30 Zurich the Vercel custom environment env_gR9mYIW67SJrX1aCaweUaZP2HYyc bound only stage.sportclubevo.com, READY at eccf6e2b. Live fcallschwil.sportclubevo.com remained 33972264. No deployment, hosted DB work, permission changes, public output, messages or banking this run. Keep existing six isolated tables and fixtures. Do not replay.
- Next check head and active work first. Prioritise full build and authenticated integration when available. Verify organisation fallback and recipient permissions without publishing or sending, guardian evidence, stock approval retries, case revocation, access to the nine synthetic cases and scanner readiness. No trusted real scanner tested. Keep pending documents locked. Reconfirm custom domain exclusivity, isolated DB and tenant, outbound safeguards and exact tested SHA before the scheduled integration window. No merges or production changes.


### 26 December 2026 · Compare private incident corrections on demand

The current creator or lead can open and close a correction in Verlauf. Only changed fields cross the boundary. No old facts are serialized in the initial history list. 29 local discipline tests passed plus synthetic Chromium/PGlite across 14 revisions, including a successful historical read and stale and member-only denial.


### 26 December 2026 · Distinguish duplicate team, stock and account options

Material forms disambiguate repeated article and team labels. Loan history and staff references disambiguate repeated authorised names. Reserve literal names before assigning suffixes, including compatibility and case collisions. 146 focused tests passed, plus isolated PGlite stock and approval workflows.


### 26 December 2026 · Fix Prisma tenant status typing and strict form and case checks

Used exact GitHub schema and lockfile in a local, partial source tree. Generated Prisma 7.7.0 and Next 16.3.4 route types. Kept ACTIVE a literal, narrowed request presence explicitly and typed the invalid-input matrices. 146 tests across 37 files passed on locked packages. SWC processed 58 server and 20 client/action inputs. TypeScript 5.9.3 showed zero diagnostics on 95 changed source and test files or generated route validators after fixes. Project typecheck still fails on incomplete unchanged dependencies. No credentials or database connection used.


### 26 December 2026 · Withdraw internal website approval without losing team selections

Vereinsorganisation now supports a confirmed withdrawal as a new revision. Preserve the selection as a draft and return to the existing website fallback. Reapproval requires a different authorised person. Include parent team identity in private source stamps. Older team approvals using the previous format need fresh review. Local SQL passed nine revisions across two seasons, stale and double withdrawal, reapproval and opt-out. 48 organisation tests passed. No public consumer activated.


### 26 December 2026 · Separate consent and material person searches and recheck grants

Inventory and consent now have independent name searches. Local locked suite 149/149, synthetic material, forms and consent checks passed. Partial strict project has 0 changed-file diagnostics with 185 remaining outside the feature subset. No deploy.


### 26 December 2026 · Keep organisation role identities clear through selection and confirmation

Repeated names disambiguated per person, including multiple functions, search, edit, end and restore confirmation. 50 organisation tests passed with locked dependencies, including Chromium from 320 through 5120 CSS pixels. Changed-file strict diagnostics 0 in partial project.


### 26 December 2026 · Clarify seasonal primary changes and distinguish matching organisation names

Show which former primary units will become secondary before saving. Distinguish matching unit labels with active parent paths and same-name teams with private picker labels in the editor and selection screens. No source names change. Local locked 51 organisation checks passed, no feature diagnostics in partial strict project.


### 26 December 2026 · Show withdrawn website reviews correctly in private season history

Read withdrawal flag for each historical row. Regression test plus PGlite and local Next 16.3.4 Chromium smoke passed with synthetic context. Select parents, omit private team, preview team menu, require second reviewer, withdraw, reload, reapprove and suggest for next season without saving. No live publication.


### 26 December 2026 · Recheck live discipline roles before returning cases and recording changes

32 discipline tests passed with user and committee membership loss during requests. Combined local Next fixture and separate Chromium and PGlite run both passed 14 revisions with denial, conflicting edits, comparison, committee review, close, archive, revoke and reopen. No hosted access.


### 26 December 2026 · Distinguish name collisions in loan and consent pickers

Use the existing collision-safe name labels, including when names and ID endings match. Labels remain visible after selection. All 42 focused material and forms checks passed, including keyboard selection and closing the consent panel with a pending request.


### 26 December 2026 · Type the browser test fixtures across the five workspaces

Replaced 42 explicit-any assertions in eleven browser specs with fixture-specific types. ESLint across 96 scoped files has zero warnings or errors. Locked Vitest run covering 37 files passed all 156 checks locally. No changes to hosted services.


### 26 December 2026 · Restore native Node 24 discipline fixture generation

Moved the reviewer display helper to the server store, leaving only a type re-export in the pure workflow. A regression check executes the fixture generator under Node 24. The generated SQL rejected the wrong database, mismatched tenant key, missing and ambiguous admin in disposable PGlite. Two passes produced exactly 9 fictional cases and 31 revisions. No hosted seed was applied. 156/156 local tests passed. No diagnostics against changed files in the partial TypeScript check. Full project validation remains open.


### 26 December 2026 · Find open cases without an active lead and recover assignments

Show ‘Ohne aktive Fallleitung’ only for affected authorised lists. The creator can go straight to the existing editor, explicitly choose an active lead and confirm. Directory changes discard obsolete selections. 157 scoped tests passed using repository Vitest config. Chromium and disposable SQL verified deactivation, task return and denied former lead after reactivation.


### 26 December 2026 · 03h Zurich checkpoint for private workflows and isolated integration

- Resumed feature/sce-org-hub-20261225 from 1dc470b0. Last code commit cb5e3dd6100781317caae3a87b43474a1049def1. At the check, 81 commits ahead of STAGE 21aa16f3, zero behind, no GitHub workflow run returned for the code head. Subsequent checkpoint is docs only.
- Incidents 02e6bc31, 85da6367, 58148ea3 and cb5e3dd6. Restricted correction comparison, final active role checks, native Node 24 fixture generator fix, missing lead filter and explicit reassignment. Directory changes reset outdated selections. No automatic recovery where the creator is ineligible.
- Organisation 1b270920, d6431416, 10741972 and d7fbf424. Internal review withdrawal and reapproval, private season history, staff search, primary-to-secondary change preview and duplicate unit navigation. Team identity now participates in the internal review fingerprint. Recheck previously approved previews for a stale selection before reapproval. No publication.
- Inventory and forms b4882b8f, 0ab4e1d8 and e9f224bb. Separate inventory and consent search scope, collision-safe names and labels, keyboard picker. Types and test repairs 30c9f140 and 62bc52d7. See PAGE-QUALITY-ROADMAP for 157 tests, lint, partial type check and browser evidence.
- This run used local synthetic data only. No hosted DB, Vercel, outbound activity or PROD changes. Prior checkpoint reported STAGE eccf6e2b, live 33972264. Do not replay six existing tables or seeds. No deployment this hour.
- Next session check the branch and concurrent work first. Complete integrated build if possible. Test guardian and recipient policy against real permission wiring without sending, private website projection and fallback without publishing, and scanner availability without releasing pending documents. If local scratch survives, three-check/ts has the lockfile install and a partial source tree, three-check/local is a synthetic standalone Next host. Never deploy either. Refresh from exact GitHub head before use.
- Reserve 06h/07h for isolated integration. Confirm the custom environment binds only stage.sportclubevo.com, database sce_acceptance, tenant sce-stage-fca / fc-allschwil-stage and outbound restrictions. Use only an exact tested feature SHA and the approved per-deployment override. Verify domain, build logs, hosted auth, all five areas including the nine test cases, and unchanged live alias. Do not merge or target production.


### 26 December 2026 · Surface the latest consent decision for each purpose

Consent review now surfaces withdrawals and refusals across purpose histories, even outside the newest 50 rows. Direct drill-down stays on the selected subject and resets paging. 44 focused checks, targeted TypeScript and 96-file lint passed. Local generated Prisma and synthetic PGlite checked 504 decisions including a withdrawal older than 501 decisions for another purpose. No publication or hosted data.


### 26 December 2026 · Respect explicit tenant denials in private workflow grants

Fixed denied users still being listed as eligible reviewers. Scoped tsc passed, ESLint clean on 97 files, 159 focused tests passed. Local generated Prisma checked assignment refusal, stale session revocation, audience resolution and consent review on synthetic data.


### 26 December 2026 · Guard synthetic STAGE fixtures against inactive clubs and denied accounts

Hardened the four optional fixture scripts and their regression test. On a disposable local PostgreSQL-compatible database, the scripts failed closed for wrong database, absent tenant and denied reviewer. Two valid passes yielded nine cases with 31 revisions, nine stock rows and three draft requests without duplicates. Hosted fixtures have not been replayed.


### 26 December 2026 · Show seasonal team assignment history inline on demand

Open a team's Zuordnungsverlauf for its most recent 20 changes, including previous and current main unit, added secondary unit and order. Uses existing audit data. Pending integration on isolated STAGE.


### 26 December 2026 · Load material choices only for requests that need them

Forms with no linked material now defer article catalogue and team lists to explicit expansion, preserving existing drafts and the single focused article on review. Stock still rechecked at submission and approval. Long labels wrap in the collapsed selection.


### 26 December 2026 · Compact incident filters on phones and distinguish private PDF actions

Keep search and status visible with compact optional mobile filters and active count. Sponsor documents now distinguish PDF archive and restore from sponsor archive. Close upload on success. Allow a manual refresh of pending checks.


### 26 December 2026 · Prioritise older approvals and align request and stock times with club days

Reviewers can surface oldest submissions first, search the authorised requester, and see who is expected to decide. Omit missing categories and use the club time zone with an explicit zone for movement and request timestamps.


### 26 December 2026 · Reconcile stock balances with on-demand movement history

Show up to 20 movements at a time. Show the available count before and after each movement, borrowed and repair balances and the labels of changed article fields. Older movements load inline. Avoid querying the entire history and all previous borrowers on the initial article request.


### 26 December 2026 · Compare website selections with the last internal approval

Draft editing shows how many teams and units will be added and removed. A saved revision compares membership with its own season's latest earlier approval. Warn when replacing a reviewed version. Labels and structure still need a separate human check.


### 26 December 2026 · Check custom environment isolation under conflicting app settings

Guard regression tests for the existing custom target. No deployment or settings changes. The custom target must stay authoritative even with copied APP_ENV labels. Unknown names, wildcards and whitespace do not enable external providers.


### 26 December 2026 · 04h Zurich checkpoint for five private workflows and release readiness

- Resumed feature/sce-org-hub-20261225 from 09d659f2. Tested head c90ae8a86a6b4a1849fbad1ff52204b67c5780e6, 92 ahead of STAGE 21aa16f3, zero behind. No Actions run returned for this head. This checkpoint changes documentation only.
- 5df340f7 latest decision by purpose. 36369b22 effective denials, 25cf7f69 synthetic seed guards. 9d522955 team history, edabd9f0 deferred catalogue, f8c01b59 incident filters and PDF status. 67179bfe review queue and local times, e855010d movement balances, 7b5c4341 website selection comparison, c90ae8a8 provider policy tests. Details in PAGE-QUALITY-ROADMAP.
- Read-only Vercel check at 04:37 Zurich found the acceptance custom target bound solely to stage.sportclubevo.com, ready on eccf6e2b. Live alias unchanged at 33972264. No settings changes, deployments, hosted database operations, new infrastructure, live publication or outbound activity. Do not replay any of the six hosted tables or existing fixtures.
- Next session recheck GitHub before editing. Seek full application integration evidence and verify scanner availability without releasing pending files. Confirm isolated test account access, fixture counts and outbound configuration before touching STAGE. Reserve 06h and 07h for integration, one tested custom-target build where safe and authenticated workflows. Reverify environment ID, only the stage alias, sce_acceptance, sce-stage-fca / fc-allschwil-stage, outbound lockdown and exact SHA first. Never merge or target live.


### 26 December 2026 · Explain pending private PDFs when no scanner is configured

Show the limitation before upload and beside pending sponsor records. Hide refresh when no provider is configured. The isolated target has no scanner keys visible in the custom-environment metadata. Do not send files or claim a working scanner.


### 26 December 2026 · Surface expired material return dates before a review decision

Submitted team requests show the club-local return deadline, expired count within the current search and optional earliest due sort. Reviewers can request corrections before issue.


### 26 December 2026 · Distinguish selection changes from website tree changes

When a rename, primary move or reorder changes the chart without changing any selected IDs, flag the rendered change to the independent reviewer. No approval carry-over or website publication.


### 26 December 2026 · Reuse active stock labels and filter inventory by location and category

Add editable suggestions on new and existing items. Combine exact location and category filters, including empty values, with free text and lifecycle views. Remove dangling separators on unclassified articles.


### 26 December 2026 · Show personal and review deadlines in the confidential incident queues

Sort and label the assigned person's earliest open measure and the lead's earliest review separately from the case follow-up. General overdue and upcoming views keep the whole-case dates.


### 26 December 2026 · Show form changes in preview and skip identical versions

Compare the validated title, instructions and ordered fields before saving another version. Highlight new requirements and choice changes. Skip identical versions on the server, retaining explicit archive and restore actions.


### 26 December 2026 · Align private history and PDF dates with the club calendar

Use a shared formatter with a UTC fallback. Align website review, team assignments, consent withdrawals, case history and sponsor upload dates with inventory and requests. Keep ISO event times for machine-readable markup.


### 26 December 2026 · Add a read-only rehearsal check for the isolated fixtures

Once routing, target and safeguards have been independently confirmed, scripts/stage/org-hub-readiness.sql checks the six existing feature tables, active initial case administrator, case scope, candidate second administrator, articles, templates and unsubmitted drafts. This is diagnostic only and must never replace authentication, prove actual grants, reseed or auto-repair.


### 26 December 2026 · Keep the active organisation view across season changes

The season form now submits the current view after a local tab switch. Includes list, chart and overview FormData regression checks.


### 26 December 2026 · Find private case events by their displayed club date

Add the displayed club date and time to the in-memory history search inside a case. Tested around local midnight.


### 26 December 2026 · Prioritise request creation and bring the forms inbox into view on phones

Present Antrag erstellen first as a full-width phone action. Templates and consent history open inline with compact labels. Keep reviewer queue free of creation controls.


### 26 December 2026 · Surface overdue stock on phones and order it by oldest deadline

Compact native status picker on narrow displays with a direct overdue action on active lists. Keep category and location filters. Desktop keeps count buttons, sharing the same filter state.


### 26 December 2026 · Audit template versions inline without exposing old field text

Expand Versionsverlauf on a template, including archived ones. Load ten rows at a time, with author, club time, field changes by position, archive and restore. Existing assignments continue using their snapshot.


### 26 December 2026 · Add a selected organisation unit directly to the private audience preview

Select an active unit, then Zur Zielgruppe hinzufügen. Retain other choices, open the summary with focus and display only selected units. Adding a new unit clears stale totals and roster opt-in. Reopening the same unit never duplicates the selection. Subunits and rosters stay opt-in.


### 26 December 2026 · Keep overdue stock and filters together on narrow displays

Category and location share a row on narrow screens. Retain 44px controls with a direct overdue shortcut. The 320px regression budget places the first article above 260px in the component fixture.


### 26 December 2026 · Exercise paged template history and stale snapshot removal in Chromium

Regression coverage only. Production sources identical to 63483cb7. Three pages of 23 entries, no fetch on collapsed mount, no duplicate page on reopen and no stale history or internal error details after a version change.


### 26 December 2026 · 05h Zurich checkpoint for isolated integration and browser coverage

- Resumed feature/sce-org-hub-20261225 at 520d1cc7. Checked GitHub 05:41 Zurich. 283a3f56d348de041382cdaf08e19b4146079a75 is 109 ahead, 0 behind STAGE 21aa16f3. No Actions run returned. Runtime unchanged since 63483cb7. This checkpoint is documentation only.
- Organisation 670cc78a, 9c4aae7a, 2f90e260. Sponsor scanner messaging 7d946d14. Inventory and approval queue 3aec933d, 1a03555a, 4cb93772, 63483cb7. Forms e1fb7f1f, 7bfb8b46, 98687c6a, 283a3f56. Private cases aaceadd6, afbe902a. Local times e32a3836. Read-only readiness SQL 1702e98b. See PAGE-QUALITY-ROADMAP for test evidence.
- 05:34 Vercel read-only check found custom environment env_gR9mYIW67SJrX1aCaweUaZP2HYyc bound solely to stage.sportclubevo.com (READY eccf6e2b). Live alias fcallschwil.sportclubevo.com remained on 33972264. No deployment, hosted database access, live site change, merge, external communication, paid service or actual scan this session. Custom environment key names gave no evidence of a scanner. Keep pending downloads restricted.
- For 06h and 07h recheck the exact feature head and overlapping work first. Confirm custom target, alias, isolated sce_acceptance, sce-stage-fca / fc-allschwil-stage and outbound safeguards before hosted checks. Run scripts/stage/org-hub-readiness.sql read-only only if isolation is proven. Do not replay the six existing tables or fixtures. Verify account eligibility in the actual session, especially the additional inventory gates and a separate reviewer. No automatic grant changes.
- Integrate once via the specified Vercel custom target on a tested exact SHA. Never set production or change project settings globally. Check alias, SHA and build logs, then use only authenticated, fictional STAGE data. Keep approval internal, no website publication or live provider calls. Preserve time for fixes, avoid repeat deployments, report gaps at 08h.


### 26 December 2026 · 06h Zurich checkpoint for the isolated STAGE release and verification

- Resumed b5b7dd80e488e58cdffa9957175ffc202db17513 on feature/sce-org-hub-20261225. No competing source changes. STAGE branch 21aa16f3. Compared the 111 non-documentation changes since eccf6e2b with the local sources. Focused suite passed before the build.
- One isolated deployment at 06:00 Zurich, READY at 06:03. stage.sportclubevo.com resolves to dpl_A49KyfhcKxHUGtSrFAPTQebwqKva at b5b7dd80. Custom environment env_gR9mYIW67SJrX1aCaweUaZP2HYyc still has that single domain. The live alias remained on dpl_BF8X4HSpJC6jNK442MCAq8ihYgn4 at 33972264. No merge, global setting, grant, hosted data or schema change. No external communication, scanner call, live publication or banking action.
- Follow-up commits only affect tests and the standalone read-only readiness query. 092fc1b0 covers form decisions and readiness. 225dc590 covers website and template actions. 85d4b0a5 covers private cases and upload retry. 58b810da covers inventory. 9b5d37d0 checks seasonal consistency. All 310 tests passed. See [German test guide](SCE-STAGE-TEST-20261226.md), PAGE-QUALITY-ROADMAP and MODULE-ACCESS-REVIEW.
- 07h recheck the GitHub head and deployed SHA, alias pair and isolation before hosted work. No new deployment for test, SQL or documentation changes. Ignored automatic feature builds are expected. Never replay tables or fixtures. Only use an existing authorised STAGE session for fictional data checks. No role provisioning, production access, sign-in workaround or scanner setup. Report only at 08h, including links and unverified workflows.


### 26 December 2026 · 07h Zurich release checkpoint and regression tests for revocation and stock movements

- Started from a844c134 on feature/sce-org-hub-20261225. The deployed application is still b5b7dd80e488e58cdffa9957175ffc202db17513 (dpl_A49KyfhcKxHUGtSrFAPTQebwqKva). All subsequent changes are documentation, isolated verification SQL and tests. No build or rollout needed. STAGE branch 21aa16f3 was not changed.
- Rechecked Vercel routing and READY status. The acceptance environment binds only stage.sportclubevo.com. The live alias fcallschwil.sportclubevo.com remained on 33972264 and dpl_BF8X4HSpJC6jNK442MCAq8ihYgn4. No merge, production request, provider change, publication, paid service, banking or external communication. No hosted writes, grants, schema changes or fixture replays.
- ec8ad739 added the [offline PostgreSQL checks](../../scripts/stage/OFFLINE.md). This checkpoint extends named-loan and revocation coverage. Results in PAGE-QUALITY-ROADMAP and MODULE-ACCESS-REVIEW. Final counts are 310 focused Vitest tests, 32 Node checks including the parent test and 19 additional offline database tests. No full CI or 9.5 rating claimed.
- At 08:00 Zurich report only. Include the [German walkthrough](SCE-STAGE-TEST-20261226.md), [incidents](https://stage.sportclubevo.com/dashboard/vorfaelle-disziplin), [organisation](https://stage.sportclubevo.com/dashboard/org-units), [website preview](https://stage.sportclubevo.com/dashboard/org-units?view=website), [inventory](https://stage.sportclubevo.com/vereinsleitung/material), [forms](https://stage.sportclubevo.com/dashboard/formulare-freigaben) and [sponsor documents](https://stage.sportclubevo.com/dashboard/sponsoring/61638448-968f-4a19-88e6-8b80ccae8a04#dokumente).
- Hosted sign-in is still required. The admin identity and individual access were not verified in this browser. No second eligible reviewer was found for forms or website. A trusted scanner worker remains unverified, so do not use real contracts. No live menu sync. Existing consent records can be reviewed. No electronic signature or new consent capture was verified. The two finance warnings and installer advisories from the 06h build are still open.

### 26 December 2026 · Material, private cases and organisation checkpoint

- Started at `4ead1c8f` on `feature/sce-org-hub-20261225`. Application commit `a2ba4e8859e94c609797007de00938fd1b72a32a` adds inventory links to loans, repair bookings and issue, carries the selected stock queue back from detail and keeps person issue ready when it is the permitted path. Cases show urgent, due-today and overdue filters and direct links to the signed-in reader's measures or pending reviews. Open case rows remain scoped by the existing reader query. Organisation starts in Hierarchie with expandable branches. The chart opens on the top level and centres the first root where the layout is wider than the viewport. Existing management and season controls remain available according to access. Native form switches retain keyboard behaviour, required confirmation, disabled states and submitted values.
- Focused browser and workflow evidence is in [PAGE-QUALITY-ROADMAP](PAGE-QUALITY-ROADMAP.md). Run the authenticated STAGE checklist against the exact new application SHA before accepting. Pay particular attention to actual case reader access, issue/edit scopes and the season context. The local benchmark does not establish hosted performance or a UX rating.
- Read-only Vercel check confirmed that `acceptance` (`env_gR9mYIW67SJrX1aCaweUaZP2HYyc`) binds solely to `stage.sportclubevo.com`, still READY on `b5b7dd80`. The starting branch's automatic feature preview was cancelled. For the final session, recheck the exact candidate and the sole domain, the isolated database/tenant and deployment-only outbound safeguards. One isolated STAGE release is conditional on those gates. No deployment, hosted fixture write, migration, role grant, merge, outbound activity or live-domain change this session.

### 26 December 2026 · Kaderplanung and seasonal roster assignment

- Application commit `ad9e7b7d033a5c7e4df81c7c8d7ce91978d36b04` on `feature/sce-org-hub-20261225` adds private Kaderplanung and Struktur → Team → Kader. Compare seasonal player squads, filter Noch offen, add individual or batch what-if proposals and compare projected sizes. Existing target memberships and ineligible destinations are flagged. Drafts are confined to the open browser view and do not write to any service.
- The team view shows seasonal players, coaching and staff. Eligible existing players and trainers can be added to the current team after an explicit preview and confirmation. The batch uses the canonical roster services, serializable transaction and per-person audit records. Other teams, past seasons, club memberships and person capacities are preserved. Newly added or reactivated entries have website visibility disabled. Existing audience preview continues to source effective roster entries through the guardian and preference resolver.
- Gaps: saved planning drafts, staff assignment from this screen, canonical Hauptteam/Zusatzteam on person rosters, per-person effective date scheduling and ending or transferring inline are open. The team view links to the existing transfer and staff workflows. No schema or new privileges. See [quality evidence](PAGE-QUALITY-ROADMAP.md) and [access review](MODULE-ACCESS-REVIEW.md).
- Read-only Vercel inspection confirmed acceptance environment `env_gR9mYIW67SJrX1aCaweUaZP2HYyc` binds only verified `stage.sportclubevo.com`, READY on `b5b7dd80`. Recheck exact GitHub head, sole domain, isolated database/tenant and the deployment-only outbound safeguards before the single authorised final STAGE batch. Hosted signed-in acceptance, real transactional integration on that revision, and hosted performance are pending. No hosted data, schema, role, release, live-domain or outbound change in this session.

### 26 December 2026 · Kader lifecycle and comparable seasonal sizes

- Application commit `6626a537bcfb7d3011b4c77ba0c0e10eced8c329` retains the parallel communication roadmap and adds inline team changes to Struktur → Team → Kader. Current-season player assignments can transfer through the existing squad service after a source/destination preview and explicit confirmation. Player and trainer assignments can also end by archiving that exact roster row. Prior seasons, other teams and club memberships stay intact. The canonical staff catalogue is available for additions, with attendance and document-access flags forced off.
- Kaderplanung compares current and proposed team sizes using the stable Team ID across seasons. If a team has a different name in the starting season, that name is shown beside its count. Drafts still stay in the browser. Main/additional membership designation, scheduled individual effective dates, saved draft persistence, trainer transfers and staff departures remain open.
- Release handoff: at 10:23 Zurich, `acceptance` (`env_gR9mYIW67SJrX1aCaweUaZP2HYyc`) bound only verified `stage.sportclubevo.com`, READY on `b5b7dd80`. The existing deployment logs show the one-off ignore-build command `exit 1`, `npm install` and `npm run build` with deployment preflight. The postbuild nationality script exits outside the built-in production plus exact `STAGE` ref. The custom-environment variable metadata included the acceptance DB pins and no external provider allowlist entry. Verify inherited values, the isolated DB/tenant, provider lockdown, the exact GitHub head and approved deployment-only settings before the single final release. No hosted write, seed, release, or live-domain change in this pass.

### 26 December 2026 · 11h Zurich communication checkpoint

- On `feature/sce-org-hub-20261225`, started from `d57a4be9` with Sunrise 03 `3bdf1987` and the direct communication workspace already present. Application `fec3383d4efad8b6a456cf9d997a0a6a5d42fe90` consolidates the new club-message entry under Versand, retains the older routes and adds separate Entwürfe and Geplant filters. Acceptance opens the editor in draft-only mode. It requires an explicit audience, uses fresh preview counts, and requests recipient names only on demand. The personalisation API now verifies tenant, context access and canonical recipient eligibility before rendering.
- Synthetic checks at this application revision: 29 communication and icon checks across six files, plus 84 roster and deployment-guard regressions across eight files. The browser scenarios covered preview changes, draft-only save, keyboard switches and contextual Sunrise icon paint. Files were linted. See the page-quality and module-access checkpoints for scope and evidence.
- P1 remains open for validated standalone scheduling and approvals, separate Vereinsinformation/Partnerwerbung workflows, verified advertising consent and withdrawals, shared family addresses, and reply privacy end to end. Scheduled filtering is backed by the existing schedule state. The editor deliberately offers only draft and preview actions in Acceptance. Sponsor contracts, coordinated campaign steps and reporting remain open. Kaderplanung still compares seasons using existing assignments and labels its proposals as an unsaved preview. Canonical Hauptteam/Zusatzteam, dated assignments, durable private proposals and fuller trainer/staff operations remain open from the 10h roster checkpoint.
- Read-only Vercel check confirmed the sole verified domain of the `acceptance` environment is `stage.sportclubevo.com`, still bound to `dpl_A49KyfhcKxHUGtSrFAPTQebwqKva` from `b5b7dd80`. Use the 16:10 integration session for exact-head and isolation verification and for the single conditional STAGE release, with handoff by 16:55 Zurich. No hosted deployment, communication delivery, publication, data or access changes in this session.

### 26 December 2026 · 11:43 Zurich email eligibility follow-up

- Application `5cbef314ac0b4b801233fe11f837f14a16014119` makes enqueue and the existing delivery worker read the current tenant-bound account preference. A pending informational or commercial email is skipped if the relevant preference has since been withdrawn. A guardian account's withdrawal applies to both siblings' deliveries even when they share one address. Accounts sharing an address retain individual consent.
- For already classified advertising, internal recipients require an active linked account, an explicit opt-in, a known adult date of birth under the existing tenant safeguard, and their own account email. Minor and guardian-substitution snapshots, generic external contacts and bare internal addresses are excluded. The existing verified sponsor-contact consent path remains in use for business contacts. Generic campaign-purpose classification, actual household delivery deduplication, age proof for external contacts and verified end-to-end scheduling and reply privacy are still open.
- The integrated isolated workspace passed 128 tests in 15 files, ESLint and TypeScript for the touched paths and their dependency graph. The synthetic queue test exercises the actual enqueue and worker logic with mocked storage and transport. It queues a fictional sponsor campaign, withdraws consent and verifies a skipped attempt before rendering or transport. No hosted provider, fixture, delivery, role change or deployment was used.

### 26 December 2026 · Private Kaderplanung drafts

- Application `c5a2e159e2d8c85b35a9f20dfb462eb9e0bd8df0` on `feature/sce-org-hub-20261225` adds explicit save and reload of a private draft per club, authorised user and season pair. It reuses the canonical roster comparison, checks season and team ownership, current player status and age group, and revalidates any squad changes before saving. Stale revisions cannot overwrite another tab. Draft proposals never become team assignments or appear in audience, website or billing data.
- The additive migration `20261226112100_private_roster_plan_drafts` introduces a draft-only table. It was exercised in an isolated in-memory PostgreSQL-compatible database. No hosted migration was run. Environments awaiting the migration show the working comparison marked as an unsaved preview. The previously approved one-off Vercel release does not authorise changing deployment settings or enabling migrations.
- Local acceptance covered 143 tests across 18 files, including synthetic Chromium sessions at 320, 390, 1440 and 3440 CSS px, and targeted ESLint and TypeScript. Draft save/reopen, changed-squad conflicts and data source isolation are covered; authenticated STAGE, canonical Hauptteam/Zusatzteam and individual future effective dates remain open.

### 26 December 2026 · Inline Staff lifecycle

- Application `d05e8d80c09c253880156fef09ec35fb436178ac` lets a roster editor end one Staff assignment from the current seasonal Kader after preview and explicit confirmation. Only Staff assignments without existing document or attendance grants are offered for inline removal. The server rechecks the grant state, exact tenant, person, team and season, live roster permission and assignment revision. The canonical Staff operation removes the selected record and writes an audit event in the same transaction. Trainer, player, other seasons and club membership are preserved.
- The combined local regression suite passed 146 tests in 18 files, including Chromium at phone, desktop and ultrawide widths, and isolated SQL tests for the private draft migration. The verified branch contains the roadmap's Sunrise commit `3bdf1987`. Priorities for integration include migration availability for durable private drafts, exact head, authenticated STAGE sign-in and confirmation that outbound remains disabled. Hauptteam/Zusatzteam and individual future effective dates are still open.

### 26 December 2026 · Effective team audiences

- Application `bd322721e0c3d912696b9aa8b23f613f62183fc7` aligns structural Team audiences with the canonical active season used by the Kader. Injured and absent players stay in the effective group. Historical and future squads, inactive teams, inactive or foreign people and archived assignments do not enter it. Direct sender scope uses current Trainer assignments and effective OrgUnit appointment dates. Existing action permissions remain in force.
- The actual recipient preview loop was exercised with a fictional squad change, a guardian shared between siblings and a withdrawn preference. Delivery and publication stayed disabled. The combined local check passed 167 checks across 24 files, plus 67 operations, discipline and organisation regressions across 11 files. The seed-generator fixture test was excluded. Touched TypeScript and ESLint checks passed.
- Read-only Vercel inspection confirmed `stage.sportclubevo.com` is the only alias of `acceptance` (`env_gR9mYIW67SJrX1aCaweUaZP2HYyc`), still on READY revision `b5b7dd80`. Recheck the exact feature head and isolation in the 16:10 integration session. The additive roster-draft migration has no hosted verification. The application preserves the comparison in read-only draft-preview mode until the table exists. No separate STAGE release was performed.

## 2026-12-26 · Development manifest v2.0

[Full standard and release record](SCE-Manifest-v2.md) added to feature-branch documentation. Review dependencies and access at completion. Target performance 9.5 with the limited §8.5 exception. Documentation review only. Automated coverage of the impact inventory remains to be assessed. No STAGE or PROD release.

## 2026-12-26 · Tulip Digital standard v2.1

[Universal manifest](../TULIP-DIGITAL-MANIFEST.md) and [SCE style guide](../design/SCE-WEBAPP-STYLE-GUIDE.md) aligned. The previous manifest path is now the SCE appendix. Theme implementation and route-level evidence are separate work.

### 26 December 2026 · Communication sender scope

- DIRECT and ORGANISATION contexts with a conflicting tenant now return an empty restricted scope before permission resolution. Existing grants and role definitions remain unchanged.
- Independent membership reads and audience expansions run concurrently in two phases. Lookup failures reject the result. The unit, team and sender union preserves order and uniqueness.
- Local Vitest passed 8/8 sender scope tests with mocked persistence and synthetic identities, including denied scope, overlap and partial failure. No measured latency claim. Full build, integration checks with real database permissions and isolated STAGE verification are pending. No deployment or delivery. Include in the existing integration batch.

### 26 December 2026 · Communication purpose and scheduling

- Application `75450829` adds an explicit `Vereinsinformation` or `Partnerwerbung` choice to the existing club-message and campaign editors. The purpose and selected sender survive reopening a draft. The standard audience and publication paths require a selected audience. An older neutral draft with an explicit audience retains its existing rules.
- Vereinsinformation uses its own preference category in audience preview, personalisation and delivery-time validation. Partnerwerbung and sponsor-based audiences, including mixed selections, are draft-only. The standard preview, approval readiness, scheduling, publication and email queue paths fail closed. Full advertising consent, age and unsubscribe workflows and sponsor-contract campaign links remain pending. Outbound stayed disabled during verification.
- Schedule creation, rescheduling and cancellation use tenant-scoped version checks. A cancelled schedule can be booked again with a fresh attempt. Processing rows cannot be replaced. This application change needs no schema migration.
- Exact application files matched the 33 locally tested Git blob hashes. In the final local run, 260 tests passed across 38 files. The synthetic seed-generator test was deliberately excluded. TypeScript and lint passed in the local QA workspace. The initial hierarchy browser timeout cleared with fewer parallel workers.
- Vercel read-only checks reconfirmed Acceptance `env_gR9mYIW67SJrX1aCaweUaZP2HYyc` has the sole domain `stage.sportclubevo.com` and remains at ready commit `b5b7dd80`. Hosted build and authenticated checks are pending. The isolated release decision stays with the 16:10 Zurich integration session.

### 26 December 2026 · Primary and additional player teams

- Application `01d008bb` adds Hauptteam and Zusatzteam for players in Struktur → Team → Kader. The editor supports batch additions and can make an existing additional team the primary team. The preview identifies both teams and shows the immediate Swiss effective date. A change of designation preserves both effective roster entries. A separately confirmed physical transfer archives the source entry and moves its primary designation to the new entry. Future effective dates and primary designation for trainers or staff remain open.
- The primary designation lives on `PlayerSquadMember`. The additive migration `20261226131500_roster_primary_team` enforces one primary team per person and season, validates the selected season, and clears the designation when its assignment ends. No existing roster is inferred or backfilled. Before the migration, the existing roster actions continue and the new designation controls stay unavailable. The private planning migration remains independent.
- 269 local regressions passed across 39 files. The seed-generator test was excluded. Two disposable PostgreSQL-compatible tests passed against the actual migration, using fictional identities. Targeted TypeScript and lint passed. Client regeneration was blocked by automatic review when Prisma attempted to reach its external checkpoint service. A full build and signed-in STAGE checks remain pending.
- Read-only Vercel verification found Acceptance `env_gR9mYIW67SJrX1aCaweUaZP2HYyc` bound solely to `stage.sportclubevo.com`. The alias still points to the ready deployment for `b5b7dd80`. Neither roster migration was applied to STAGE in this session. Include the tested feature branch head in the single integration decision.

### 26 December 2026 · Posteingang reply privacy and compose entry

- Application `dc3b57d8` gives Posteingang one contextual Neue Nachricht entry to the existing direct editor. Versand keeps the existing club composer. Both routes and their permission checks remain in use. The four workspace sections, Mehr and the main action use the existing Sunrise icon system. `598167f9` converts inbox row selection to accessible switches and preserves the mixed select-all state.
- E-mail replies require a reviewed inbound message. Before transport the service rechecks the actor, mailbox, linked message and exact address. An SCE reply can proceed only if its current eligible audience matches the existing recipients. If the circle has changed, the editor keeps the text and directs the author to a new message. The reply, snapshots and conversation update are atomic. Inbox lists, details and reply responses use private, no-store caching.
- STAGE direct messages offer recipient and text preview. The direct send and inbox reply service boundaries block new delivery there, including historical entry points. Status checks stay read-only and author-scoped. These changes require no schema migration. Full shared composer consolidation, internal inbox notes, advertising activation and sponsor campaign links remain open.
- 291 selected local regressions passed in 44 files with fictional identities and mocked transport. The seed generator was excluded. Targeted TypeScript passed. Lint reports the same nine existing React hook diagnostics in the inbox workspace and no new diagnostics. All 24 application blobs matched the QA files. The full hosted build and signed-in checks are pending.
- Read-only Vercel metadata confirmed the sole binding of Acceptance `env_gR9mYIW67SJrX1aCaweUaZP2HYyc` to `stage.sportclubevo.com`, still READY on `b5b7dd80`. For final integration, recheck the current feature SHA and that binding. Separately verify the isolated database and tenant, authentication and outbound policy before the single deployment decision. Both roster migrations are still pending on STAGE. No schema, deployment or provider operation ran in this session.

### 26 December 2026 · Final integration and STAGE decision

- Integrated the existing Material & Inventar direct actions and filtered queues, scoped Vorfälle & Disziplin actions and deadlines, expandable Vereinsorganisation, inline Kader operations, private Kaderplanung and communication changes on the feature branch. The roster history and tenant gates remain authoritative. Audience preview uses the effective roster and tests guardian preferences. Planning drafts are private and are never part of the audience.
- `46b2eeb6` gives a disabled inbox conversation its reply-lock error before checking the reviewed target or preparing a signature. The existing shared inbox, deep links and direct-message tests now exercise the accessible selection and the current reply scope. `1ee44c9b` adds the two missing destination icons for Versand and Kampagnen in the global communication menu.
- The final local source suite passed 382 tests in 60 files. The guarded fixture generator was deliberately excluded. It included Chromium, the legacy communication fixtures, roster and audience isolation, material, discipline, deployment-boundary tests, and both roster migrations in a disposable PostgreSQL-compatible fixture. Targeted TypeScript and lint passed for this integration slice. The nine earlier React hook diagnostics in the wider inbox workspace remain recorded above. GitHub application and test blobs matched the QA workspace.
- **STAGE release held.** Vercel reconfirmed project `prj_uZ3KZdQEakdAPuowIoG2QABgWB1G`, custom environment `env_gR9mYIW67SJrX1aCaweUaZP2HYyc` and the sole configured custom domain `stage.sportclubevo.com`. Its existing READY deployment is `b5b7dd80`. The configured database fingerprint matches the expected pooled address for `sce_acceptance` in the separate Acceptance database project. Billing transport is configured as disabled and test delivery as false. This metadata does not attest the live connection, signed-in synthetic tenant or all outbound provider and worker settings.
- The Acceptance compute was idle and the existing Vercel team is on Pro. Cost-free hosted execution was unverified. No database compute was started and no release was created. The complete build, authenticated STAGE integration, hosted availability of the two roster migrations and the 9.5 quality target remain unverified.
- Roadmap gaps include future-dated effective roster changes, primary designation for coach and staff, a fully shared editor, internal inbox notes, end-to-end advertising consent and opt-out, sponsor-contract campaign coordination and aggregate reporting.

### 26 December 2026 · Evening P1 priority · Benutzer & Zugriffsrechte

Immediately after P0 or during release waits, implement the [three-role access plan](MODULE-ACCESS-REVIEW.md#three-role-access-plan). The approved product model has SCE Superadmin, Tenant Admin and User. Club functions are independent. Prioritise the single-page user editor, effective access preview, server enforcement and safe reconciliation before bulk tools. Preserve existing production rights.

First slice: lib/permissions/access-review.ts compares two supplied snapshots without writing grants. Nine synthetic Vitest cases and targeted strict TypeScript passed locally. This does not yet resolve live rights, migrate users, or provide the editor. No new route or permission. Pending authenticated STAGE checks and reviewer sign-off.

### 26 December 2026 · Evening access editor and release checkpoint

- Base `b197dae5` → `5d44b13f` → this catalogue and regression commit. Work remains on `feature/sce-org-hub-20261225`. Check the head before starting another batch. Open Administration → Personen & Zugänge → Zugriffsrechte at `/dashboard/admin/people-access` with a qualifying system admin and active club. Existing roles are preserved. See [module access review](MODULE-ACCESS-REVIEW.md#three-role-access-plan) for eligibility, role boundaries and open work.
- Search for an active synthetic user. Verify that Verwalten also selects Lesen, removing Lesen previews both changes, discard writes nothing, and save requires review. Verify Effektiver Zugriff and Verlauf after reload. The editor supports six feature pairs, 140 separately explained capabilities and eight excluded platform keys. Actual tenant prerequisites apply. Sensitive and scoped rights are not assignable in this editor. System roles are display-only.
- Local evidence in a partial checkout with synthetic auth and fixtures. 38 access tests passed. Wider suite including those tests passed 499 across 83 files, plus the one filtered Node 24 seed-generator check passed separately after loading its four source fixtures. This only inspected generated SQL. Both roster migration files passed disposable PostgreSQL-compatible tests. The inventory test now counts item links separately from quick actions. The inbox reply test accepts the configured Chromium executable. Mock transport only.
- Isolated Chromium walkthrough with simulated server responses at 320, 390, 960, 1440 and 3440 px covered search, keyboard change, review, save, separate-rights search, history, locked admin and Sunrise glyphs. Targeted strict TypeScript, page diagnostics and changed-file ESLint passed. No full Next build. A temporary real Prisma client and in-memory PGlite fixture with minimal tables and simulated login passed persistence, stale revision, audit delta, restricted memberships, mixed scopes and cross-tenant denial. The local harness is outside this commit. A three-right save fell from 60 to 47 SQL statements. Reload remained at 34. Timing varied, so hosted performance and all independent 9.5 scores remain unverified.
- Release held. Vercel metadata showed the sole verified acceptance domain stage.sportclubevo.com on `b5b7dd80` and unchanged live alias on `33972264`. The automatic preview for `5d44b13f` was cancelled by the ignored build step returning zero. No manual deployment, configuration edits, hosted migrations, seed execution or live grants. Git checkout failed TLS trust verification. The GitHub connector supported pinned reads and fast-forward updates. Do not disable certificate checks.
- Next release prerequisites are a full trusted checkout and build, proof of no incremental cost, actual sce_acceptance database and active sce-stage-fca / fc-allschwil-stage identity, outbound and worker safeguards, and migration history plus schema checks. Apply only verified pending additive private draft and primary team changes. Never replay. Reconfirm sole STAGE routing and exact tested head before a single authorised release. Then test authenticated desktop and mobile flows, revocation and concurrency. Continue scope editing, safe transfer of the last administrator, legacy access/session reconciliation, Kaderplanung, communication, icon/status audit, sponsor scans, consent, Finance and measured acceptance.

### 26 December 2026 · 19:00 Zurich · Access and acceptance checkpoint

- Draft #1165 remains based on STAGE. `b700fae6` separates unit and club assignments and adds an offline access rehearsal and read-only roster migration inventory. `2dc92924` protects membership changes and requires an effective surviving Tenant Admin. See [module access review](MODULE-ACCESS-REVIEW.md) and [offline verification](../../scripts/stage/OFFLINE.md).
- A full checkout with locked dependencies reached successful Prisma generation, deployment preflight and Turbopack compilation. The full build stopped at TypeScript. A separate full compiler process was killed with exit 137. Scoped compilation passed. No build or deployment gate was waived.
- At 19:33 the verified acceptance domain was stage.sportclubevo.com alone on `b5b7dd80`. The live routing metadata still pointed to `33972264`. Vercel confirmed that the automatic preview of `2dc92924` was skipped by the ignored build command. No deployment requested.
- Hold hosted work pending a successful full build of the exact candidate, proven zero incremental cost, runtime database and active tenant identity, delivery and worker safeguards, and direct migration ledger and definition checks. The acceptance compute was idle and metered. No wake, hosted SQL, migrations, publication, messages, or role changes. Reconfirm every gate before acting. Do not infer hosted state from the offline rehearsal.

### 26 December 2026 · 19:50 Zurich · Local handoff for draft #1165

- `d8c45359` and `41010cee` add transactional role audit and synthetic end-to-end component coverage. See MODULE-ACCESS-REVIEW.md for scenario boundaries. On the latter tree 48 offline and 26 design and interaction tests passed. ESLint on the changed code and a focused strict TypeScript check passed. Older access and operational forms now use switches. The older profile editor requires individual permission selection. Progress states render blue and status icons keep semantic paint.
- Static icon inventory on that tree covered 262 authenticated routes and the shell. The route matrix classified 192 as mixed by design, one consistent, 28 with legacy mixes and 42 requiring review. Review 62 legacy occurrences with an available master. This inventory cannot certify visual quality, contrast or performance.
- The full build remains unverified. Library and component incremental compiler passes succeeded on `d8c45359`. The project-wide compiler exited 137 and the separate retry lost its terminal connection. Rebuild the latest head in a suitable environment without skipping type checking or deployment guards.
- At 19:52 Zurich the custom environment listed only stage.sportclubevo.com at `b5b7dd80`. Live alias metadata still pointed to `33972264`. No hosted SQL, migrations or deployment. The acceptance compute was idle on a metered plan without proof of zero additional cost. Confirm cost, runtime identity, synthetic tenant, outbound isolation, ledger and schema before any database change. Do not replay either roster migration. Authenticated STAGE smoke checks and independent quality measurements remain open.

### 26 December 2026 · 21:58 Zurich · Draft #1165 handoff

- Resume from the current feature head after `8f28e2e6`. See MODULE-ACCESS-REVIEW.md for the transactional checks, repeat-invitation preservation, editor revisions and test coverage. Next prioritise sensitive-right reconciliation and cross-session checks. Continue to guard private records separately from role labels.
- Local build on `1c4cb872` passed Prisma generation and deployment preflight, compiled with Turbopack in 103 seconds, then exited during TypeScript without a file diagnostic. Standalone TypeScript on the `4aa14d4e` tree with a 7040 MiB heap limit received SIGKILL after 168 seconds. Focused checks succeeded. Use a memory-sufficient existing runner or split diagnostic checks without weakening the full release gate.
- At 21:56 Zurich, Vercel metadata showed only stage.sportclubevo.com on the acceptance environment, READY at `b5b7dd80`. Live alias metadata remained at `33972264`. No deployment or hosted SQL. Zero incremental database cost, actual database identity, tenant, migration ledger and outbound safeguards remain unverified. Only the two pending additive roster migrations are in scope after those checks. Never replay earlier tables or execute disposable rehearsal SQL on hosted services.

### 27 December 2026 · 08:54 Zurich · Overnight release handoff #1165

- Rights first: refreshed delegated actor/target eligibility; person assignment creation safeguards; exact relation tenant predicates, private account/guardian data redaction; versioned atomic audited assignment writes and roster removal; seasonal canonical roster primary/secondary indicators with independent authorization. Keep effective-rights reconciliation, authenticated multiple-account isolation/revocation, role/template coverage and independent UI/device acceptance open. See MODULE-ACCESS-REVIEW.md for individual commit evidence.
- Broad local People regression 676 passed / 1 skipped (separate guarded DB fixture excluded); latest changed-scope TypeScript passed; aggregate offline earlier this cycle 138 passed / 22 suites. Previous local full build compiled then exhausted memory in TypeScript. Bounded route diagnostics passed, remaining root diagnostics not fully green. Hosted predecessor CI 5/6 workflows passed; real local PostgreSQL consent CI failed independent reviewer/hold scenarios. Fix synthetic fixture with a separate authorized reviewer and rerun, without weakening policy.
- Next authorized cycle: complete real full build and CI, prove isolated runtime/database/cost/outbound state, inspect both pending additive roster migrations without replay, then single exact-SHA STAGE release and authenticated mobile/desktop workflows. No PROD/merge, hosted SQL, delivery or publication. At 09:00 cutoff report only. Current STAGE READY b5b7dd80, existing live alias READY 33972264, neither changed by this cycle. No 9.5 acceptance score claimed.

### 27 December 2026 · daytime recovery through 16:00 Zurich

Michael prioritises all recent work release reconciliation, a full modern Finance upgrade across the 14 views, and a realistic, privacy-safe STAGE refresh. See [daytime handoff](SCE-DAYTIME-HANDOFF-20261227.md) for the confirmed Vereinsentwicklung schema incident, exact two isolated repairs and remaining release/fixture gates. No raw production clone or live-linked merge; the 9.5 targets remain unverified.

### 27 Dec — consolidated STAGE first, connected Finance after

Michael explicitly prioritises the tested last-days release to isolated STAGE before implementing additional Finance UI. The [connected Finance workspace target](../design/SCE-FINANCE-CONNECTED-WORKSPACE-20261227.md) covers all fourteen requested entry points and the shared workflow/data/rights/quality contract; 9.5/10 is an independently measured acceptance target, not achieved. See [daytime checkpoint](SCE-DAYTIME-HANDOFF-20261227.md) for actual anonymous refresh and completed roster migrations, no replay. Full build and safe release remain P0.

### 27 Dec 12:41 — remaining P1 design and authority acceptance

- Real local isolated PostgreSQL 48/48, six new strategic multi-account boundary cases, plus offline access browser 32/32. Hosted authenticated multi-account acceptance remains mandatory.
- Sunrise audit of 263 route modules: 58→51 legacy domain, 51→46 unresolved existing masters, 31→28 unknown; 11→9 possible icon-control accessibility findings. Continue contextual review, no blanket utility replacement, no asset geometry change. The old artwork-history tests need a complete Git history and historic icon closure suite still has failed assertions. Do not mark the application-wide icon/status audit or 9.5 target complete. Finance icon and workflow implementation follows consolidated STAGE acceptance, as requested.
- Canonical ledger 364/364 already reconciled. No replay. Release cost/allowance proof and exact-head green full build, isolated authenticated acceptance, independent actual private scanner remain outstanding. See daytime handoff.

### 27 December 2026 · interactive CR run 17:25–22:00 Zurich

Michael reopened a separate, feature-only change-request run after the earlier consolidated isolated STAGE release. [Interactive CR register and evidence](SCE-INTERACTIVE-CR-20261227.md): Copper Flow, Vereinsentwicklung/meetings, Teams, flexible membership/fees and multisport tenant self-service. Do not deploy automatically; do not merge to live-linked STAGE branch or promote PROD. No 9.5 score before independent acceptance.

### 27 December 2026 · Check the team audience in seasonal organisation settings

A private counts-only preview now scopes to a single active team season and its confirmed primary unit. Future work can offer explicit handoff to a saved target group while preserving independent review and send authority. Actual device and authenticated STAGE evidence remain pending in the interactive change record.

### 27 December 2026 · Club sport representation and membership coverage

Club administrators can configure sport representation in Darstellung. Unknown and multisport profiles use neutral examples. Football and Basketball have separate field geometry, and meeting rooms have their own symbol. Membership catalogue managers can preview active legacy periods and archived-type references by counts, with no automatic classification. Next review the tenant setup and per-team sport settings, safe per-person reconciliation and effective-dated tariff mapping. All changes are in the [interactive draft run](SCE-INTERACTIVE-CR-20261227.md). Local component and disposable database evidence is recorded there. Hosted build on the current head, authenticated roles and independent device scores are still required.

### 27 December 2026 · Private goal documents

The goal detail links eligible exact Workspace versions through existing authorities and a positive clean verdict. The feature uses an additive tenant-bound reference and private on-demand UI. See the [interactive CR evidence](SCE-INTERACTIVE-CR-20261227.md). Pending follow-up includes authenticated mobile and role checks, real workflow latency, and an approved isolated migration/deployment. The private scanner service remains deferred.

### 28 December 2026 · Stable contribution tariff identities

The interactive batch adds durable tariff IDs on explicit catalogue save, preserving identity through renaming and family-template configuration without rebinding legacy invoices. Next implement independently effective-dated category-to-tariff links with tenant/authority constraints, historical identity retention and preview-only reconciliation; then family/multi-membership rules and tenant onboarding. See [interactive CR batch AD](SCE-INTERACTIVE-CR-20261227.md). Exact-hosted gates and actual authenticated/device acceptance remain mandatory.

### 28 December 2026 · Effective-dated contribution configuration

Batch AE now persists tenant-bound category-to-durable-tariff links with inclusive dates, preserved history, audited explicit configuration, and counts-only selected-day preview. Existing rates, invoices and memberships are not changed. The additive migration was rehearsed only on local disposable data. Next: reconcile family and multiple eligible membership tariffs without double counting, define explicit eligibility/exception policy and versioned rate history, then connect flexible catalogue onboarding and governed reconciliation. Scope and proof: [interactive CR batch AE](SCE-INTERACTIVE-CR-20261227.md). The latest exact hosted build, migration review and authenticated device/user acceptance remain release gates.

### 28 December 2026 · Family preview and category onboarding

Batch AF reports aggregate multi-membership and same-tariff overlaps; optional family-relationship review counts current recorded guardian links only, with separate contact authority and no inferred payer, household, discount or bill. Batch AG adds explicit custom-category setup to the existing empty tenant catalogue and administration navigation, preserving legacy records and independent grants. Next: governed individual legacy reconciliation and tenant onboarding/competition-profile gaps, then explicit billing eligibility/exception policy and versioned rate history. See [interactive CR batches AF–AG](SCE-INTERACTIVE-CR-20261227.md). Exact hosted build, migration review and authenticated device/user acceptance remain release gates; no automatic deployment.

### 28 December 2026 · Season funding planning (CR058)

Batch AJ adds a read-only, approved-annual-baseline-bound planning preview with canonical team-season and primary organisation review, capped proposals and explicit not-saved state. Full-season committed/actual/remaining figures, persistent funding approvals and trainer spending authority remain open. See [interactive CR batch AJ](SCE-INTERACTIVE-CR-20261227.md).

### 28 December 2026 · Shared maintained native source (CR077)

Batch AP incorporates the final reviewed native source into `apps/mobile` without runtime server route activation, with an explicit client/contract + simulated screen check in existing feature CI and separate blocked backend/native export gates. Continue CR075 canonical participant/guardian/trainer scope, CR076 approved policy and isolated API authorization, local native package lock/export and actual phone acceptance. The original source archive remains preserved, no deployments. See [shared delivery](../mobile/DELIVERY.md) and [consolidated handoff](SCE-WEB-NATIVE-HANDOFF-20261228.md).


### 28 December 2026 · Exact own-account membership and participant visibility (CR075)

29 December 2026 · Native post-action scope. The mobile client now checks the initiating user, membership, club ID and key again before fetching work after a command. A changed session fails with 409 and clears drafts through the existing screen error handler. Success messages omit the participant label. No new grants, server endpoints, uploads or data changes. Offline Node 24 client and impact suite passed 65/65 against the 37713ee base with this patch, and 68/68 with #1186 applied locally. Mounted screens, real roles, transactional revocation, native device and release checks remain open.

29 December 2026 · CR075 response scope. Explicit conflicting club IDs now withhold the member logo, fallback colours or the entire work list. A conflicting user, club or membership on an acknowledgement leaves the result uncertain. The client refreshes from the original account without resending the command. Older responses can omit the new optional scope metadata. No new roles, endpoints, data writes or permission grants. The server remains authoritative for all roles including guardians and trainers.

Six regression cases failed on the prior draft. The revised client passed 60 client, contract and action tests in isolated V8 with a simulated transport and test adapters. A combined source check including #1186 privacy passed 80, including those 60. The repository mobile impact script passed against in-memory staged files. Repeat the native Node checkpoint, staged Git check, screen and device flows and signed-in server tests before release. No hosted data used.

Batch AQ reuses the live membership predicate across session resolution and own-account self-service participation, with repeat exact membership on sensitive read/command preflight, latest subject/roster read scope and the existing approved-training visibility rule. Still P0: actual verified guardian authority lifecycle (not inferred from a relationship label/consent), explicit trainer capabilities, all remaining event/communication/document/material scopes, transaction-level concurrent revocation/publication, native API identity/contract and device acceptance. No new rights or routes. See [consolidated handoff](SCE-WEB-NATIVE-HANDOFF-20261228.md) and [CR register](SCE-CHANGE-REQUEST-REGISTER.md).


### 29 December 2026 · Workspace file version isolation (CR074)

The download resolver checks the selected version against the tenant, document and exact current or requested version before returning storage metadata. Valid links keep their original destination. Inconsistent records are unavailable and require separate data review. No new grants, writes, migrations or upload changes. Existing route ACLs and scan modes are unchanged.

Node 24 offline tests against 37713ee plus this draft passed 14 resolver checks and 18 delivery checks with synthetic Prisma, audit and storage adapters. Reproduce the delivery suite with `node --test scripts/workspace/document-delivery-scope.check.mjs`. It checks the clean-only path, not effective general tenant policy or real scanner operation. Verify live access revocation, pre-existing data consistency and role parity on isolated STAGE before release.

### 28 December 2026 · Current audience matching for Workspace and Dokumentation (CR075)

Batch AR corrects shared dynamic audiences against existing explicit resource ACLs: active linked person/user/tenant, rooted active org and time/season window, exact current team roster and team-specific function with matching season and canonical org placement. No new permission or grant. Preserve independent org-only seasonless functions, primary/secondary placement, current dual-role/team scopes, and separately authorized module/admin gates. Legacy seasonless team functions and missing/inconsistent org placements are denied as resource audience evidence, pending explicit owner reconciliation (no automated backfill or expansion). Current actor snapshot is not atomic through later content delivery or write; verify session/permission and publication boundaries in remaining modules before release. See [interactive CR batch AR](SCE-INTERACTIVE-CR-20261227.md).

### 28 December 2026 · Current trainer match squad and player release (CR075)

Batch AS denies the former historical/revoked allocation-only access path for match squad and player release, checks the exact nested route team/season and current eligible notification recipients. Preserve independent existing tenant capabilities; no escalation from a roster, staff title or org-scoped role. Continue verified guardian authority, explicit trainer capability mapping, remaining personal agenda/participation/publication and material/communication scopes, notification delivery and offline revocation, native API activation review and device tests. Measure complete endpoint latency independently: allocation-only synthetic query overhead increased despite eliminating a sequential person lookup. No actual grant or send. See [interactive batch AS](SCE-INTERACTIVE-CR-20261227.md) and [handoff](SCE-WEB-NATIVE-HANDOFF-20261228.md).

### 28 December 2026 · Personal programme relevance and persisted dashboard (CR075)

Batch AT aligns personal current team/season and rooted org membership/function context with canonical relationships and adds live v5 snapshot scope validation before dashboard disclosure, including revocation, relink and permission mismatch. Older snapshots are misses until regenerated, not reused with stale team access. This is a coarse scope comparison, not proof of each individual resource's publication or recipient eligibility. Follow up on remaining guardian authority, individual resource changes, queued/offline cache and live performance. Engineering acceptance debt: 16 identical existing failures and two unhandled mock rejections on the unchanged AS baseline and broad programme candidate runs; update stale presentation/calendar assertions and match/tournament/club-event mocks without weakening existing mandatory gates. See [batch AT](SCE-INTERACTIVE-CR-20261227.md).

### 28 December 2026 · Guardian participation and requirement recipient policy parity (CR075)

Batch AU shares the existing tenant's live minor-response restriction and active identity/relationship conditions across self-service command/read and individual/batched Requirements recipient projections; uncertain age cannot bypass a disabled restriction. Independent self path and existing known-adult policy semantics preserved, no new rights. General authority verification/enrollment/revocation (not an ordinary relationship or consent receipt), cache guardian roster and relationship revocation, write-boundary enforcement, queued/delivery and native/offline protections remain P0. Synthetic 250-subject comparison selects the reduced forward model read and bounded faster secure inverse batch, with inverse cost documented and full endpoint performance unverified. See [interactive batch AU](SCE-INTERACTIVE-CR-20261227.md).

### 28 December 2026 · Live family-scoped dashboard / obligations (CR075)

Batch AV invalidates internal persisted personal dashboard v5 data on the next read; v6 matches fresh family identity, policy and exact active roster before and after hydration and around rebuild. Live attendance obligations now enforce current active rosters and exact approved training/canonical match or tournament ownership. No new grants. Retain independently authorized roles, legacy MATCH handling and separate planning access. Complete verified guardian authority, resource-level publication/recipient changes on cached rows, command-time and atomic revocation, mobile API/no-store/offline acceptance, authenticated p95 validation. See [AV evidence](SCE-INTERACTIVE-CR-20261227.md#batch-av--live-family-scope-and-exact-personal-attendance-obligations-cr075-28-december).


### 28 December 2026 · Self-service participation command boundary (CR075)

Batch AW revalidates exact own-account membership, current canonical actor/source, roster and existing strict event context after the response lookup and on unique-create retry, including web/API and PersonalActions entry points. Invitation commands also require exact active membership; club-event replies recheck their own invitation audience and actor. Keep independently authorized trainer/admin writes unchanged. Late revocation denied in disposable tests; no general verified guardian authority or atomic guarantee. Next: unify explicit scheduled/published match/tournament and training-session visibility across participant readers/commands, preserving supported imported fixtures and independent planner access; still treat resource-level audiences, stale/offline commands and atomicity as release blockers. See [AW evidence](SCE-INTERACTIVE-CR-20261227.md#batch-aw--live-participation-command-boundary-cr075-28-december).


### 28 December 2026 · Actionable sporting event status parity (CR075)

Batch AX makes only SCHEDULED team match/tournament and training-session records actionable in the personal participation list, attendance obligations and strict self-service command resolution. This matches the existing scheduled training reader and invitation policy, while preserving independent staff/planning resolution. No new authority. Reconcile match/tournament review-stage and source (particularly legitimate imported fixtures) before enforcing publication as a separate policy; do not confuse lifecycle with approval. See [AX evidence](SCE-INTERACTIVE-CR-20261227.md#batch-ax--scheduled-only-self-service-sporting-participation-cr075-28-december).

### 28 December 2026 · Actionable sporting event publication parity (CR075)

Batch AY shares approved/published review eligibility across existing member/public event readers and uses the scheduled variant for participant requests, personal attendance obligations and strict self-service responses. Independent staff planning access and channel-specific visibility policy remain unchanged. Canonically owned tournaments can be discovered without a redundant legacy season ID. Official SFV schedule creation sets APPROVED; CSV/Excel legacy imports can remain DRAFT, which now fail closed for self-service until governed review/reconciliation; no rows are auto-published. Do not treat source or a channel visibility flag as authority. Next: resource-level live revalidation on list and stored dashboard reads, general verified guardian authority, remaining consumers and atomic/offline/queued revocation. See [AY evidence](SCE-INTERACTIVE-CR-20261227.md#batch-ay--member-event-publication-parity-cr075-28-december).

### 28 December 2026 · Live participant resource scope (CR075)

Batch AZ withholds now-ineligible individual matches, tournaments or training following projection, before final live subject, roster and account checks; unavailable resource read returns private no-store 503. Reuses verified canonical roster metadata and per-request same-team activity query with independent child replies. No new grant or contract. Next: stored personal dashboard individual resources and remaining reader/command authority; complete general verified guardian authority, transactional/offline and device acceptance. See [AZ evidence](SCE-INTERACTIVE-CR-20261227.md#batch-az--live-participant-resource-revocation-cr075-28-december).

### 28 December 2026 · Live personal training programme scope (CR075)

Batch BA verifies exact current published training session/series ownership on fresh PERSON programme and persisted personal dashboard rows, with a bounded identity lookup and fail-closed cache miss on outage. Planner draft visibility remains independent. Focused synthetic regressions pass; existing wider suite debt and local latency risk remain blocking. Next: exact seasonal match/tournament and other cached resource/recipient scope, fresh trainer/org authority, general guardian verification and device/atomic/offline acceptance. See [BA evidence](SCE-INTERACTIVE-CR-20261227.md#batch-ba--fresh-and-cached-personal-training-programme-scope-cr075-28-december).

### 28 December 2026 · Exact seasonal personal match relevance (CR075)

Batch BB establishes exact current active tenant TeamSeason for personal match projection, validates explicit owner anchors, preserves canonical provider-side and planner semantics, and skips match list/count without permission. Local synthetic fixture and affected regressions recorded; existing wide-suite failures remain. Next: tournament ownership, cached event/mapping/recipient revocation, fresh actor scope and other P0 gates. See [BB evidence](SCE-INTERACTIVE-CR-20261227.md#batch-bb--exact-current-seasonal-match-relevance-in-personal-programme-cr075-28-december).

### 28 December 2026 · Seasonal tournament personal programme and cache (CR075)

Batch BC verifies exact current canonical owner and scoped participant pair, preserves valid legacy display and teamless seasonal participant semantics without new response rights, restricts personal card team identities, and rechecks cached tournament resource/participant/status before disclosure. Unavailable identity lookup gives cache miss. Real synthetic negative/positive and bounded tests; wider baseline failures, local latency risk and additional revocation/guardian/device gates remain blocking. See [BC evidence](SCE-INTERACTIVE-CR-20261227.md#batch-bc--live-seasonal-tournament-programme-and-cache-scope-cr075-28-december).

### 28 December 2026 · Live personal match resource and provider scope (CR075)

Batch BD revalidates exact live tenant, current season, provider mapping and source identity for fresh and cached personal match display. Old, changed and unverified resource proofs are withheld rather than relabelled; unknown read fails closed. Independent planner and public channels unchanged. Next: renew trainer/org authority after asynchronous hydration and rebuild, remaining recipient and personal work scope, verified guardian authority and atomic/offline/device acceptance. See [BD evidence](SCE-INTERACTIVE-CR-20261227.md#batch-bd--live-personal-match-identity-and-provider-mapping-cr075-28-december).

### 28 December 2026 · Post-hydration trainer and organisation scope (CR075)

Batch BE rechecks canonical current trainer/player, assignment and direct/person org relationships and the account/person linkage after saved personal dashboard hydration and rebuild; stale scope does not authorize display or persistence. Combined org source read and omitted unused meeting hydration reduce redundant work, but measured local warm p75 remains worse than baseline. No new access or API. Next P0: standalone fresh personal programme/calendar actor renewal, individual club-event/meeting audience/resource and other personal work scope, fresh effective role permissions, verified guardian authority and transaction/offline/device acceptance. See [BE evidence](SCE-INTERACTIVE-CR-20261227.md#batch-be--renew-trainer-and-organisation-scope-after-dashboard-hydration-cr075-28-december).

### 28 December 2026 · Interim release checkpoint requested

Michael requested an interim STAGE merge and PROD promotion and green checks. Treat as release intent, not waiver of exact-candidate, current-role, migration, isolated STAGE/UAT and quality gates. Live FC Allschwil remains linked to the STAGE Git branch; isolated STAGE alias is separate. Do not merge directly as a test. Record failures and remediate without reducing coverage. See the interim release request in the interactive CR history.
