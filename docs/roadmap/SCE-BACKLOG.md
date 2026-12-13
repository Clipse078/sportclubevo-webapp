# SCE product backlog

Updated 13 December 2026 · [Release plan](01-roadmap.md) · [Page evidence](PAGE-QUALITY-ROADMAP.md) · [Finance](../finance/FINANCE-PERIOD-ROADMAP.md)

Start each handoff here. Record incoming requests during work, keep older decisions linked, and distinguish proposed priorities from approved scope. Move an item to accepted only with revision, environment and owner sign-off. Record local, simulated, Preview, STAGE and live evidence separately. Keep real member details, credentials and bank data out of docs and fixtures.

## Team review · 13 December 2026

Signed-in Preview fa53a8eaa passed the team overview check at 12 widths from 320 to 4096 px. Mobile standings navigation and task form open/close worked. No records changed. Follow-up prioritises the current squad over inbound releases, simplifies the coach empty state, stacks attendance metrics on phones and offers a date selector above three events. Switching events clears the previous response and communication form. Updated direction after Preview review: both sides use grey with equal font weight. Higher numeric scores use slightly darker grey text and fill, draws are identical. This applies only to match scores. Local synthetic checks cover score, attendance and participation at 320, 390, 1024, 1440 and 3440 px. Ten focused tests passed. The broader run had 20 failures across four presentation and result suites, reproduced against fa53a8eaa. Reconcile club naming, venue and result markup expectations separately. [Preview 49686d3e9](https://sportclubevo-webapp-stage-dyq4x4ixg-mds-projects-462da62c.vercel.app) ready, production unchanged at d4eae0cfc. Scoped type and lint checks clean. Local synthetic player and coach rosters passed combined filter, empty, reset and player selection cancellation checks. Participation switching and computed score colours and weights passed at 320, 390, 1440 and 3440 px. Signed-in 49686d3e9 checked all five pages at 320, 390, 1024, 1440 and 3440 px. Confirmed 2–4 away winner, roster dialog cancellation, attendance history and event switching. No writes or sends. At 320 px the event name clipped and the reminder overflowed its panel. Follow-up wraps both, cancels outdated recipient previews and blocks blank messages while retaining default reminders. Signed-in Preview 4bafd90d7 verified all five views at 320, 390, 1024, 1440 and 3440 px. Grey 2–4 tiles have equal font weight, higher score darker. Event label and reminder now fit. No sends or saves. Empty decline group returned unavailable. Follow-up returns zero after authorisation and disables direct sends until recipients are confirmed. 32 focused tests passed. Synthetic recipient switching passed at eight widths from 320 to 5120 px. Verify the empty audience again in signed-in Preview. No tenant switching or write testing.

## Staff · 13 December 2026

Use Staff for the team overview, tab and season heading. Count active trainer memberships only until separate assignments exist. Keep Trainer hinzufügen and the existing route explicit. Proposed next step: allow Physio, Betreuung and other support roles per season without activating trainer capacity or inheriting trainer permissions. Count each active person once, show role labels and test mixed roles, inactive assignments, tenant isolation and document permissions. No automatic conversion of current members.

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
