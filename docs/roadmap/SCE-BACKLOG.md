# SCE product backlog

Updated 13 December 2026 · [Release plan](01-roadmap.md) · [Page evidence](PAGE-QUALITY-ROADMAP.md) · [Finance](../finance/FINANCE-PERIOD-ROADMAP.md)

Start each handoff here. Record incoming requests during work, keep older decisions linked, and distinguish proposed priorities from approved scope. Move an item to accepted only with revision, environment and owner sign-off. Record local, simulated, Preview, STAGE and live evidence separately. Keep real member details, credentials and bank data out of docs and fixtures.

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
