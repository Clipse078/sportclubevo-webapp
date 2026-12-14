# SCE page quality roadmap · 12 December 2026

[Current SCE requests, evidence and blockers](SCE-BACKLOG.md)

This is the current page-by-page work plan alongside the [v1 product roadmap](01-roadmap.md). The order below is a recommendation for the quality review. It does not change the agreed product milestones.

## Club product catalogue · 13 December 2026

[Invoice products](../finance/CLUB-INVOICING.md) are available inside Positionen alongside per-member tariffs. Nine local invoice tests passed, including isolated Postgres checks for tenant boundaries, stale writes and changes to the product list. Browser fixtures at 320, 390 and 1024 px covered catalogue editing, removal and independent line pricing. A mocked submission included a camp supplement alongside one tariff for each of 800 synthetic members. Scoped types, lint and design governance passed. No shared migration, deployment or mail. Next verify the migrated catalogue across two authenticated clubs and a reopened invoice creator in Preview.

## Membership tariffs and background invoice runs · 13 December 2026

The [club billing workflow](../finance/CLUB-INVOICING.md) now supports multi-team tariffs under one membership fee. A desktop/mobile fixture with mocked submission grouped 300 Kinderfussball, 300 Junioren and 200 Senioren into CHF 150,000 at illustrative prices. Actual club pricing remains unset.

An independent opt-in PGlite run generated 800 synthetic invoice PDFs at CHF 220 with 800 distinct references, CHF 176,000 total and a simulated permission interruption after ten. Resume, replay of the first chunk, stop, isolation and payload cleanup passed. Local suite duration 475 seconds. This exercised the worker directly without hosted scheduling. Scoped type, lint and design checks passed. Apply the pending migration and verify cron delivery, real permissions, reopening after browser close and tenant branding in a deployment before live use. No shared data or mail changed.

## Single invoices and batches · 13 December 2026

[Invoice creator](../finance/CLUB-INVOICING.md) now separates the title from editable positions, calculates one invoice per selected contact and uses a quieter header. Local creator browser fixture passed at 320, 390, 768 and 1024 px. 36 invoice and Swiss QR tests passed. A local 800-person browser fixture at four widths removed a 100-member team, undid the change and reached 80 mocked requests containing 800 unique contacts. No real membership fees issued. Vercel access and a matching deployment are missing. Fresh synthetic club SCOR and QRR payloads and QR images passed SIX QR 2.3 after correcting the checksum edge case. See the linked invoice specification for reports. 102 focused tests passed. Next verify tenant settings and a branded PDF on Preview. Cross-bank checks remain separate.

## Club account and invoice branding · 13 December 2026

Added one shared [bank and invoice design form](../finance/CLUB-INVOICING.md) to Finance settings and invoices. Local Chromium fixture at 390, 768, 1024 and 1440 px covered validation, colour entry, review and a mocked save. Disposable database tests covered permissions, tenant boundaries and conflicting edits. Both branded QR reference variants decoded locally. Scoped TypeScript, lint and design governance passed. Next check real club crest delivery in authenticated Preview and validate both PDFs externally with SIX before release. No live account edits or mail.

## Club invoicing phase 2 · 13 December 2026

From `7cfaca9ac`, added [membership tariffs and itemised CHF invoices](../finance/CLUB-INVOICING.md). Fixed family reductions require explicit eligibility confirmation per person. Recalculate each invoice from current data before issuing and reject changed prices. No shared migration, live invoice or delivery.

Local verification included five focused tests with disposable PostgreSQL, scoped TypeScript, design governance, ESLint and Prisma schema validation. Checked 320, 390, 768 and 1024 px with mocked server actions. Four synthetic members totalled CHF 850 with two shirts each and one CHF 30 discount. Reviewed the CHF 190 itemised QR sample. Short review lists now show all recipients. Visual estimate 9.5/10 for the review example. Next check authenticated tariff editing and concurrent changes before rollout. Follow with reminder scheduling and delivery recovery.

## Club invoicing · 13 December 2026

Starting at `aa1f209ab`, replaced the demo with a tenant receivables workspace. [Research, product decisions, workflow and rollout checks](../finance/CLUB-INVOICING.md). Includes member batches, sponsors, manual payers, stored CHF QR PDFs, confirmed individual dispatch, reminders and manual settlement. The shared payment section now uses numeric amounts with the currency printed separately.

Local evidence only. 124 tests in 24 suites passed, scoped TypeScript, design governance and lint passed. Validated Prisma and generated the local client. Applied the migration in disposable PGlite only. Verified tenant separation, deduplicated membership and sponsor lookup, duplicate issue protection, provider uncertainty, settlement and QR data extracted from both account types. Reviewed the PDF and exercised a four-member example in Chromium at 320, 390, 768 and 1024 px with server commands mocked. Visual estimate 9.5/10 for the reviewed list, creation and confirmation layouts. No release sign-off.

Next verify real bank and sender configuration, external SIX validation of the updated shared slip, authenticated testing with approved test data and large-run performance. No live migration or email. Follow-up priorities are delivery recovery, reconciliation and partial payments.

## Inbox, recipient picker and populated documents · 12 December 2026

Local pass from `fa8e0573c`. Search the current team list by title, filename, uploader or file type. Hide document actions when management permission is lost. Clear pending picks on denied discovery and omit already committed recipients. Inbox selection and starring are locked during bulk actions. Participant and uploader data currently support initials only.

Local visual estimate 9.5/10 for the three reviewed component examples after correcting clipped names and mobile search height. Chromium at 320, 390, 768 and 1024 px had no horizontal overflow. Simulated permissions and local fixtures only. Scoped TypeScript, lint and design governance passed. 93/94 tests passed. BG-01R2 expects 583698df while the PNG in the starting checkout and local origin/STAGE hashes to 785536d9. Resolve the approved artwork before release. No change to that assertion or asset.

### Remaining review order

1. Finance and invoices including approvals, payment status, PDF branding and attachments.
2. Sponsoring including contracts and renewals.
3. Club development including meetings, agendas, decisions and tasks.
4. Website and InfoBoard including media, publishing and display.
5. Administration and release review including permissions and authenticated checks of earlier work.

