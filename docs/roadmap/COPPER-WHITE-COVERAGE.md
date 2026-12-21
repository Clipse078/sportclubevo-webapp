# Copper White page coverage · 21 December 2026

Baseline STAGE `9ec046ad0`. Inventory from the complete Git tree of `651b2c3a6`. 308 app page files, 307 distinct URL patterns including aliases and previews. The task detail interception and direct page share a URL. No API handlers counted as pages.

The desktop sponsor screenshot scored 6/10. Dashboard desktop reference and signed-in sponsor structure are baseline evidence only. Changes to shared controls do not count as route verification. Preserve tenant artwork, permissions, published consent wording, and disclosure scope. Release requires separate approval.

## Review checkpoint · 21 December 2026

Michael gave provisional visual acceptance for the work shown through `312b3da6`. The reviewed examples used synthetic data. This checkpoint does not grant release, import or email approval.

### Follow-up for eight modules

| Area | Change to review | Manual check |
| --- | --- | --- |
| Aufgaben | Full titles and a larger clickable row | Tab to a long task and open its detail. |
| Vereinsentwicklung | Wrapping navigation and active subsection | Switch from strategy to backlog and phases on a phone. |
| Finanzen | Invoice filters and selection total | Compare count and CHF total with selected rows. Change filters without sending. |
| Spielbetrieb | Original and proposed times | Check both times and the status with a read-only example. |
| Trainingscenter | Result count, reset and weekly planner links | Filter to zero results, reset and open the planner. |
| Turniere | Time filters, grouped counts and empty state | Compare reader and editor views with populated months. |
| Administration | User counters and labelled search | Search by role and check the active and inactive states. |
| Einstellungen | Profile, security and notification navigation | Switch account areas at mobile widths and verify the matching panel. |

The browser fixtures use static rendering with external requests blocked. They cover selected states and control sizes. Signed-in data, submissions and performance still need separate review. The approved finance overview stays unchanged.

## Evidence and targets

- At 320 px the sponsor’s parent link and current page ran together. Mobile breadcrumbs now separate the two labels and give the back link a larger tap area. Sponsor contacts show initials alongside names. Contract dates use the tenant format for display and keep the original ISO days in forms and time attributes.

- Mounted designer screenshots showed the screen using the browser height inside its 1920 × 1080 preview. The preview now uses the existing physical display container rules. The six-width check measures the screen itself against the scaled frame. No public kiosk markup or feeds changed.

- Campaigns and notices retain delivery counts, schedule context and status hints below desktop widths. Templates and audience lists adapt earlier, while detail metrics wrap by available space. Tests use mocked services without delivery.

- Team standings retain the compact record through 1023px and switch to detailed columns at 1024px. Tests include long names, a points penalty and zero points. Upcoming and completed fixture lists show counts and wrap long seasons.

- Media details now take the list’s place on narrow screens. Desktop keeps the side panel. Folder selection is available through a small-screen dialog and the toolbar wraps. A read-only synthetic clip checks opening, closing and focus restoration.

- The reusable content library stacks six columns on phones. Menus escape the clipped table, retain the archive rule and link directly to history in the existing editor. Synthetic interaction checks use stubbed reads only.

- The static designer sample did not mount its preview scaler or load kiosk CSS modules. A browser fixture now mounts the designer with a fictional club and checks the header, mode switches and inner frame dimensions across six widths. The public kiosk and its data are unchanged.

- Display management uses a stacked designer on phones, a full settings row on tablets and three columns on wide screens. Draft-only fixtures exercise the layout and the conditional action menu. Website cards show one access status for locked features.

- The publishing queue uses stacked entries below 1024px with visible author and dates. A synthetic rendering compares read-only and news-only access across six widths, including long URLs, an article awaiting approval and one homepage review. No publishing actions run.

- Website overview tests cover synthetic counts, a long label and a feature with no link for a reader. The design system preview uses the active club key from the session. A stubbed page render checks the second of two memberships and an unresolved membership. The deployed match gallery showed duplicate competition labels. Synthetic checks verify the team context, one competition line and a real zero score.

- Synthetic review at `8e7cd4b33` confirmed the sponsor header spacing and one-line category at 320 and 1440px. At 768 and 1024px the dashboard gallery split shortcut labels mid-word. A 12rem minimum tile width allows the standard German shortcuts to fit. Longer tenant-specific labels can still wrap. The sample has an empty agenda, six shortcuts, no account menu and no news. Signed-in review remains open.

- Account notification settings have aligned channel columns, named row headers and 44px switch labels. Tests cover clearing an empty search and checking channel values without toggling settings. Inbox filter and pagination links retain the current view.

- Sponsor screenshots revealed an unnecessary 18rem title height on desktop without header actions and a broken category label at 320px. The regression case uses the page breadcrumb, header and summary. Dashboard samples include navigation icons. Team tests cover resetting a filtered roster and the read-only assignment view.

