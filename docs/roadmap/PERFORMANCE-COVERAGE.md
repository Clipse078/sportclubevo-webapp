# SCE performance coverage · 17 December 2026

Local source inventory at 840c5be39. Counted 306 tracked page.tsx files under app. These include aliases, redirects, dynamic routes and synthetic previews. The page count is a scope check and cannot establish feature coverage. Record measurements per workflow and role using the [performance manifest](PERFORMANCE-MANIFEST.md). All module scores remain pending here.

## Dashboard routes

| Area | Pages | Route folders below dashboard |
|---|---:|---|
| Dashboard and account | 7 | (personal-dashboard), account, activity, notifications, mein-programm, kalender |
| Tasks and volunteers | 11 | aufgaben, helfereinsaetze, formulare-freigaben |
| Sports operations | 32 | spielbetrieb, wochenplan, planner, training, matchcenter, competitions, tournamentcenter, programm, events, veranstaltungen |
| Finance | 17 | finance |
| People and teams | 35 | persons, players, mitglieder, registrations, teams, trainers, trainer-staff, org-units |
| Communication and publishing | 45 | communication, target-groups, website, infoboard |
| Knowledge and partners | 11 | dokumentation, workspace, sponsoring |
| Club and platform administration | 56 | admin, administration, anliegen-meldungen, vereine, vorfaelle-disziplin, users, roles, permissions, seasons, platform, runtime, logs, dev |

## Other areas

- Vereinsleitung has 37 pages across its landing page, club development, meetings, finance, initiatives, KPIs, material, processes, phases, strategies, goals, templates and implementation. [The roadmap](PAGE-QUALITY-ROADMAP.md) records the measured goal and phase gaps.
- Nine tenant routes cover feedback and registration intake. Two additional admin routes are the admin and Anliegen entry points.
- Outside the authenticated group, check three authentication pages, three print views, 20 Infoboard pages and the home, public and share routes. Exclude the 15 sce-preview samples from customer speed claims.

## Verification order

Start with the shared shell, Dashboard and session reads. For each group select a common landing page, a detail or editor, and a slow large-list or reporting path where relevant. Verify first visit, repeat navigation and useful content independently. Preserve tenant permissions, access checks and status visibility. Run local synthetic checks only. Record missing authenticated evidence separately.

## 17 December afternoon checkpoint

Recount at 4763fece2 confirmed 306 page files. The [roadmap](PAGE-QUALITY-ROADMAP.md) contains sample sizes, methods and limitations. The sole authenticated Preview was 9f68f7497. Subsequent changes are local. No module has complete evidence for 9/10 across all three widths.

| Area | Measured path | Main outstanding check |
|---|---|---|
| Shared navigation and Dashboard | Hover request suppression, time grouping | Authenticated cold load, repeat navigation and account flows |
| Tasks | Personal task and mixed action sorting, inbox count | Full inbox and volunteer flows with permissions |
| Sports operations | Planner timeline rendering and resource search | Matchcenter, training and event editing |
| Finance | Chart updates and period calculations | First load, full budget editor and concurrent usage |
| People and teams | Member count shortcut and duplicate lookup read counts | Team pages, registration detail and public intake |
| Communication | Recipient selection and inbox opening | Website publishing, delivery and large mailboxes |
| Knowledge and partners | Tree grants, document controls and sponsor logo requests | Real permission inheritance and authenticated document navigation |
| Administration | 1,000-entry people access list rendering | Transport size, role editor and platform routes |
| Vereinsleitung | Two-user goal priorities and phase switching in Preview | Mobile concurrent cold LCP exceeded seven seconds. Recheck payload fix first, then meetings and remaining workflows |
| Other | Shared formatter used in public events and Infoboard | Authentication, print, public and share routes lack end-to-end measurements |

Use synthetic fixtures for the next verification. Start with concurrent fresh visits to Ziele on two phones, separate server timing from client rendering and compare repeat visits. Check each role at 390, 1440 and 3440 px. Keep unresolved scores pending until the performance manifest criteria are met.

## 17 December evening checkpoint

Recount at 20072f5dc confirmed 306 page files. No additional Preview was used. The following results measure different parts of the experience and cannot be combined into a module rating.

| Area | Local evidence | Still unverified |
|---|---|---|
| Shared navigation | Estimated 51,605 gzip bytes for the shell. Notification menu 21–27 ms on first open across 390/1440/3440, 6–18 ms on repeats | Real network transfers, session initialization, field input latency |
| Personal Dashboard | Estimated 62,299 gzip bytes for workspace. Distant compact thumbnails deferred at all three widths | Authenticated first content and repeated visits |
| Goals and phases | 1,000-item ranking, mobile selection movement 104 to 0 px. Two simulated writers, conflict and reload at 320/390/1440/3440 | Repeat the original two-phone cold visit after a future approved deployment. Local first goal dialog input took 213 ms at 390 px |
| Dashboard, members, sports, Finance | 100 users split 70/10/10/10 across clubs, 57,336 successful local handler reads in 60.07 s. Per-module p95 148/203/141/150 ms respectively | Real database pool, network, writes, session costs and full page under load |
| Release protection | Six bundle budgets and 20 local regression checks passed | Hosted CI and enforcement remain unverified |

See [page quality roadmap](PAGE-QUALITY-ROADMAP.md) for exact fixtures and scope. All other gaps from the afternoon checkpoint remain open. Prioritise slow mobile goal creation and full Finance and planner entry paths. No score qualifies for 9/10 yet.