## Communication, preferences and team documents · 12 December 2026

Local changes from `6d7b25cf0`. The registration composer shows the resolved name, initials and address. Its recipient contract has no photo field. Keep recipient permissions and resolution unchanged. Multiple dropped email attachments use the same validation and upload callback as the file picker. Team documents remain single-file. Reject a batch visibly and prevent duplicate submissions from nested drop zones.

Account preferences support German event search, counts and save feedback. Revert only the failed toggle on HTTP or network failure and retain previously saved choices. No change to notification delivery.

From f4d3bd763, expanded the 41 focused tests to 173 passing checks across 22 suites, including recipient resolution, attachment handling, permissions and team document services. Updated two stale upload adapter mocks. Storage and delivery were simulated. Scoped TypeScript, lint and design governance passed. Local Chromium examples at 320, 390, 768 and 1024 px showed no horizontal overflow. Visual estimate 9.5/10 for the recipient and attachment controls, preference sample and empty team upload view. Full authenticated workflows remain unscored. Next inspect the populated document list, inbox and recipient selection with limited permissions. No live email, upload or settings change.

## Training, Matchcenter and tournaments · 12 December 2026

Local work from `bedd552bf` on `codex/sce-dashboard-live-data`. Training series use the club crest. When more than 12 players are available, search the full player list, clear the query or expand and collapse the roster. Match squads and training use shared avatars with initials as fallback. On phones, show the fixture time or result above the two crests so team names have room. Keep the participating club distinct from the tournament organiser, including when the latter is unknown.

Local Chromium component review at 320, 390, 768 and 1024 px found no horizontal overflow. The initial 320 px fixture split Allschwil mid-word. The revised fixture shows both sample names intact. Visual estimates for the reviewed rows only (training 9.5, match 9.5, tournament 9.5 out of 10). Verified 48 focused tests, scoped TypeScript, changed-file lint and design governance.

Pending signed-in review of /dashboard/training, /dashboard/matchcenter and /dashboard/tournamentcenter with manager and read-only permissions. Check actual photos, opponent logos, long names, empty and error states and action menus. Local examples used fixture data and mocked controls. No live actions or owner sign-off.

## Teams, members and organisation · 12 December 2026

From `e5752a83f`, Teams supports multi-term search by team name, short code, age group, category or competition within the selected season. Registration actions require team management permission. Use the tenant crest and distinct compact team labels.

Members now lists actual PersonMembership records for the active club. Keep the tenant administration gate and require PEOPLE_VIEW before querying. Both the person and the membership must belong to that club. Count records, including ended memberships, rather than distinct people. Search names and membership numbers, filter by stored status and page through 30 results at a time. Photos fall back to initials. Open the canonical person profile for existing workflows. No new membership writes, admissions, dues or resignation workflows in this pass.

Organisation opens archive links in list view for managers and keeps the active list reachable from an empty archive. Use live manage permissions, compact mobile totals and available person photos in inspector and preview rows.

Local assessment of directory presentation is 9.5/10 for each reviewed list. Chromium used synthetic rows at 320, 390, 768 and 1024 px, with the local FC Allschwil crest and fallback states for Teams and Members. The 320 px organisation overflow was fixed. Ten suites passed 51 tests, including scoped access and paging with mocked data, after aligning two stale navigation expectations with the existing Documentation link. Scoped TypeScript, lint and design governance passed. Next verify real tenant crests, profile access, archive navigation and photos with signed-in read-only access. No deployment or shared data changes.

## Tasks, notifications and personal account · 12 December 2026

From `524833ebe`, show task filters as links with a current state, keep the type guide below the list, and distinguish an empty filter from a cleared inbox. Notification changes refresh the bell on success, expose failures and keep destinations reachable. Clearing the last unread row on a later page returns to the previous page. Profile edits show unsaved changes. Cancelling a password edit clears the fields and restores masking. Mismatched passwords stay local.

Local design review estimates 9.5/10 per reviewed surface for hierarchy, mobile fit, feedback and recovery. Chromium checked task inbox and notification list fixtures at 320/390/768/1024 px and account sections at 320/390/768/1024/1440 px. Account checks included draft retention, password masking and mismatch, invalid files, drag and drop, crop, retry and removal with stubbed requests. Five suites passed 40 tests plus scoped TypeScript, lint and design governance. No live writes or credential changes. After deployment, verify role-specific task counts, notification persistence and account presentation in an authenticated session. Keep live checks read-only.

## Authenticated navigation, dashboard and personal calendar · 12 December 2026

From `525d998fd`, keep the desktop text header compact and mark the active route with a copper edge. Mobile uses domain icons, full labels and safe-area spacing. A search from the domain list now reveals the matching modules. Clearing it restores the originating pane. An empty dashboard day offers a localized jump to the next occupied date in the loaded window and moves focus to that date. The personal month view uses a full-width phone filter, clearer selected dates, closer activity markers and separated desktop entries.

Local design assessment against layout, legibility, focus and task completion is 9.5/10 for each surface. Chromium exercised the shell at 320/390/768/1280 px, including mobile search, clear and Escape. Dashboard fixtures covered four scenarios at five widths. Calendar fixtures covered four widths with keyboard selection and six events. Navigation used sample permissions and stubbed identity services. Dashboard renders used a sample navigation row. Six suites passed 21 tests, plus scoped TypeScript, lint and design governance. The tenant dashboard redirected to login. Verify actual identity, role-specific links and real event density after deployment with an authenticated session. No shared changes.

## Icon studies and login artwork · 12 December 2026

On `codex/sce-dashboard-live-data` from `a783205ac`, compare [ten prototypes per product icon](../design/icon-studies.html) and the [rating method](../design/SCE-ICON-LIBRARY.md). The active library contains the 105 selected drawings. Local Chromium verified the catalogue, the winners filter and the login at nine widths. The desktop authentication background uses a static chalk play in the open margin. It stays hidden in forced colours, below 1024 px width or below 720 px height. Keep dense working surfaces clear. Signed-in visual sign-off is pending.

