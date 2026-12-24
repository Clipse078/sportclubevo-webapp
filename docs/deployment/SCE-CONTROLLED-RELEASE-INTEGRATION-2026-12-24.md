# Controlled release integration — 24 December 2026

## Scope and gates

STAGE migration safety #1138 merged at 93595f9bacd1b6eb7d23eb3a6aa7e74402503b8f, both push workflows passed (51542159623, 51542159592). Exact deployment dpl_5LyNUD1hWLpikThS2YFCsy8mMZ2g READY, /api/health 200 {status:ok}. Read-only before/after full-row digests equal on Role (149), Permission (168), RolePermission (3619), UserRole (71), UserPermissionOverride (5), TenantMembership (58), SponsorOrganisation (44), _prisma_migrations (398). No grants, mail, billing, business-data writes or promotions.
 
1. Sponsor-only integrated #1143: ee68af7045635f674a3dd26e05a9f525d8d7396b; source f9df28e0fcf6c345644b869b93e47d5e7151729b; 36 sponsor paths and 7 disjoint safety paths. Guarded STAGE migration, authenticated role/tenant & responsive acceptance and performance still pending.
2. Communication #1144: e842e564bdf85c50d3d8b31f75613d4fc584e081; source 036dfaadc65542c380615c2252d6d7b2959ad783; 181 incremental paths. Actual provider/scanner operations not enabled; separate readiness and acceptance.
3. Pilot roles #1145: e65a12718d7c0b3977d2d056c6473f418e0e39e5; source 0eaf540bd32373f08e15ecd6112dd0dc54a4706c; 9 incremental paths. No role replacement or automatic assignment.
4. Independent redesign candidate stacks on #1145. Original independent source PRs below. Exact source blobs retained for all non-overlapping paths. Four resolved overlaps: package.json retains existing commands and all 17 additional test selectors; Module Access Review, Page Quality Roadmap and SCE Backlog retain base text and all added source notes. No other overlapping paths, no deletion or rename. Integrated CI and complete signed-in comparison still required; individual CI does not approve the integration. Do not invoke live mail, billing, grant permissions, seeds or real business writes. Documentation hub's automatic initialization makes it unsuitable for a real-data acceptance probe. No PROD until exact tested STAGE revision and approved release policy gates.
 
## Independent source revisions (all drafts retained)

| PR | Exact head | Scope |
|---|---|---|
| #1117 | `9839447a13bb2487f392ee3ed66db757c55732d3` | People workspace — align create affordances with existing permission |
| #1118 | `869145a9d3870c68e94ba8f4b60a49f71b445542` | Keep registration results in view when loading more |
| #1119 | `c53a668c16a4e85de1e9518e9887b06eded870db` | Show searchable display names and membership term dates |
| #1120 | `5961c10c1dfd3b035e0a3ade96e2f3c67ed659d6` | Keep invoice recipient keyboard focus on the current page |
| #1121 | `37466fb7dd7073155663307d535e1e1611205ff7` | Clarify tenant role assignments and mobile change dates |
| #1122 | `22b3313c43d21fa45d56e2716fb0c0f4d07ffd88` | Keep task pagination in the current filtered list |
| #1123 | `8e04644c1c74adb6a6984f068ca7a2b5df854da6` | Events: scope season actions to existing create and import permissions |
| #1124 | `b109aff69915708648b1934b0b5dd4430e0aa379` | Match preparation: enlarge disclosure targets and isolate pointer activation |
| #1125 | `c0aebbc2fd6d6072f7701045778a6716a2992a2a` | Dashboard: use available programme width and label day lists |
| #1126 | `9b43e282d5d06518c957c73630d1a6181b8c23b4` | Publishing: align reader filters and page creation with content scope |
| #1127 | `36ed90cfd8cf7ae3ccebc1afbf5bf718fef1b807` | Material demo: align inventory headings and preserve narrow-screen details |
| #1128 | `6ddf70adab90179bec644ece5930d78f60e49ae6` | Meetings: distinguish recurring sessions in grouped navigation |
| #1129 | `c9409bf6193ae5e055e43a521add759706c30729` | Matchcenter: label fixture selection and lock pending weekly-plan controls |
| #1130 | `3693dee04ae6cb9bdf7eeb6ccbfb35f12a773c4f` | Recover failed match crests and avoid repeated club names |
| #1131 | `66d11e670fb2ca51c8d3838d86a790f930daeb29` | Wettkämpfe · page the directory and align actions with current access |
| #1132 | `86ccf00b3811cd9c8ff4e51e6e2b42895e4bdec4` | Wochenplaner · show the correct day count and preserve filter context |
| #1133 | `df80f7eefeefc46dd0d3c6916773787d6dded08b` | Website · page News and Pages, protect current access and recover interrupted actions |
| #1134 | `5d300f4f05abca459d8bd05e8b69d28c821c4f8e` | Trainings · keep current permissions, filter scope and compact team cards |
| #1135 | `dfcb1d121b5b4c337e8e5d5ea33534aecd1aa536` | Mein Programm · preserve calendar source, deadlines and team scope |
| #1136 | `ad43f2a98c261f35eb736d9fb010be803519a57b` | Turniere · keep team scope and search in sync across compact views |
| #1137 | `302cfab9d9c103ffe1f4981b3023c76fa15da140` | Tagesplanung · preserve weekly variants and improve timeline readability |
| #1140 | `1147a0183af74ef4aaa1065ad8da757f58d0f386` | Prozesse · align authoring access and paginate the directory |
| #1141 | `70545584564daac5a472650d40352b7a82f3614e` | Vereinsleitung · match overview totals and sections to readable records |
| #1142 | `d8630a10ed75c34983f9bef1b9e40cae7df3e66c` | Dokumentation · read-only Archiv and Papierkorb, recoverable restore controls |
 
Source handoff: https://github.com/Clipse078/sportclubevo-webapp/blob/6463bab202504a93d1244f94989eab8e9616fc9a/docs/design/SCE-INDEPENDENT-HANDOFF-2026-12-24.md. Original CI/preview evidence is historical per exact heads; the integrated tree requires fresh checks. No 9–9.5/10 visual rating without actual authenticated visual and performance evidence.