- Tournament master and team schedules use the existing tenant crest, name and initials fallback. The time column stays visible during horizontal screen scrolling. The team handout includes the venue. Chromium checks use six pitch columns, one result, a long opponent name, a team break and in-memory A4 PDFs. Physical printing and a full day of fixtures still need review.

- Person master data includes wrapping contact details, named controls and the shared guardian avatar. Synthetic role changes exercise the existing contact viewing and management gates with two stubbed reads. Imported source panels are excluded from this test. The person editor sample uses a long custom function to check removal target size.

- The sponsor view now puts contacts and contracts together immediately below saved details. Readers see notes without disabled fields. Manager editing opens inline. The browser fixture checks the one- and two-column arrangements, toggles all three disclosures and checks the saved name. The dashboard date picker supports arrows and Home/End across the visible week. Keyboard tests cover both limits and the selected day.

- The deployed training, tournament and club-event galleries showed dark headings on a dark image. Training venue details appeared twice. The preview shell now uses a white background and rich cards wrap dates and times. The synthetic browser test checks the three gallery pages at six widths. This does not verify authenticated planning data.

- Named tables expose a focusable horizontal scroll region. Billing labels identify customers, contracts and invoices. Document names wrap on small screens and when focused. The competition action labels identify the specific competition. Synthetic table and grid tests check that selecting a nested button does not also open its row.

- Shared overflow menus wrap action labels, including tenant user actions, and limit scroll height to the available space. A synthetic keyboard test checks arrow entry, skipping disabled actions, Home, End and Escape focus restoration without selecting an action.

- List, form, detail and section actions wrap long labels on small screens. A 768 × 360 example also checks that the form footer stays in document flow when screen height is limited and resumes sticky positioning at normal height. This is limited to direct actions in these groups.

- Sponsor contact and contract edit buttons identify their record. Focus moves to the chosen editor and returns to the triggering button when editing closes. React tests mount synthetic manager and reader views, follow the new-contact fragment, cancel edits and select the next agenda day by keyboard. The network stub rejects every fetch. These tests exercise component state without signing in or submitting forms.

- Deployed synthetic baseline reviewed in Chromium on 21 December. The consent example shows the tenant crest, distinct subject and respondent, and neither choice selected. In the match gallery the 320 px example stacked team names one letter per line on a desktop viewport. The candidate adapts to the fixture column width. The synthetic test places 18 cards in six slot widths at each viewport, checking both names for usable width, bounded height and horizontal clipping. This does not certify the hosted branch visually.

- Infoboard work is restricted to shared shell readability, the legacy display and preview navigation. Fixed venue geometry, theme selection, logos, rotation and custom announcements are preserved. Preview galleries have more readable annotations and compact gutters. These are source passes only. Physical venue displays, authenticated previews and device screenshots still need verification.

- Tournament and meeting print views keep separate paper styling. Screen controls, long team names and agenda metadata adapt to narrower widths. The public standings and finance publication layouts retain their original data sources and sharing rules. No private links are used. Physical pagination and live device checks remain open.

- Leadership layouts now identify the fixed KPI figures as examples, give strategy errors dark text on a light surface, and wrap meeting controls and template subjects. Material remains a demo. The synthetic strategy failure uses a long reference and a narrow panel. No targets, templates, meetings or inventory are written.

- Tenant reports show long case titles and responsibility labels alongside readable urgency and status. Reporter and handler controls use larger targets. A synthetic unassigned case checks the active filter, target URL and both labels. No case is created or opened.

- Dashboard follow-up covers team registration, development criteria, organisation controls, icon reference, website blocks, person header, and Infoboard management. The screen player, member consent panel and action handlers are outside this change. Individual visual checks remain open.

- Workspace audit entries use five labelled fields when space is tight and a table on wider screens. Folder names and exceptional access details wrap. Planned modules, personal calendar and programme filters have responsive headings or larger controls. Audit fixtures use invented events only. No access request or export is made.

- Administration now wraps long role keys, member labels and runtime identifiers. Role warnings are dark on light backgrounds. Synthetic role views compare management and read-only controls without changing assignments. Tenant and account creation forms are rendered empty and never submitted. Facility, SFV, audit and governance pages still require a signed-in check.

- The communications pass includes responsive delivery details, schedule fields, sender and signature settings, and composer actions. Static mock data checks all six delivery columns, the guardian indicator and a planned time. No invitation, schedule, provider or outbound request is created.

- Match, tournament and club event surfaces now allow long names, keep both crests uncropped in the match summary, and give timing and approval controls more space. Synthetic match tests exercise two-digit scores, own-side goal filtering and a denied state. The approval controls are rendered without interaction. No score, participant or decision is submitted.

- Planning and training improvements cover plan selection, keyboard targets, event fields, season feedback and facility names. Synthetic fixtures use a long plan name, an enabled and inactive weekday, a full-width layout and a 280 px panel. They check the displayed start, end and duration without modifying bookings.