The [utility comparison](../design/utility-studies.html) adds 2,550 variants across 255 names. Local checks covered 61 focused tests, scoped TypeScript, design governance and mobile gallery layout. Lint retained one download navigation warning. The initial rounded estimates put 33 product selections and 68 utility names below 9.50.

Second pass from `9fef43a28` refined all 101. Product selections average 9.71 and all 105 display at least 9.50. Utility selections average 9.63 with 21 names below 9.50. Keep sparse controls recognizable and avoid adding ink solely to raise scores. Local Chromium checked dashboard fixtures and a sample navigation row at five widths, calendar expansion and keyboard navigation at four widths, and both galleries. Four focused tests passed. Next review the signed-in navigation and remaining controls in context before visual sign-off.

## Visual direction · 12 December 2026

Use the shared dark-to-light warm canvas across login, authenticated navigation and light pages. Use copper gradients for primary actions, sand gradients for summary panels and warm white for reading surfaces. Leave status colors, vector icons and avatars intact. Keep text on solid or low-contrast surfaces and check both ends of the gradient. For new pages reuse the shared shell and the `sce-gradient-panel` and `sce-gradient-paper` utilities in app/globals.css. Check narrow widths, focus, disabled states and forced colors. Avoid full dark panels.

Local visual review covered login at nine widths, four dashboard scenarios at five widths and organizer/read-only participant fixtures at three widths. The dashboard harness loads SCE fonts and checks the current two-column desktop grid. These are isolated renders. The shared CSS reaches additional pages whose individual layouts still need review.

## Meeting changes · 12 December 2026

From `a2068984e`, managers can approve the current proposal after comparing times. [Delivery and calendar notes](proposals/INVITATION-REPLIES.md) cover update notices and cancellations. Apply both additive migrations to an isolated test database before provider UAT. No shared data changed.

## Local work · Traktanden and [invitation replies](proposals/INVITATION-REPLIES.md)

On `codex/sce-dashboard-live-data` from `03e56b654`. Agenda owner photos, time planning and reply choices are implemented locally. Synthetic browser checks covered agenda at 320/390/920 px and reply and email at 320/390/720 px. Local Traktanden visual assessment 9.5/10. Mocked tests cover actor binding, stale starts, revisions, sports responses and Zurich time changes. Next verify the nullable migration on an isolated database, then signed-out return and organizer review with authorized inboxes. No live writes or visual sign-off.

## Meeting organizer follow-up · 12 December 2026

From `969dd84cc`, added response filters, proposal comparison and a confirmed reminder for outstanding invitations. Local browser fixtures exercised manager and read-only layouts at 320, 390 and 920 px. See [eligibility and delivery decisions](proposals/INVITATION-REPLIES.md). Next verify receipt persistence and repeat suppression on an isolated database.

## Active roadmap · 12 December 2026

Local feature baseline `8db639509`. The inventory covers 302 page files including 25 redirects, 237 authenticated renderable pages and 40 public pages. The visual matrix covers 230 authenticated pages. All 230 passed its automated criteria, with manual evidence pending in that matrix. The older lifecycle registry separately marks three verified. Neither count is a product quality rating.

| Priority | Work | Acceptance evidence |
| --- | --- | --- |
| 1 | Personal month calendar 9.5/10 locally and provider chooser 9/10 | Long team names and times remain intelligible at tablet widths. Verify the full event and return path, keyboard use and calendar import. |
| 2 | Invitations and club mail, locally 9.5/10 for invitation layout | Check Outlook, Gmail and Apple Mail with an authorized fixture. Verify the club, sender, four choices, signed-out return and correct time. No live sends authorized. |
| 3 | Account, dashboard, login and tasks | Compare signed-in desktop and mobile with local fixtures, including restricted and empty states. Keep STAGE read-only. |
| 4 | Remaining workspaces and public pages | Follow the sequence below. Record evidence per route and role before marking completion. |

Regenerated the registry for the calendar-event and event-invitations endpoints. Normalized Windows line endings in the workflow test. All 44 route checks passed in ten suites. No deployment or owner acceptance.

### Calendar tablet and meeting follow-up · 12 December 2026

Based on b85d0eae9. Month rows adapt to their own content. Compact fixtures preserve both crests and allow two lines per team. The day agenda shows full names and time ranges even for a single event. The invitation panel now explains that adding participants is silent until the organizer confirms sending.

Local sample rating 9 to 9.5/10 for the grid and day agenda. Checked 320, 390, 640, 768, 1024 and 1280 px in Chromium with synthetic records. Checked long names, no horizontal overflow, stable row height on opening, Escape with focus return and arrow navigation. Detail navigation mocked. 28 tests in six suites, scoped TypeScript, changed-file lint and design governance passed. Next review meeting participant status, permissions and return from detail with signed-in data. External calendar acceptance and client inbox verification remain open.

### Sitzungen · Participant list and attendance · 12 December 2026

Local work based on 4b218d27e. The roster now shows German status labels, totals and named controls. The create response supplies the saved row and removes the second request. Meeting task lists combine the latest server snapshot with locally created tasks without a synchronization effect.

Isolated Chromium roster review with synthetic people and mocked requests at 320, 390 and 920 px, manager and read-only. Visual estimate 7.5 to 9.5/10 for the roster. A failed create retained the role and selection, retry added one row and the status update succeeded without an email request. 54 tests in 10 suites passed, along with scoped TypeScript, changed-file lint and design governance. No deployment, live writes or owner acceptance. Next inspect the full agenda → decision → task → minutes workflow including reopening the meeting and linked tasks.

## Person avatars · 12 December 2026

Owner decision: always pair a person's name in SCE identity displays with a circular avatar. Use [PersonAvatar](../../components/shared/PersonAvatar.tsx) with the authorized profile image. Show initials for name-only records and failed images. The adjacent name remains the accessible label. Preserve person identity and photo across search, selection, saving and reopening. Use existing tenant-scoped queries and batch reads, never a name match. Do not copy portrait URLs into historical meeting records.

