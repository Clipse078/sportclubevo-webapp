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