- The standalone player and trainer routes pass empty arrays. They now explain the missing connection. Populated rows use synthetic examples only. Trainer and staff management is a planned module. Directory fixtures check label associations, archived identity and a disabled merge action. No upload, merge or data integration is performed.

- Leadership process search, visibility options and template labels have synthetic read-only checks. Existing scope values and click handlers are unchanged. No previews are submitted or templates saved.

- Task deadline, priority and reminder controls now wrap in narrow panels. The synthetic fixture inspects disabled custom dates and times without submitting. Series creation and editing include clearer validation, end confirmation and named subtask controls. Individual task and requirement paths still require authorised review.

- The events hub shows the total once above the four existing event sections. Season links are tested for current state, target height and URL encoding.

- Match, tournament, training and other event forms share the review notice, channel grouping and responsive action row. Synthetic empty forms check separate start and end times, disabled submissions and wrapping. The empty upload view checks the file label and disabled actions. Import history and result tables still need populated visual review. No events are loaded, submitted or published.

- `08b71c5df` passed the preview build after removing a duplicate accessible label that TypeScript caught in the person editor. GitHub design checks passed 487 with 2 database-dependent skips. Route and performance checks passed 44 and 24 respectively.

- Team-provider mapping and organisation history now wrap long names, label selects and show keyboard focus. A native button replaces a pointer-only suggestion. The synthetic check covers unassigned teams, read-only controls and a long season option. It never requests suggestions, assigns a team or connects to a provider.

- Sign-in and recovery use the same responsive shell. An isolated, blank password field checks the reveal target, default masking and return link. Authentication, reset and delivery handlers are excluded. The admin hub, account labels and branding preview also receive a presentation pass. A synthetic club colour checks tenant branding. Image requests are blocked.

- Member and organisation editors now associate visible labels with native inputs. Administration checks use long synthetic member and tenant names and restrict the tenant table to read-only actions. The six-width render passed on `c7b99b90c` (job 156472682739). Server permissions and form submissions remain outside the fixture.

- Website administration uses the shared tab component on 17 pages. The website and news lists use a single responsive table with a narrow card layout. The component fixture includes an action row and a read-only row. On `e9115d749` job 156471480054 passed the grid versus table layout, 44 px action sizes, action-free news cells and long slug checks. Editor label associations, media search, review and publishing are presentation changes only. No publishing operation is exercised.

- Communication pass covers list filters, conversation summaries, bulk action layout, attachments, mailbox settings, templates and target group forms. The synthetic fixture renders restricted controls and unavailable attachments without requesting a file. All six widths passed on `4e892ed67` (job 156470266336). Delivery and account settings are never exercised.

- Commercial billing uses shared tabs on 16 page sources. Dashboard measurements, detail fields, panels and empty states receive additional treatment. Leadership covers KPI, goals, initiative, meeting and governance cards plus sprint headers. The synthetic long-name and amount checks passed at all six widths on `1529c7d07` (design job 156469112283, 487 passed, two skipped). This covers components only.

- Shared tabs, documentation navigation, finance controls, notifications and season administration have a presentation pass. Fixture coverage adds the quarter selector, unread pagination and season action visibility for read-only and manage-without-delete. All six widths passed on `405951c4a` with both pagination controls and the read-only season checks (job 156467678579). The finance calculations, notification updates, rollover and delete flows are outside this fixture.

- Operations fixture passed on `3bd6c8d65` (job 156464642342, 486 passed, two skipped requirements runtime checks). The extended fixture adds date controls, selected personal programme filters, registration search and keyboard focus on a long applicant name. These additions passed on `edaefacfa` (job 156466098677). The full waiting list, inbox and archive require signed-in review.

- Operations pass covers shared search, planning navigation, requirements filters and deadlines, team visibility, roles and account names. The operations fixture uses static components and a read-only team. It does not exercise authenticated navigation, persistence or permissions on the server.

- Sponsor summary, edit disclosures and dashboard agenda. Synthetic Chromium fixture with one long contact, one category, no contracts, seven empty days. Keyboard open/close and visible widths at 320, 390, 768, 1024, 1440 and 2560 px. Synthetic checks passed on `5fc7f82ff` in design governance job 156442340647. Extended fixture adds long names in membership and person directories, pagination, workspace actions, sponsor creation and the communication hub. The 320 px inactive-person case overflowed on `0092b550b`. The status now wraps with the name and leaves the menu its own touch target. Rerun passed on `b25b4c25e` at all six widths (design job 156444522674, 485 passed, 2 skipped). Performance and route governance also passed. Hosted candidate requires Vercel sign-in. No writes or network requests from the fixture.
- Use 9.5/10 as the UX goal. Performance remains unverified pending comparable baseline and candidate measurements. Targets include LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1 and cached navigation ≤ 300 ms. Test realistic data, mobile touch, keyboard, empty and error states and role restrictions before marking reviewed.
- Inventory means no independent acceptance. Public consent retains the previously approved tenant design.