This pass covers the shared admin avatar, person and assignee pickers, roster and meeting owners, minutes on screen, team and match lists, task assignments, registration controls, and tenant access views. Printed minutes retain their text layout. Verify additional custom displays during each route review. Club switching and complete signed-in coverage remain pending.

Local roster review at 320, 390 and 920 px with synthetic identities and mocked requests. Verified search, selection, failed save, retry, attendance changes, missing and failed portraits. Visual estimate 9.5/10 for the reviewed roster. 126 tests passed across 33 suites. Scoped TypeScript, changed-file ESLint and design governance passed. Also fixed delayed search focus stealing keyboard selection, updated an outdated meeting test fixture and made minutes section numbering deterministic. No deployment or live writes.

## Released to STAGE

[Personal account](PERSONAL-ACCOUNT.md) · [STAGE page](https://fcallschwil.sportclubevo.com/dashboard/account) · [commit d4eae0cfc](https://github.com/Clipse078/sportclubevo-webapp/commit/d4eae0cfc7990f956023edb6b2acc0d8378a77cc) · [Vercel deployment](https://vercel.com/mds-projects-462da62c/sportclubevo-webapp-stage/DhUpgEyoCA1mzLZxCPEngYY6Xq4c)

- Account-only release based on STAGE f1e342dc8. Profile photo, shared portrait, login email, password and preference changes shipped. Separate icon, invoice, branding and dashboard work remains on codex/sce-personal-dashboard.
- Prisma applied only 20261212140000_login_email_challenge to the verified STAGE endpoint. Status returned up to date. The five-column table was empty after creation. Historical database-only migrations were left untouched.
- 72 focused tests passed on the release. Design and route checks passed. A local PGlite test used the migration, real Prisma and account routes with a synthetic session and captured email. It checked wrong codes, confirmation, replay, password rotation, old credentials, reset cleanup and two audit records.
- Vercel Ready. The assigned domain returned a healthy database check. GET on the three account mutation endpoints returned 405. Signed-out Chromium redirected to login at 390 and 1280 px with no horizontal overflow.
- Live verification stays read-only. No test sign-in, delivery to real inboxes, credential changes or photo writes were performed. No owner sign-off recorded.

## Warm light design and DASH-01 · 12 December 2026

Local branch `codex/sce-dashboard-live-data` starts at 2b278771d on the account release. The reference is [SportClubEvo](https://www.sportclubevo.com/en-GB). The owner's request for less dark color takes precedence over the site's navy navigation and feature bands. Use light chrome, the site's sand gradient stops (#f7f3ed, #f0e9df, #ebe3d6), white content surfaces, copper (#a35f28) actions, Inter body copy and Barlow Semi Condensed headings. Keep enough contrast in text, controls and status indicators.

The light theme now defaults on. An explicit `SCE_WHITE_EDITION=0` retains the legacy dark shell. No environment was changed. The shared app layout covers 258 authenticated page files, including redirects. Login, recovery and password reset share AuthShell. Preview, public tournament and finance share pages use the warm canvas too. Kiosk displays and printed documents have separate layouts. Shared styles do not establish visual acceptance for every route.

DASH-01 now uses the streaming command center. The date strip filters the existing permission-scoped feed across 14 tenant-local dates with seven visible at a time. All shows the complete loaded feed. Task links, quick-access customization and permission-aware creation stay in their existing modules. Activity and news start expanded. The linked account portrait remains available.

Local verification used synthetic data. Login covered nine widths from 320 to 1920 px and a rejected mock sign-in. Dashboard covered 320, 390, 768, 1280 and 1440 px with normal, restricted, long-title and partial data. No document overflow was detected. The dashboard fixture substituted server results and omitted the navigation shell and populated agenda detail rows. Component tests covered date navigation, empty days, limits, reset and full-feed access. Visual estimates are 9.5/10 for login and 9/10 for dashboard. The next review needs populated days, real shortcut icons, navigation and light backgrounds in dense views.

No deployment, live sign-in, credentials, email delivery or shared data changes. Verify signed-in layouts read-only on the matching revision. Record owner acceptance separately.

150 tests passed across 33 focused files. Focused TypeScript, design governance and changed-file lint passed. Full build and signed-in acceptance remain open.

### DASH-01 populated agenda follow-up · 12 December 2026

On top of 38746b240, the selected day uses one date heading and divided events. The full feed keeps its date tiles. Canonical cards inherit club formatting. Match names have the full row and narrow containers stack crests above names. The time appears once. Score presentation remains in the center. Shortcuts use two columns from 380 px. An activity-only panel has one heading.

Local review used the actual training, match, meeting, navigation icon and activity components with synthetic data, fallback initials and mocked detail navigation. The initial 390 px match wrapped names one letter at a time. After two refinements both clubs fit at 320 and 390 px. No document overflow across five widths from 320 to 1440 px in normal, long, restricted and partial fixtures. Local visual estimate 9.5/10 for the reviewed content. 117 focused tests passed across 25 files including the club timezone, date tile and kickoff regressions. Focused TypeScript, changed-file lint and design governance passed.

Pending signed-in review of the complete shell, actual crests, permitted actions, event detail and return navigation. No deployment or owner acceptance. Next check the personal account against this light theme, then calendar and task continuity.

### Account, calendar handoff, personal inbox and copper icons · 12 December 2026

The warm SCE palette and [Tulip Digital vector library](../design/SCE-ICON-LIBRARY.md) are complementary. Keep Tulip artwork on matching domain concepts, copper vectors on SCE extensions and contextual colours for disabled, destructive and status controls. The catalogue was rebuilt from this branch.

- Account groups the club portrait, photo drop zone and login contacts. Settings retain the existing profile, security and messaging flows. Narrow screens put channel labels beneath each category. Local visual estimate 9.5/10 for the profile.
- The dashboard calendar link carries the selected tenant-local month and day through Mein Programm. The calendar only accepts days inside its month. Month changes reset stale selections. Phones use the shared indicator grid and selected-day agenda instead of clipped labels. The active source filter has a readable warm background.
- Personal tasks use the shared icon library, taller filters and wrapping titles. Calendar and inbox component previews are provisional. Review real busy days, completed tasks, deep links and return navigation in a signed-in session before module acceptance.
- Local fixtures covered profile editing, drag and drop, retry, cancellation, removal and unlinked accounts at five viewport widths. Calendar and task samples rendered at 320, 390 and 1280 px. No real uploads, messages or credential changes. The combined test run passed 213 of 214 with one timeout. The isolated geometry suite then passed 7 of 7. The final targeted rerun passed 23 tests including mobile selection. Focused TypeScript, lint and design governance passed.
- No deployment or live sign-off. Next verify task detail and return navigation, plus the permission-aware controls in an authenticated app shell.

### Task returns and mobile detail · 12 December 2026

- From Dashboard, Meine Aufgaben or the personal month calendar, open a task and return to the source. Preserve the inbox filter or the calendar month, selected task day and filters. Carry the return destination through parent and subtask links. Accept only canonical personal queries and existing safe internal paths.
- Local review on codex/sce-dashboard-live-data, based on ceacc8d0a. Mobile header and controls scored 7/10 before (the status covered the title at 320 px) and 9.5/10 after separating the title and improving action targets and keyboard focus. Warm surfaces and copper vector controls retained.
- 67 tests across 11 files passed, plus focused TypeScript, lint and design governance. Isolated browser review at 320, 390 and 1280 px used synthetic permissions, stubbed completion and a simplified modal shell. Checked action visibility and Escape focus return. Auxiliary panels and persistence remain outside that evidence.
- Next check the signed-in routes read-only with limited access and real calendar data, including browser Back and direct links. Live completion and owner sign-off remain open.

### Personal calendar · 12 December 2026

- On /dashboard/mein-programm in month view, desktop and tablet users can reveal and collapse the rest of a busy day's filtered events. Keep the date selector, overflow button and detail links separately focusable. Mobile retains the full daily agenda. Larger labels and times also apply to shared programme tiles.
- Local review on codex/sce-dashboard-live-data based on bd03eae0e. Busy-day access rated 6/10 before (two of six reachable on desktop) and 9.5/10 after. Chromium samples at 320, 390, 768 and 1280 px checked the last link, date arrows, Enter on overflow where present and horizontal fit. Long titles still truncate on tablets. Sample links used stand-ins for navigation and the activity detail integration.
- 170 tests in 26 files passed, including team visibility, calendar and task regressions. Focused TypeScript, lint and design governance passed. Signed-in STAGE review and owner acceptance remain open. Next check long titles and real mixed event types, then People and Teams.

### Tenant branding and calendar redesign · 12 December 2026

- Personal month view on codex/sce-dashboard-live-data, based on 2f23f1729. Prior busy-day score covered access only. Visual review of the expanded grid scored 5.5/10. Revised local sample scored 8.5/10. Long names can still truncate on tablet and real mixed schedules need signed-in review.
- Use the active tenant's cached crest and name in the header. Respect activity ownership, home/away order and tournament organiser when supplied. Use domain icons for missing artwork and tasks, with ClubCrest fallback on image errors.
- Desktop previews three entries and tablet two. Overflow opens a daily dialog without stretching the week. Mobile retains the selected day below the month.
- Chromium at 320, 390, 768 and 1280 px with local FC Allschwil artwork and sample training sessions checked event access, keyboard movement, Escape and grid stability. Routing and detail links were simulated. 14 focused tests passed including crest order, task neutrality and broken artwork. Focused TypeScript, lint and design governance passed. The broader run was interrupted.
- Pending signed-in read-only review of real matches, tournaments, long names, club switching and activity detail return. No deployment or owner acceptance.

### Mixed events and calendar export research · 12 December 2026

- Based on b22ed21a3. Mixed fixture review at 320, 390, 768 and 1280 px exposed clipped time ranges and a repeated opponent. Compact cells show kick-off, both teams in fixture order and larger time labels. Full times remain in the accessible name and agenda. Mobile removes duplicated club titles.
- Subjective local rating 8.5 to 9/10. Long tablet labels can still truncate. Synthetic sample only, including an away match with missing host artwork. Activity detail navigation was simulated. 114 tests in 17 files, focused TypeScript, lint and design governance passed. Live acceptance remains open.
- [Add to calendar](proposals/CALENDAR-EXPORT.md) · 12 December 2026. The owner chose a single event action, **Zum Kalender hinzufügen**. Keep file handling behind provider choices and subscriptions separate. Implemented locally in 531044ece. Provider acceptance remains open.

### Add to calendar · 12 December 2026

- Based on e6c3f12b8. One provider chooser for training, matches, tournaments, meetings and club events. Match previews show both crests, using existing club and opponent records. Restored a semantic heading in the training detail.
- 58 tests in 8 files passed, scoped TypeScript and design governance passed. Lint had eight existing unused code warnings in SceTrainingCard. Four Chromium widths checked the local Allschwil and Therwil sample, both crests, keyboard dismissal and a simulated download. Chooser review 9/10, pending real club data, independent file import and provider acceptance. No external writes. Invitation emails followed in f9ad3b28f.

## 2026-12-12 · Branded event invitations

Local branch `codex/sce-dashboard-live-data` builds on `531044ece`. Organizers preview and confirm a separate invitation send from meeting participants or the participation editor. See [calendar decisions](proposals/CALENDAR-EXPORT.md). The email includes club identity and both available match crests.

Local verification passed 42 tests in eight suites with mocked delivery, scoped TypeScript, changed-file ESLint and design-system governance. Meeting and match HTML reviewed at 320, 390 and 720 px. Provisional visual rating 9/10. No live mail or deployment. Next check with an approved test inbox and a deployed revision, including signed-out return, Outlook desktop and Apple Mail rendering, time zone and duplicate prevention. Manual acceptance pending.

### Sender identity and email review

Show the sending account's active club profile, with the account name as fallback and a neutral invitation if no human name is available. Use the trusted SCE profile photo or initials and retain the club name and crest or both match identities. Keep the sender name in plain text and HTML independently of image loading.

Local Chromium review reached 9.5/10 for layout. Tested 18 combinations covering meetings and matches at 320, 390 and 720 px with a synthetic avatar, initials and images plus embedded styles removed. Checked five link targets against plain text, minimum 44 px link height and horizontal overflow. The focused workflow run passed 43 tests and the overlapping email run passed 33. Scoped TypeScript, lint and design checks passed. Actual Outlook, Gmail and Apple Mail rendering remains unverified pending test inbox access or client captures. No mail sent.

### Shared email header

For club mail, place the SCE wordmark left and the escaped club name with the tenant crest right. In the body keep the invitation sender and any match identities. Use the same header in membership invitations, notifications, registration and club messages, billing correspondence and invoices. Keep Tulip Digital on invoices. Account-wide recovery and login have no reliable tenant. Do not guess a club for them or for ambiguous billing links.

Verified locally with 60 passing tests across 14 suites, scoped TypeScript, lint and design governance. Reviewed the event layouts in Chromium including a 320 px phone. Client inbox rendering and delivery are still pending.

## Next review sequence

| Order | Scope | Exit criteria |
| --- | --- | --- |
| 1 | Account acceptance | Inspect the signed-in profile, avatar, security forms and notification controls without saving. Track real delivery, session renewal, club switching and persistence separately until a dedicated test is authorized. |
| 2 | Personal dashboard | Compare the actual STAGE page against DASH-01. Keep the updated dashboard and sidebar checks passing. Check day navigation, priorities, tasks and shortcuts with limited permissions, empty data and long names. |
| 3 | Shared design and branding | Reconcile the outstanding feature branch against the account release. Check icons, sign-in and recovery, branded emails, invoices and blue favicon independently. Preserve accessibility and existing sign-in behavior. |
| 4 | Calendar and tasks | Review daily planning and task completion from the dashboard through detail and back. Verify filtering, date context and keyboard use. |
| 5 | Remaining modules | Work through planning, people and teams, communication, documents, finance, sponsoring, club development, website, InfoBoard and administration against the route inventory. Follow the v1 roadmap for feature delivery. |

## Definition of done

Verify each workflow functionally as well as visually. Reproduce failures, implement in-scope fixes, add regression coverage and retest. Distinguish simulated actions from confirmed persistence or delivery. Keep live checks read-only unless separately authorised. Record each route, role, environment and revision. Inspect desktop and mobile, loading, empty, error and permission states. Score usability, visual hierarchy, accessibility and workflow completion before and after each change. Aim for at least 9.5/10 with evidence. Separate local ratings, automated tests, deployment status and owner approval. A successful build alone leaves acceptance open.

### Finance · 2026-12-13 · local work

1. Club banking, branded QR invoices and line items implemented locally.
2. Batch selection, membership pricing and background invoice runs implemented locally.
3. Added balance filters, eligible reminders, history and reviewed statement matching. Local evidence includes nine invoice tests with synthetic transactions, scoped type checks, design rules and desktop/mobile browser fixtures. See [club invoicing](../finance/CLUB-INVOICING.md).
4. Next verify migrations and access in isolated Preview, then check anonymised bank files, 800-member UX, approved test inboxes and club sign-off before rollout.
5. Proposed separately: partial payments, credits and bank connectivity. No deployment or manual acceptance recorded for this change.

### Finance overview · 2026-12-13 · local

Updated /dashboard/finance separately from the invoice register. The approved budget and forecast share a zero baseline for result, income or expenses. Actual results retain their own reporting cutoff. Compare favourable and unfavourable drivers by absolute change on a shared scale. Show timing coverage as a ring only for a reported ratio. Keep authorised links and the existing event timeline. No new financial calculations or data writes.

Local checks: 212 tests across 22 suites, scoped TypeScript, lint and design checks. Chromium with synthetic data at 320, 390, 768 and 1280 px covered all three measures, an opposite-sign result and hidden budget. Next check authenticated Preview with club data and permissions, including populated event timelines. Live verification and sign-off pending.

### Finance overview charts · 2026-12-13

Select a month to inspect posted income, expenses and result. Compare the equivalent period only if one tenant year matches the prior dates and has entries. Gaps mean no postings. The latest partial month uses the dashboard cutoff. One optional previous-year read supplements existing authorised figures. Expand reporting groups for account shares and spending against the approved annual budget. These are accounting groups, not department allocations.

The forecast breakdown includes only definite future movements contained in a single month. Overallocated schedules suppress this breakdown. A bank balance projection still requires verified opening balances and the separate FIN-09 workflow.

Local checks: 215 passing tests, scoped TypeScript, ESLint, design checks and synthetic browser fixtures at 320, 390, 768 and 1280 px. Verified monthly selection, category expansion, over-budget display and hidden actuals. Next: validate populated schedules and aligned real fiscal periods with read-only Preview data. No deployment or live sign-off.

### Finance workspaces and bank connections · 2026-12-13 · local

The six Finance workspaces now share overview navigation and interactive breakdowns using their current snapshots. Structure groups active accounts. Reports switch among authorised measures and open account investigation. Budget and forecast charts follow current draft values. Actuals use the selected period. Commitments reuse the currency aggregation for active counts, skip two redundant detail reads and link counts to status filters or the approval inbox. Existing editors and approval boundaries stay in their own workspaces.

[Club banking](../finance/CLUB-BANKING.md) documents the bexio comparison and the gated SIX adapter. No live bank access or shared migrations. Local suite after chart integration passed 1,590 tests. Final targeted rerun passed 240 tests including two simulated bank providers and a disposable database. Scoped types, lint, design checks, desktop and mobile component fixtures passed. These are component checks, not authenticated end-to-end or production validation. Next validate all six routes in Preview with real role restrictions and complete SIX QA before enabling a bank.

### 13 December 2026 · Shared receivables

[Receivables reuse under evaluation](../finance/CLUB-INVOICING.md#shared-receivables-roadmap) for SCE clubs and potential Tulip Digital Admin use. No cross-product integration authorised. [Pilot](../finance/BLINK-PILOT.md) now targets FC Allschwil / Raiffeisen and Tulip Digital / UBS. Synthetic two-issuer reconciliation and reminder suppression passed locally. Defer cross-product extraction pending a second consumer. SIX eligibility and bank access pending.

[Finance display review](../finance/FINANCE-DISPLAY-REVIEW.md) recommends prioritising the editable tree in Finanzstruktur. Validate before rating a redesign.

13 December 2026 · [Finance navigation and comparison](../finance/FINANCE-DISPLAY-REVIEW.md#first-implementation--13-december-2026). 36 focused tests passed. Changed-file TypeScript diagnostics clean across 25 files. Full project exceeded 6 GB heap. Standalone planning preview reviewed at 1180 and 390 px. Authenticated QA pending.

13 December 2026 · [Seven-tab review](../finance/FINANCE-DISPLAY-REVIEW.md#seven-tab-review--13-december-2026). Local components and targeted tests passed. Authenticated desktop and phone checks pending. No live bank connection.

13 December 2026 · [Central onboarding](../finance/CLUB-BANKING.md#central-onboarding--13-december-2026) prepared locally. 16 focused tests passed, 15 TypeScript files clean. Next: isolated migration and authenticated pilot QA, then confirm provider route with Raiffeisen. [Supplier ledger proposal](../finance/CLUB-INVOICING.md#open-proposal--supplier-and-customer-records--13-december-2026) remains open.

### Finance · 13 December 2026 · local
[Customer and supplier registers](../finance/CLUB-INVOICING.md) and monthly comparison colours implemented. Green means favourable including lower expense, red means unfavourable or negative prior result. Local Chrome fixtures at 320/390/1180 px exercised navigation, search, approval filter, contact and invoice forms, payment entry, simulated save failures and computed colours. Targeted TypeScript passed before final polish. Wider run 255/256 with one database timeout, isolated invoicing rerun 16/16 passed. Next verify migration, permissions and persistence across sessions with two test users in isolated Preview. Then link supplier bills to commitments and actuals without double counting. Bank pilot remains separate. No live data or deployment.

13 December 2026 · [Period controls and research](../finance/FINANCE-DISPLAY-REVIEW.md#time-range-selectors--13-december-2026). Both registers prioritise the earliest open due date, with filter reset and overdue cues. Local synthetic approval simulation, register navigation and period changes passed at 320/390/1180 px. 22 focused tests passed, final five changed TS files clean. Vercel access denied, branch local only. Next verify isolated migration and persistence in two authorised Preview sessions. No shared data changed.

13 December 2026 · [Finance periods and season roadmap](../finance/FINANCE-PERIOD-ROADMAP.md). Dynamic club season, month controls, separate annual context and date filters implemented locally. 340 tests passed. Next verify the linked season and two authorised users on an isolated Preview.

## Training moves · 13 December 2026

Local component review at 320, 390, 1440 and 3440 px. Second pass added pinned original time, grouped history controls and status badges. Visual estimate 9/10 for fixtures. Target 9.5 pending signed-in workflow, large queue review and measured server response. Scoped type and lint checks clean. See SCE-BACKLOG.md.

Training moves · 794ad3a34 authenticated Preview at 320, 390, 1440 and 3440 px, 9/10 visual assessment. See [results and gaps](SCE-BACKLOG.md#training-rescheduling--isolated-preview--13-december-2026).

Clock entry · 3d711389c · 9.5/10 visual estimate for the tested training clock controls. Cold page performance still needs review. See [Preview evidence](SCE-BACKLOG.md#clock-preview-verification--13-december-2026).

Pitch and venue selector · 9.5/10 local visual estimate for the light component fixture only. See [results](SCE-BACKLOG.md#pitch-and-venue-selection--13-december-2026).

Pitch controls · c6934aef8 · signed-in training Preview reviewed. Visual estimate 9.5/10 for icons, 9/10 for the narrowest layout. See [evidence](SCE-BACKLOG.md#pitch-preview-verification--13-december-2026).

Pitch and venue controls · 7a3208a42 · 9.5/10 visual review for the tested training controls including 320 px. See [Preview results and first-load issue](SCE-BACKLOG.md#narrow-training-layout--13-december-2026).

Training performance · b6d17cea7 · warm HTML responses improved in the paired QA sample. Cold navigation still below target. See [timings and scope](SCE-BACKLOG.md#training-performance--13-december-2026).


## Clubcorner source preview — 14 December 2026

Route /dashboard/mitglieder?import=1 → Clubcorner-Dateien, authorised import administrators. New two-file upload and paginated source review implemented inside the existing importer, with current tenant/SFV seasonal mapping, person avatars, role totals and no write action. Reuses MemberUpload panel/tokens; team labels uppercase italic. CI and Vercel verification for this increment pending. Twenty-seven earlier core/planning checks remain green; new action/privacy/mapping/UI interaction tests added but not yet run.

Visual, UX, performance and overall scores: Unverified (target ≥9.5 independently). No screenshot, actual browser layout check or owner acceptance. Test 320/390/768/1180/1600 and ultrawide widths, keyboard/file errors/loading/empty/populated/permission denial, long names and pagination once the matching Preview is ready. Source namespace, explicit mapping and execution remain incomplete. No real imports or shared migrations.


## Clubcorner team-review controls — 14 December 2026

Baseline c864f66 has green Clubcorner/route/design-system CI and Vercel deployment AHG1YVjyM8pkiuBK2gt3z6Dsgoo3. Browser navigation reached the preview sign-in page, not the authenticated importer. New explicit team dropdowns, stale-preview feedback, reset, pagination with choices and server revalidation implemented; current revision awaits CI/build. Local 34 native checks passed, including 7 mapping cases. Rendered inspection and four quality scores remain Unverified. Sign-in is needed to inspect actual mobile/desktop/ultrawide states; no manual UAT acceptance recorded.


### Member importer — authenticated review and detail mapping increment (14 December 2026)
Authenticated feature preview at 8b2fc19: 53 synthetic members/players, three team mappings, dirty feedback/recheck reducing review rows from 53 to 6, page 2 of 2, invalid source recovery and reset after file changes. Screenshots/DOM width checks at 320x900, 390x844, 768x1024, 1440x1000 and 3440x1440 showed no horizontal overflow. No records were written; synthetic upload fixtures were removed.

Deployed f8240e0: visually checked generic CSV and Clubcorner views signed in at desktop 2179px width. Both inherit the shared fixed tactics background. Its full requested responsive matrix remains outstanding.

Current detail mapping increment: explicit membership category and entry-date controls, bounded existing guardian search/selection, source slot preservation, fresh tenant validation and visible existing-record conflicts. 44 native checks passed, including seven new metadata/planning cases. New UI/action/snapshot/projection tests and build await CI. The new controls have not yet been reviewed on a deployed revision. No measured performance score or final >=9.5 quality acceptance is claimed. Continue with deployed responsive review, remaining access/state matrix and documented performance measurement.


### Member import — build failure correction and new review controls
Revision f2dc20f passed import and governance CI but failed Vercel TypeScript at ClubcornerDetailReview.tsx:35 (TS2367). Diagnosis came from the authenticated Vercel build page; connector log access remained denied for the team. Corrected the empty-membership array branch and added rendered importer components to the dedicated typecheck.

New guardian creation drafts and explicit staff/function choices are implemented with 54 local native checks passing. Added UI validation/metadata tests, projection and active-unit snapshot tests, and actual database tests for shared guardian creation, late-error rollback and replay. These checks and deployment remain pending for this increment. New controls have not yet been reviewed in a deployed browser or measured for performance; final 9.5 gates remain unverified.


### Member import — final confirmation increment
Baseline 15871df preview build succeeded, 40 Vitest import tests and actual PostgreSQL checks passed. Dedicated component typecheck needed types/next-auth.d.ts; included that existing augmentation.

Implemented final review counts, approval checkbox, stale-review reset, disabled/unavailable execution and committed/replayed success. Changes to files, mappings or contact drafts clear approval; final requests reauthorize and validate the complete graph. Scope notice identifies additional export contact/address fields not yet synchronized. Acceptance-only execution is gated by explicit tenant/source/database binding; no live binding was configured.

65 native checks passed locally. Public action, UI and full CSV confirmation/database tests are added for CI. New screens have not yet been inspected on a deployed revision or performance-measured. CI/build and responsive/accessibility state matrix remain pending; all final >=9.5 quality/performance gates remain unverified.


### Member import — contact sources and history increment
Baseline 1003f63 database CSV confirmation, replay and rollback checks passed; 42 Vitest cases passed but the new action suite failed its hoisted mock declaration. Fixed that test setup.

Implemented explicit contact fill policy and protected contact-source versions. The shared schema uses region and free-form international address/postal values; source-specific canton naming stays in the adapter. Source values from both exports remain labelled rather than overwriting manual profile fields. The person contact workspace loads extra sources only on demand and hides stale results on person/permission changes. History uses the shared date tile, tenant time zone, 24-hour timestamps and count-only records. It includes empty, unavailable, denied, loading and legacy-summary states.

72 native cases passed. Added Vitest action/UI privacy cases, real database contact fill/preservation/rollback/tenant FK cases and exact additive DDL verification. New CI/build, responsive rendering and measured performance remain pending. No new >=9.5 acceptance is claimed. No real import, shared migration or production release was performed.


### Member import — null timezone and canonical approval fixes
At 247c7ac, all 53 import UI/action tests and actual contact migration/graph PostgreSQL exercises passed. Dedicated typecheck reported two string|null timezone boundary errors; design governance reported a raw approval checkbox. Added UTC fallback for unset timezone, canonical SwitchToggle approval and nullable-timezone fixtures. The import-card rule preserves the DS switch thumb's size. Full CI/build verification is pending. Local whole-governance execution could not load clsx because the snapshot has no installed dependencies. New deployed/rendered quality and performance remain unverified.


### Verified baseline 49d4bd3 and consent-core scope
Import CI, route/design governance and Vercel passed after nullable-timezone and canonical-approval corrections. This confirms automated checks, not deployed visual or performance acceptance.

Added a non-visual consent decision core with twelve passing native cases. Public forms, guardian verification, persistence, media dashboard, accessibility/rendered states and delivery are still planned. No legal-compliance or >=9.5 quality score is claimed. Original-source CSV figures remain unverified because local download was blocked by DNS.


### Consent form component — acceptance pending
- Revision: current feature/clubcorner-consent package; prior 3c0da6f CI green. New component not exposed by a public route.
- Frequent task: answer independent media purposes for one verified subject, review, then save. Compared with a bulk switch, explicit radio choices avoid preselection and retain an independent sponsor purpose.
- Implemented: shared white-paper primitives, avatar/name pairing only after verification, exact approved wording, 44px+ controls, keyboard-native radio groups, progress/review, expired/denied/retry/saved states, session-change draft isolation and withdrawal-only mode.
- Added eleven DOM interaction cases, pending CI. Local pure answer checks pass.
- No deployed screenshot, rendered width evidence, keyboard/zoom check or loading/interaction measurement obtained. Visual/UX/performance/overall scores: Unverified.
- Required later: tenant logo/public shell and verified form route; widths 320/390/768/1180/1600/2560/3440/5120, long text/name, radio keyboard navigation, zoom/focus, image fallback, slow retry, expiry/race and realistic request timings. Do not treat DOM tests as visual acceptance.


### Consent synthetic preview route
- Added /sce-preview/consent for normal, review/save, withdrawal, verification-required, expired and retry states. All people/wording are fictional; no real saving or mail.
- Reused warm/tactics layout, shared Card/Button/PersonAvatar and corrected title font to --font-display from the root layout.
- Two preview DOM cases added, pending CI. Public HTTP native checks pass; generated route-governance check passes locally.
- No actual deployed screenshot or width/keyboard/performance measurement obtained. All visual/UX/performance/overall ratings remain Unverified. Use the existing required width matrix for the next rendered review.