## Page register

All 308 page sources were scanned at `b25b4c25e` for direct JSX use. 199 reference at least one of the shared list, detail, form, planning or workspace layouts. This includes conditional and fallback UI. The source column names components, not verified runtime coverage. “PageShell only” means no other tracked component matched. “Redirect” indicates a redirect call and no detected JSX. Delegated pages require review of the component they delegate to.

| URL pattern | Source | Work | Signed-in or hosted candidate |
|---|---|---|---|
| `/admin` | ListPagePattern | Responsive administration layout and guidance | Pending |
| `/anliegen` | Redirect | Inventory | Pending |
| `/dashboard` | SceWorkspaceChrome | Agenda and shortcuts | Pending |
| `/dashboard/account` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/activity/event/[eventId]` | DetailPagePattern | Component changes | Route review pending |
| `/dashboard/activity/training-session/[sessionId]` | DetailPagePattern | Component changes | Route review pending |
| `/dashboard/admin/branding` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/contracts/[contractKey]` | DetailPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/contracts/new` | FormPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/contracts` | ListPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/customers/[customerKey]` | DetailPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/customers/new` | FormPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/customers` | ListPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/invoices/[invoiceKey]` | DetailPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/invoices/new` | FormPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/invoices` | ListPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/operations` | ListPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing` | ListPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/reconciliation/imports/[importKey]` | DetailPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/reconciliation` | ListPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/settings/legal-entities/[entityKey]` | DetailPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/settings/legal-entities/new` | FormPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/commercial/billing/settings` | ListPagePattern, BillingWorkspaceTabs | Component changes | Route review pending |
| `/dashboard/admin/communications` | Redirect | Inventory | Pending |
| `/dashboard/admin/facilities` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/admin/integrations` | SceWorkspaceChrome | Responsive administration layout and guidance | Pending |
| `/dashboard/admin/integrations/sfv` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/admin` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/admin/people-access/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/admin/people-access` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/admin/tenants/[tenantSlug]` | DetailPagePattern | Component changes | Route review pending |
| `/dashboard/admin/tenants/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/admin/tenants` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/admin/users/[userId]` | DetailPagePattern | Component changes | Route review pending |
| `/dashboard/admin/users/new` | Redirect | Inventory | Pending |
| `/dashboard/admin/users` | Redirect | Inventory | Pending |
| `/dashboard/administration/roles/[id]` | Other or delegated | Responsive administration layout and guidance | Pending |
| `/dashboard/administration/roles/assignments` | Other or delegated | Component changes | Route review pending |
| `/dashboard/administration/roles/effective-access` | Other or delegated | Component changes | Route review pending |
| `/dashboard/administration/roles/new` | Other or delegated | Component changes | Route review pending |
| `/dashboard/administration/roles` | Other or delegated | Component changes | Route review pending |
| `/dashboard/anliegen-meldungen` | Redirect | Inventory | Pending |
| `/dashboard/aufgaben/[taskId]` (overlay) | Other or delegated | Component changes | Route review pending |
| `/dashboard/aufgaben/[taskId]` | Other or delegated | Component changes | Route review pending |
| `/dashboard/aufgaben/anforderung/[recipientId]` | Other or delegated | Component changes | Route review pending |
| `/dashboard/aufgaben/anforderungen/[requirementId]` | Other or delegated | Component changes | Route review pending |
| `/dashboard/aufgaben/anforderungen/neu` | Other or delegated | Component changes | Route review pending |
| `/dashboard/aufgaben/neu` | Other or delegated | Component changes | Route review pending |
| `/dashboard/aufgaben` | Other or delegated | Component changes | Route review pending |
| `/dashboard/aufgaben/serien/[seriesId]` | Other or delegated | Component changes | Route review pending |
| `/dashboard/aufgaben/serien/neu` | Other or delegated | Component changes | Route review pending |
| `/dashboard/communication/email-sender` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/communication/inbox/new` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/communication/inbox` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/communication/inbox/settings` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/communication/kampagnen/[id]` | DetailPagePattern, SectionCard | Responsive delivery figures | Route review pending |
| `/dashboard/communication/kampagnen/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/communication/kampagnen` | SceWorkspaceChrome | Mobile delivery counts and status | Route review pending |
| `/dashboard/communication/mitteilungen/[id]` | DetailPagePattern, SectionCard | Responsive delivery figures | Route review pending |
| `/dashboard/communication/mitteilungen/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/communication/mitteilungen` | SceWorkspaceChrome | Mobile delivery counts and status | Route review pending |
| `/dashboard/communication` | SceWorkspaceChrome, CommunicationHubView | Hub headings, inbox and action alignment | Pending |
| `/dashboard/communication/personal-signature` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/communication/vorlagen/[id]` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/communication/vorlagen/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/communication/vorlagen` | SceWorkspaceChrome | List layout and long labels | Route review pending |
| `/dashboard/communication/zielgruppen/[id]` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/communication/zielgruppen/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/communication/zielgruppen` | SceWorkspaceChrome | List layout and long labels | Route review pending |
| `/dashboard/competitions` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/dev/sce-icons` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/dokumentation/archiv` | PageShell only | Component changes | Route review pending |
| `/dashboard/dokumentation/p/[pageId]` | PageShell only | Component changes | Route review pending |
| `/dashboard/dokumentation/p/[pageId]/v/[versionId]` | PageShell only | Component changes | Route review pending |
| `/dashboard/dokumentation` | PageShell only | Component changes | Route review pending |
| `/dashboard/dokumentation/papierkorb` | PageShell only | Component changes | Route review pending |
| `/dashboard/events/import` | PlanningActivitiesPageFrame | Component changes | Route review pending |
| `/dashboard/events/matches/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/events/other/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/events` | PlanningActivitiesPageFrame | Consolidated season summary and creation actions | Pending |
| `/dashboard/events/tournaments/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/events/trainings/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/finance/actuals` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/banking` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/budget` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/commitments/approvals` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/commitments` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/forecast` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/forecast/scenarios/[scenarioId]` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/forecast/scenarios` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/forecast/timing` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/income_statement` | Redirect | Inventory | Pending |
| `/dashboard/finance/invoices` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/planning` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/publishing` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/reports` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/settings` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/finance/structure` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/formulare-freigaben` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/helfereinsaetze` | ListPagePattern, SectionCard | Component changes | Route review pending |
| `/dashboard/infoboard/[id]` | DetailPagePattern | Responsive designer, focus and errors | Route review pending |
| `/dashboard/infoboard` | ListPagePattern | Display controls and device links | Route review pending |
| `/dashboard/infoboard/preview` | ListPagePattern | Preview guidance | Route review pending |
| `/dashboard/kalender` | PlanningActivitiesPageFrame | Component changes | Route review pending |
| `/dashboard/logs` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/matchcenter/[matchId]` | DetailPagePattern | Component changes | Route review pending |
| `/dashboard/matchcenter/[matchId]/spieldetails` | DetailPagePattern | Component changes | Route review pending |
| `/dashboard/matchcenter/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/matchcenter` | PlanningActivitiesPageFrame | Component changes | Route review pending |
| `/dashboard/mein-programm` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/mitglieder` | ListPagePattern, MembershipDirectory | Grouped search and filters, pagination | Pending |
| `/dashboard/notifications` | SceWorkspaceChrome | Notification filters, timestamps and guidance | Route review pending |
| `/dashboard/org-units/[id]/edit` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/org-units/[id]/history` | DetailPagePattern | Component changes | Route review pending |
| `/dashboard/org-units/[id]` | DetailPagePattern, SectionCard | Responsive detail and reference layouts | Route review pending |
| `/dashboard/org-units/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/org-units` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/permissions` | ListPagePattern | Responsive administration layout and guidance | Pending |
| `/dashboard/persons/[id]/edit` | PageShell only | Component changes | Route review pending |
| `/dashboard/persons/[id]` | DetailPagePattern | Responsive detail and reference layouts | Route review pending |
| `/dashboard/persons/new` | PageShell only | Component changes | Route review pending |
| `/dashboard/persons` | ListPagePattern, PersonsPageClient | Compact counts, profile rows and touch targets | Pending |
| `/dashboard/persons/settings/development-criteria` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/planner/day` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/planner/edit/[eventId]` | PlanningActivitiesPageFrame | Component changes | Route review pending |
| `/dashboard/planner/new` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/planner` | Redirect | Inventory | Pending |
| `/dashboard/planner/week` | PlanningActivitiesPageFrame | Component changes | Route review pending |
| `/dashboard/platform` | ListPagePattern, SectionCard | Responsive administration layout and guidance | Pending |
| `/dashboard/players` | ListPagePattern | Availability and empty-state guidance | Pending |
| `/dashboard/programm` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/registrations/archiv` | Redirect | Inventory | Pending |
| `/dashboard/registrations` | Redirect | Inventory | Pending |
| `/dashboard/registrations/warteliste` | Redirect | Inventory | Pending |
| `/dashboard/roles/[id]` | DetailPagePattern | Responsive administration layout and guidance | Pending |
| `/dashboard/roles` | ListPagePattern | Responsive administration layout and guidance | Pending |
| `/dashboard/runtime` | ListPagePattern, SectionCard | Responsive administration layout and guidance | Pending |
| `/dashboard/seasons` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/seasons/planner` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/spielbetrieb/anfragen` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/sponsoring/[id]` | ListPagePattern, SponsorOrganisationWorkspace | Summary and creation forms | Pending |
| `/dashboard/sponsoring/new` | ListPagePattern, SponsorOrganisationCreateForm | Form, guidance and feedback | Pending |
| `/dashboard/sponsoring` | ListPagePattern, SponsorDirectory | Logo sizes, responsive filters, focus | Pending |
| `/dashboard/target-groups/[id]` | Redirect | Inventory | Pending |
| `/dashboard/target-groups/new` | Redirect | Inventory | Pending |
| `/dashboard/target-groups` | Redirect | Inventory | Pending |
| `/dashboard/teams/[teamId]/administration` | SectionCard | Component changes | Route review pending |
| `/dashboard/teams/[teamId]/anwesenheit` | SectionCard | Component changes | Route review pending |
| `/dashboard/teams/[teamId]/dokumente` | Other or delegated | Component changes | Route review pending |
| `/dashboard/teams/[teamId]/kader` | Other or delegated | Component changes | Route review pending |
| `/dashboard/teams/[teamId]/kommunikation` | Other or delegated | Component changes | Route review pending |
| `/dashboard/teams/[teamId]` | Other or delegated | Component changes | Route review pending |
| `/dashboard/teams/[teamId]/programm` | Other or delegated | Component changes | Route review pending |
| `/dashboard/teams/[teamId]/rangliste` | Other or delegated | Responsive standings and row labels | Route review pending |
| `/dashboard/teams/[teamId]/resultate` | Other or delegated | Result count and empty state | Route review pending |
| `/dashboard/teams/[teamId]/spiele` | Other or delegated | Upcoming match count and empty state | Route review pending |
| `/dashboard/teams/[teamId]/teilnahmen` | SectionCard | Component changes | Route review pending |
| `/dashboard/teams/[teamId]/trainerteam` | Other or delegated | Trainer access disclosure and role assignments | Route review pending |
| `/dashboard/teams/new` | Redirect | Inventory | Pending |
| `/dashboard/teams` | ListPagePattern, TeamsOverviewGrid | Club name and responsive search controls | Pending |
| `/dashboard/teams/provider-mapping/[teamSeasonId]` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/teams/provider-mapping/mapping/[mappingId]` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/teams/provider-mapping` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/teams/register` | PageShell only | Component changes | Route review pending |
| `/dashboard/tournamentcenter/[tournamentId]/edit` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/tournamentcenter/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/tournamentcenter` | PlanningActivitiesPageFrame | Component changes | Route review pending |
| `/dashboard/trainer-staff` | ListPagePattern | Availability and empty-state guidance | Pending |
| `/dashboard/trainers` | ListPagePattern | Availability and empty-state guidance | Pending |
| `/dashboard/training/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/training` | PlanningActivitiesPageFrame | Component changes | Route review pending |
| `/dashboard/training/series/[seriesId]/allocations` | PlanningActivitiesPageFrame | Component changes | Route review pending |
| `/dashboard/training/series/[seriesId]/edit` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/training/sessions/[sessionId]/edit` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/users/[userId]` | DetailPagePattern | Component changes | Route review pending |
| `/dashboard/users/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/users` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/veranstaltungen/[eventId]/edit` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/veranstaltungen/[eventId]` | Redirect | Inventory | Pending |
| `/dashboard/veranstaltungen/freigaben` | PlanningActivitiesPageFrame | Component changes | Route review pending |
| `/dashboard/veranstaltungen/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/veranstaltungen` | PlanningActivitiesPageFrame | Component changes | Route review pending |
| `/dashboard/vereine/[clubId]/edit` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/vereine/[clubId]/merge` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/vereine/[clubId]` | DetailPagePattern, SectionCard | Component changes | Route review pending |
| `/dashboard/vereine/[clubId]/teams/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/vereine/new` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/vereine` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/vereine/teams/[teamId]/edit` | FormPagePattern, SectionCard | Component changes | Route review pending |
| `/dashboard/vorfaelle-disziplin` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/website/blocks` | ListPagePattern | Responsive detail and reference layouts | Route review pending |
| `/dashboard/website/components/[id]/edit` | FormPagePattern | History navigation and responsive actions | Route review pending |
| `/dashboard/website/components/new` | FormPagePattern | Shared editor layout and errors | Route review pending |
| `/dashboard/website/components` | ListPagePattern | Adaptive list, filters and action menu | Route review pending |
| `/dashboard/website/design-system` | ListPagePattern | Active club preview link and readable path | Route review pending |
| `/dashboard/website/editorial` | ListPagePattern | Editorial actions | Route review pending |
| `/dashboard/website/homepage` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/website/media` | ListPagePattern | Responsive media details, folders and toolbar | Route review pending |
| `/dashboard/website/navigation` | ListPagePattern | Wrapping instructions and shortcuts | Route review pending |
| `/dashboard/website/news/[id]/edit` | PageShell only | Component changes | Route review pending |
| `/dashboard/website/news/[id]` | Redirect | Inventory | Pending |
| `/dashboard/website/news/new` | PageShell only | Component changes | Route review pending |
| `/dashboard/website/news` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/website` | SceWorkspaceChrome | Responsive content metrics and access labels | Route review pending |
| `/dashboard/website/pages/[id]/builder` | DetailPagePattern | Page navigation and editing actions | Route review pending |
| `/dashboard/website/pages/[id]/edit` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/website/pages/new` | FormPagePattern | Component changes | Route review pending |
| `/dashboard/website/pages` | ListPagePattern | Component changes | Route review pending |
| `/dashboard/website/publishing` | ListPagePattern | Publication actions | Route review pending |
| `/dashboard/website/review` | ListPagePattern | Responsive status counts and shortcuts | Route review pending |
| `/dashboard/website/settings` | ListPagePattern, SectionCard | Component changes | Route review pending |
| `/dashboard/wochenplan` | PlanningActivitiesPageFrame | Component changes | Route review pending |
| `/dashboard/workspace/audit` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/workspace/governance/break-glass` | SceWorkspaceChrome | Component changes | Route review pending |
| `/dashboard/workspace` | SceWorkspaceChrome | Component changes | Route review pending |
| `/tenant/[tenantSlug]/anliegen/[meldungId]` | DetailPagePattern | Component changes | Route review pending |
| `/tenant/[tenantSlug]/anliegen/melden` | FormPagePattern | Component changes | Route review pending |
| `/tenant/[tenantSlug]/anliegen` | ListPagePattern | Reporter list and empty state | Route review pending |
| `/tenant/[tenantSlug]/cockpit/meldungen/[meldungId]` | DetailPagePattern, SceWorkspaceChrome | Component changes | Route review pending |
| `/tenant/[tenantSlug]/cockpit/meldungen` | ListPagePattern | Component changes | Route review pending |
| `/tenant/[tenantSlug]/cockpit/registrations/[registrationId]` | DetailPagePattern | Component changes | Route review pending |
| `/tenant/[tenantSlug]/cockpit/registrations/archiv` | ListPagePattern | Component changes | Route review pending |
| `/tenant/[tenantSlug]/cockpit/registrations` | ListPagePattern | Component changes | Route review pending |
| `/tenant/[tenantSlug]/cockpit/registrations/warteliste` | ListPagePattern | Component changes | Route review pending |
| `/vereinsleitung/club-entwicklung` | ListPagePattern | Component changes | Route review pending |
| `/vereinsleitung/finanzen` | Redirect | Inventory | Pending |
| `/vereinsleitung/finanzen/rechnungen` | Redirect | Inventory | Pending |
| `/vereinsleitung/initiativen/[slug]/edit` | FormPagePattern | Component changes | Route review pending |
| `/vereinsleitung/initiativen/[slug]` | DetailPagePattern, SectionCard | Leadership details and responsive lists | Route review pending |
| `/vereinsleitung/initiativen/backlog` | Redirect | Inventory | Pending |
| `/vereinsleitung/initiativen/new` | FormPagePattern | Component changes | Route review pending |
| `/vereinsleitung/initiativen` | Redirect | Inventory | Pending |
| `/vereinsleitung/kpis` | ListPagePattern | Component changes | Route review pending |
| `/vereinsleitung/material` | ListPagePattern, SectionCard | Leadership details and responsive lists | Route review pending |
| `/vereinsleitung/meetings/[slug]/edit` | FormPagePattern | Component changes | Route review pending |
| `/vereinsleitung/meetings/[slug]` | DetailPagePattern | Component changes | Route review pending |
| `/vereinsleitung/meetings/new` | FormPagePattern | Component changes | Route review pending |
| `/vereinsleitung/meetings` | ListPagePattern | Component changes | Route review pending |
| `/vereinsleitung` | ListPagePattern | Component changes | Route review pending |
| `/vereinsleitung/prozesse/[slug]/edit` | FormPagePattern | Component changes | Route review pending |
| `/vereinsleitung/prozesse/[slug]` | DetailPagePattern, SectionCard | Leadership details and responsive lists | Route review pending |
| `/vereinsleitung/prozesse/new` | FormPagePattern | Component changes | Route review pending |
| `/vereinsleitung/prozesse` | ListPagePattern | Component changes | Route review pending |
| `/vereinsleitung/sprints/[slug]/board` | ListPagePattern | Component changes | Route review pending |
| `/vereinsleitung/sprints/[slug]` | DetailPagePattern | Component changes | Route review pending |
| `/vereinsleitung/sprints/[slug]/rueckblick` | ListPagePattern | Component changes | Route review pending |
| `/vereinsleitung/sprints` | Redirect | Inventory | Pending |
| `/vereinsleitung/strategie-und-ziele` | ListPagePattern | Component changes | Route review pending |
| `/vereinsleitung/strategie-und-ziele/strategie/neu` | Other or delegated | Component changes | Route review pending |
| `/vereinsleitung/strategie-und-ziele/ziele/neu` | Other or delegated | Component changes | Route review pending |
| `/vereinsleitung/strategie` | Redirect | Inventory | Pending |
| `/vereinsleitung/targets/[id]/edit` | FormPagePattern | Component changes | Route review pending |
| `/vereinsleitung/targets/[id]` | DetailPagePattern | Leadership details and responsive lists | Route review pending |
| `/vereinsleitung/targets/new` | Redirect | Inventory | Pending |
| `/vereinsleitung/targets` | Redirect | Inventory | Pending |
| `/vereinsleitung/templates/[id]/edit` | FormPagePattern | Component changes | Route review pending |
| `/vereinsleitung/templates/[id]` | DetailPagePattern | Leadership details and responsive lists | Route review pending |
| `/vereinsleitung/templates/new` | FormPagePattern | Component changes | Route review pending |
| `/vereinsleitung/templates` | ListPagePattern | Leadership details and responsive lists | Route review pending |
| `/vereinsleitung/vorhaben-und-umsetzung` | ListPagePattern | Component changes | Route review pending |
| `/vereinsleitung/vorhaben` | Redirect | Inventory | Pending |
| `/forgot-password` | Other or delegated | Component changes | Route review pending |
| `/login` | Other or delegated | Component changes | Route review pending |
| `/reset-password` | Other or delegated | Component changes | Route review pending |
| `/tournaments/[tournamentId]/spielplan/print/master` | Other or delegated | Component changes | Route review pending |
| `/tournaments/[tournamentId]/spielplan/print/team/[participantId]` | Other or delegated | Component changes | Route review pending |
| `/vereinsleitung/meetings/[slug]/protokoll` | Other or delegated | Component changes | Route review pending |
| `/infoboard/[slug]` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard` | Other or delegated | Component changes | Route review pending |
| `/infoboard/preview-frame` | Other or delegated | Component changes | Route review pending |
| `/infoboard/preview/screen-1-1event` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/preview/screen-1-2events` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/preview/screen-1-theme-check` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/preview/screen-1` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/preview/screen-2` | Other or delegated | Component changes | Route review pending |
| `/infoboard/screen-1-preview` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/screen-1` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/screen-1/preview/dense` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/screen-1/preview` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/screen-1/preview/richer-match` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/screen-1/preview/simple-match` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/screen-1/preview/small-tournament` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/screen-1/preview/teamname` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/screen-1/preview/tournament` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/screen-1/preview/wednesday-2026-08-26` | InfoboardScreen1 | Component changes | Route review pending |
| `/infoboard/screen-2-preview` | Other or delegated | Component changes | Route review pending |
| `/infoboard/screen-2` | Other or delegated | Component changes | Route review pending |
| `/` | Redirect | Inventory | Pending |
| `/public/[tenant]/turniere/[tournamentId]` | Other or delegated | Component changes | Route review pending |
| `/public/consent/[tenantId]` | Other or delegated | Preserve approved design | Pending |
| `/sce-preview/activity-composer/page-mode` | ScePreviewPitchCanvas | Responsive preview examples and labels | Route review pending |
| `/sce-preview/activity-composer` | ScePreviewPitchCanvas | Responsive preview examples and labels | Route review pending |
| `/sce-preview/club-event-card` | ScePreviewPitchCanvas | Responsive preview insets and schedule layout | Route review pending |
| `/sce-preview/consent` | Other or delegated | Preserve approved design | Pending |
| `/sce-preview/date-tile` | ScePreviewPitchCanvas | Responsive preview examples and labels | Route review pending |
| `/sce-preview/match-card` | Other or delegated | Match gallery and separate competition line | Route review pending |
| `/sce-preview/matchcenter-resultate-row` | ScePreviewPitchCanvas | Responsive preview examples and labels | Route review pending |
| `/sce-preview/matchcenter-spielplanung-row` | ScePreviewPitchCanvas | Responsive preview examples and labels | Route review pending |
| `/sce-preview/team-next-matches` | ScePreviewPitchCanvas | Responsive preview examples and labels | Route review pending |
| `/sce-preview/team-overview-matches` | ScePreviewPitchCanvas | Responsive preview examples and labels | Route review pending |
| `/sce-preview/team-results` | ScePreviewPitchCanvas | Responsive preview examples and labels | Route review pending |
| `/sce-preview/tournament-card` | ScePreviewPitchCanvas | Responsive preview insets and schedule layout | Route review pending |
| `/sce-preview/training-card` | ScePreviewPitchCanvas | Responsive preview insets and schedule layout | Route review pending |
| `/sce-preview/weekplanner-match` | ScePreviewPitchCanvas | Responsive preview examples and labels | Route review pending |
| `/sce-preview/weekplanner-tournament` | ScePreviewPitchCanvas | Responsive preview examples and labels | Route review pending |
| `/sce-preview/weekplanner-training` | ScePreviewPitchCanvas | Responsive preview examples and labels | Route review pending |
| `/share/finance/publication/[token]` | Other or delegated | Component changes | Route review pending |
