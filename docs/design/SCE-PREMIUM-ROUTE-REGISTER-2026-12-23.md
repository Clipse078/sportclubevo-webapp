# Premium route review register · 23 December 2026

Inventory anchored to STAGE `7a6c65175624370598c9ccf93dc23d1599df5ec8`. Reconciled the complete Git `app` tree, [authenticated inventory](../../lib/design-system/sce-ds2-06-route-inventory.ts) and [lifecycle registry](../../lib/design-system/sce-ds2-07b-route-registry.ts). The 262-entry design inventory includes 25 redirects, leaving 237 visual entries. Of these, 233 are in the normal canonical denominator and four are documentation exceptions. The broader registry also counts three authenticated print entries. Public pages and APIs have separate audit scopes. One direct and one intercepted Tasks entry share a URL and need separate interaction coverage.

**U** means a weighted baseline or revised score is unverified. An older architecture migration, mock data or a successful build does not establish a premium design score. Add independent scores for visual craft (20%), consistency (15%), hierarchy/density (15%), workflow (20%), responsive behavior (10%), accessibility (10%), feedback/motion (5%) and performance (5%). Link exact revision, data environment, role and before/after evidence. A critical access, content loss, overflow or performance defect blocks acceptance even if other categories score highly. Review the separate repo performance gate and 200% zoom.

## Summary

| Workspace | Entries | Focused evidence entries |
| --- | ---: | ---: |
| Sponsoring | 3 | 3 |
| People and Teams | 31 | 2 |
| Warteliste and registrations | 4 | 4 |
| Membership | 1 | 1 |
| Finance and invoices | 16 | 1 |
| Administration and roles | 51 | 3 |
| Communication | 19 | 1 |
| Tasks | 9 | 1 |
| Planning, matches and events | 32 | 2 |
| Publishing | 23 | 1 |
| Dashboard | 12 | 1 |
| Remaining authenticated workspaces | 36 | 0 |

Evidence entries include source audits and limited fixtures. They are not completed route reviews. [Design decisions and testing details](./SCE-PREMIUM-REDESIGN-2026-12-23.md).

## Sponsoring (3)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/dashboard/sponsoring` | canonical | U / U | #1115 f9df28e0. Signed-in directory read and synthetic workspace coverage. Full comparative performance pending. |
| `/dashboard/sponsoring/[id]` | canonical | U / U | #1115 f9df28e0 and #1116 8ed7eb68. Signed-in regression fix opens two details. Legacy state tested. Context communication synthetic at 320–5120 px. Migrated channel and signed-in roles pending. |
| `/dashboard/sponsoring/new` | canonical | U / U | #1115 f9df28e0. Authoring route listed for acceptance. No signed-in create verification in this iteration. |

## People and Teams (31)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/dashboard/admin/people-access` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/people-access/new` | canonical | U / U | Source inventory only. |
| `/dashboard/persons` | canonical | U / U | #1117 d5768dfa. Existing create gate reflected in UI. Five component/permission fixtures. Signed-in role matrix pending. |
| `/dashboard/persons/[id]` | canonical | U / U | Source inventory only. |
| `/dashboard/persons/[id]/edit` | canonical | U / U | Source inventory only. |
| `/dashboard/persons/new` | canonical | U / U | Source inventory only. |
| `/dashboard/persons/settings/development-criteria` | canonical | U / U | Source inventory only. |
| `/dashboard/teams` | canonical | U / U | #1117 9839447a. All CI green. Long-name and scoped filter tests in DOM and Chromium at 320–5120 px. Reviewed 320/1180 synthetic screenshots. The fixture omits some global styles. |
| `/dashboard/teams/[teamId]` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/[teamId]/administration` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/[teamId]/anwesenheit` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/[teamId]/dokumente` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/[teamId]/kader` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/[teamId]/kommunikation` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/[teamId]/programm` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/[teamId]/rangliste` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/[teamId]/resultate` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/[teamId]/spiele` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/[teamId]/teilnahmen` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/[teamId]/trainerteam` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/provider-mapping` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/provider-mapping/[teamSeasonId]` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/provider-mapping/mapping/[mappingId]` | canonical | U / U | Source inventory only. |
| `/dashboard/teams/register` | canonical | U / U | Source inventory only. |
| `/dashboard/vereine` | canonical | U / U | Source inventory only. |
| `/dashboard/vereine/[clubId]` | canonical | U / U | Source inventory only. |
| `/dashboard/vereine/[clubId]/edit` | canonical | U / U | Source inventory only. |
| `/dashboard/vereine/[clubId]/merge` | canonical | U / U | Source inventory only. |
| `/dashboard/vereine/[clubId]/teams/new` | canonical | U / U | Source inventory only. |
| `/dashboard/vereine/new` | canonical | U / U | Source inventory only. |
| `/dashboard/vereine/teams/[teamId]/edit` | canonical | U / U | Source inventory only. |

## Warteliste and registrations (4)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/tenant/[tenantSlug]/cockpit/registrations` | canonical | U / U | #1118 869145a9. All CI green. 65-row Chromium regression reproduces off-screen baseline focus and passes candidate. |
| `/tenant/[tenantSlug]/cockpit/registrations/[registrationId]` | canonical | U / U | Authorized earlier desktop, source audit. Locked recipient and existing thread/attachments. Canonical migration and mobile comparison pending. |
| `/tenant/[tenantSlug]/cockpit/registrations/archiv` | canonical | U / U | #1118 869145a9. Uses tested shared list keyboard component. Signed-in archive state pending. |
| `/tenant/[tenantSlug]/cockpit/registrations/warteliste` | canonical | U / U | #1118 869145a9. Matching/total counts and shared list keyboard fix. Locked email preserved. Signed-in comparative flow pending. |

## Membership (1)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/dashboard/mitglieder` | canonical | U / U | #1119 c53a668c. All CI green. Bounded projection and canonical name/validity metadata. Chromium 320–5120 px. Consent/import/guardians require separate state review. |

## Finance and invoices (16)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/dashboard/finance` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/actuals` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/banking` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/budget` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/commitments` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/commitments/approvals` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/forecast` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/forecast/scenarios` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/forecast/scenarios/[scenarioId]` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/forecast/timing` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/invoices` | canonical | U / U | #1120 5961c10c. Recipient keyboard scope and page focus. The first run passed Chromium coverage and failed two DOM tests because the test DOM lacks a scrolling method. The follow-up keeps focus behavior available without that method. The corrected revision passed all triggered CI workflows and rebuilt the preview. |
| `/dashboard/finance/planning` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/publishing` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/reports` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/settings` | canonical | U / U | Source inventory only. |
| `/dashboard/finance/structure` | canonical | U / U | Source inventory only. |

## Administration and roles (51)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/admin` | canonical | U / U | Source inventory only. |
| `/dashboard/account` | canonical | U / U | Source inventory only. |
| `/dashboard/admin` | canonical | U / U | STAGE source audit. Tenant admin hub; retain role-specific destinations. |
| `/dashboard/admin/branding` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/contracts` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/contracts/[contractKey]` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/contracts/new` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/customers` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/customers/[customerKey]` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/customers/new` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/invoices` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/invoices/[invoiceKey]` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/invoices/new` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/operations` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/reconciliation` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/reconciliation/imports/[importKey]` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/facilities` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/integrations` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/integrations/sfv` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/tenants` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/tenants/[tenantSlug]` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/tenants/new` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/users/[userId]` | canonical | U / U | Source inventory only. |
| `/dashboard/administration/roles` | canonical | U / U | #1121 37466fb7. Scoped assignment count and mobile change date. Reader/manage policy preserved. All four CI workflows and 320–5120 px fixtures passed. |
| `/dashboard/administration/roles/[id]` | canonical | U / U | Source inventory only. |
| `/dashboard/administration/roles/assignments` | canonical | U / U | Source inventory only. |
| `/dashboard/administration/roles/effective-access` | canonical | U / U | Source inventory only. |
| `/dashboard/administration/roles/new` | canonical | U / U | Source inventory only. |
| `/dashboard/org-units` | canonical | U / U | Source inventory only. |
| `/dashboard/org-units/[id]` | canonical | U / U | Source inventory only. |
| `/dashboard/org-units/[id]/edit` | canonical | U / U | Source inventory only. |
| `/dashboard/org-units/[id]/history` | canonical | U / U | Source inventory only. |
| `/dashboard/org-units/new` | canonical | U / U | Source inventory only. |
| `/dashboard/permissions` | canonical | U / U | Source inventory only. |
| `/dashboard/platform` | canonical | U / U | Source inventory only. |
| `/dashboard/roles` | canonical | U / U | STAGE source audit. Legacy access overview is distinct from the tenant-role manager. Keep existing USERS_MANAGE authorization. |
| `/dashboard/roles/[id]` | canonical | U / U | Source inventory only. |
| `/dashboard/runtime` | canonical | U / U | Source inventory only. |
| `/dashboard/seasons` | canonical | U / U | Source inventory only. |
| `/dashboard/users` | canonical | U / U | Source inventory only. |
| `/dashboard/users/[userId]` | canonical | U / U | Source inventory only. |
| `/dashboard/users/new` | canonical | U / U | Source inventory only. |
| `/dashboard/workspace` | canonical | U / U | Source inventory only. |
| `/dashboard/workspace/audit` | canonical | U / U | Source inventory only. |
| `/dashboard/workspace/governance/break-glass` | canonical | U / U | Source inventory only. |
| `/tenant/[tenantSlug]/anliegen` | canonical | U / U | Source inventory only. |
| `/tenant/[tenantSlug]/anliegen/[meldungId]` | canonical | U / U | Source inventory only. |
| `/tenant/[tenantSlug]/anliegen/melden` | canonical | U / U | Source inventory only. |
| `/tenant/[tenantSlug]/cockpit/meldungen` | canonical | U / U | Source inventory only. |
| `/tenant/[tenantSlug]/cockpit/meldungen/[meldungId]` | canonical | U / U | Source inventory only. |

## Communication (19)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/dashboard/communication` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/email-sender` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/inbox` | canonical | U / U | #1116 f8631979 and 8ed7eb68. Eight-width synthetic recovery with recipient binding. Status-only recovery passed all four CI workflows and the exact preview built. Signed-in inbox comparison remains pending. |
| `/dashboard/communication/inbox/new` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/inbox/settings` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/kampagnen` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/kampagnen/[id]` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/kampagnen/new` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/mitteilungen` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/mitteilungen/[id]` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/mitteilungen/new` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/personal-signature` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/vorlagen` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/vorlagen/[id]` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/vorlagen/new` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/zielgruppen` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/zielgruppen/[id]` | canonical | U / U | Source inventory only. |
| `/dashboard/communication/zielgruppen/new` | canonical | U / U | Source inventory only. |
| `/dashboard/notifications` | canonical | U / U | Source inventory only. |

## Tasks (9)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/dashboard/aufgaben` | canonical | U / U | #1122 9f9f86d2. Local Chromium pagination fixture passes all eight widths. Filter context, target focus and compact page controls. The exact hosted Next.js navigation and role review remain pending. |
| `/dashboard/aufgaben/[taskId]` | canonical | U / U | Source inventory only. |
| `/dashboard/aufgaben/[taskId]` (intercepted overlay) | canonical | U / U | Source inventory only. |
| `/dashboard/aufgaben/anforderung/[recipientId]` | canonical | U / U | Source inventory only. |
| `/dashboard/aufgaben/anforderungen/[requirementId]` | canonical | U / U | Source inventory only. |
| `/dashboard/aufgaben/anforderungen/neu` | canonical | U / U | Source inventory only. |
| `/dashboard/aufgaben/neu` | canonical | U / U | Source inventory only. |
| `/dashboard/aufgaben/serien/[seriesId]` | canonical | U / U | Source inventory only. |
| `/dashboard/aufgaben/serien/neu` | canonical | U / U | Source inventory only. |

## Planning, matches and events (32)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/dashboard/activity/event/[eventId]` | canonical | U / U | Source inventory only. |
| `/dashboard/activity/training-session/[sessionId]` | canonical | U / U | Source inventory only. |
| `/dashboard/competitions` | canonical | U / U | Source inventory only. |
| `/dashboard/events` | canonical | U / U | STAGE source audit. General event read/manage gates, season navigation. Event communication and attendance workflows pending. |
| `/dashboard/events/import` | canonical | U / U | Source inventory only. |
| `/dashboard/events/matches/new` | canonical | U / U | Source inventory only. |
| `/dashboard/events/other/new` | canonical | U / U | Source inventory only. |
| `/dashboard/events/tournaments/new` | canonical | U / U | Source inventory only. |
| `/dashboard/events/trainings/new` | canonical | U / U | Source inventory only. |
| `/dashboard/kalender` | canonical | U / U | Source inventory only. |
| `/dashboard/matchcenter` | canonical | U / U | Source inventory only. |
| `/dashboard/matchcenter/[matchId]` | canonical | U / U | Source inventory only. |
| `/dashboard/matchcenter/[matchId]/spieldetails` | canonical | U / U | Source inventory only. |
| `/dashboard/matchcenter/new` | canonical | U / U | Source inventory only. |
| `/dashboard/planner/day` | canonical | U / U | Source inventory only. |
| `/dashboard/planner/edit/[eventId]` | canonical | U / U | Source inventory only. |
| `/dashboard/planner/new` | canonical | U / U | Source inventory only. |
| `/dashboard/planner/week` | canonical | U / U | STAGE source audit. Allocation, training and event permissions independently resolved. Real keyboard/table and date collision evidence pending. |
| `/dashboard/seasons/planner` | canonical | U / U | Source inventory only. |
| `/dashboard/tournamentcenter` | canonical | U / U | Source inventory only. |
| `/dashboard/tournamentcenter/[tournamentId]/edit` | canonical | U / U | Source inventory only. |
| `/dashboard/tournamentcenter/new` | canonical | U / U | Source inventory only. |
| `/dashboard/training` | canonical | U / U | Source inventory only. |
| `/dashboard/training/new` | canonical | U / U | Source inventory only. |
| `/dashboard/training/series/[seriesId]/allocations` | canonical | U / U | Source inventory only. |
| `/dashboard/training/series/[seriesId]/edit` | canonical | U / U | Source inventory only. |
| `/dashboard/training/sessions/[sessionId]/edit` | canonical | U / U | Source inventory only. |
| `/dashboard/veranstaltungen` | canonical | U / U | Source inventory only. |
| `/dashboard/veranstaltungen/[eventId]/edit` | canonical | U / U | Source inventory only. |
| `/dashboard/veranstaltungen/freigaben` | canonical | U / U | Source inventory only. |
| `/dashboard/veranstaltungen/new` | canonical | U / U | Source inventory only. |
| `/dashboard/wochenplan` | canonical | U / U | Source inventory only. |

## Publishing (23)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/dashboard/infoboard` | canonical | U / U | Source inventory only. |
| `/dashboard/infoboard/[id]` | canonical | U / U | Source inventory only. |
| `/dashboard/infoboard/preview` | canonical | U / U | Source inventory only. |
| `/dashboard/website` | canonical | U / U | Source inventory only. |
| `/dashboard/website/blocks` | canonical | U / U | Source inventory only. |
| `/dashboard/website/components` | canonical | U / U | Source inventory only. |
| `/dashboard/website/components/[id]/edit` | canonical | U / U | Source inventory only. |
| `/dashboard/website/components/new` | canonical | U / U | Source inventory only. |
| `/dashboard/website/design-system` | canonical | U / U | Source inventory only. |
| `/dashboard/website/editorial` | canonical | U / U | Source inventory only. |
| `/dashboard/website/homepage` | canonical | U / U | Source inventory only. |
| `/dashboard/website/media` | canonical | U / U | Source inventory only. |
| `/dashboard/website/navigation` | canonical | U / U | Source inventory only. |
| `/dashboard/website/news` | canonical | U / U | Source inventory only. |
| `/dashboard/website/news/[id]/edit` | canonical | U / U | Source inventory only. |
| `/dashboard/website/news/new` | canonical | U / U | Source inventory only. |
| `/dashboard/website/pages` | canonical | U / U | Source inventory only. |
| `/dashboard/website/pages/[id]/builder` | canonical | U / U | Source inventory only. |
| `/dashboard/website/pages/[id]/edit` | canonical | U / U | Source inventory only. |
| `/dashboard/website/pages/new` | canonical | U / U | Source inventory only. |
| `/dashboard/website/publishing` | canonical | U / U | STAGE source audit. Publishing read gate and existing CMS workspace. Review draft/approval/live separation. |
| `/dashboard/website/review` | canonical | U / U | Source inventory only. |
| `/dashboard/website/settings` | canonical | U / U | Source inventory only. |

## Dashboard (12)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/dashboard` | canonical | U / U | Historical governance evidence. Earlier canonical workspace verification. Current comparative performance and premium grading pending. |
| `/dashboard/dev/sce-icons` | canonical | U / U | Source inventory only. |
| `/dashboard/formulare-freigaben` | canonical | U / U | Source inventory only. |
| `/dashboard/helfereinsaetze` | canonical | U / U | Source inventory only. |
| `/dashboard/logs` | canonical | U / U | Source inventory only. |
| `/dashboard/mein-programm` | canonical | U / U | Source inventory only. |
| `/dashboard/players` | canonical | U / U | Source inventory only. |
| `/dashboard/programm` | canonical | U / U | Source inventory only. |
| `/dashboard/spielbetrieb/anfragen` | canonical | U / U | Source inventory only. |
| `/dashboard/trainer-staff` | canonical | U / U | Source inventory only. |
| `/dashboard/trainers` | canonical | U / U | Source inventory only. |
| `/dashboard/vorfaelle-disziplin` | canonical | U / U | Source inventory only. |

## Remaining authenticated workspaces (36)

| Route | Prior architecture | Baseline / revised | Evidence or next check |
| --- | --- | --- | --- |
| `/dashboard/admin/commercial/billing/settings` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/settings/legal-entities/[entityKey]` | canonical | U / U | Source inventory only. |
| `/dashboard/admin/commercial/billing/settings/legal-entities/new` | canonical | U / U | Source inventory only. |
| `/dashboard/dokumentation` | partial | U / U | Scoped documentation exception. Full state review still pending. |
| `/dashboard/dokumentation/archiv` | partial | U / U | Scoped documentation exception. Full state review still pending. |
| `/dashboard/dokumentation/p/[pageId]` | canonical | U / U | Source inventory only. |
| `/dashboard/dokumentation/p/[pageId]/v/[versionId]` | partial | U / U | Scoped documentation exception. Full state review still pending. |
| `/dashboard/dokumentation/papierkorb` | partial | U / U | Scoped documentation exception. Full state review still pending. |
| `/vereinsleitung` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/club-entwicklung` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/initiativen/[slug]` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/initiativen/[slug]/edit` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/initiativen/new` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/kpis` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/material` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/meetings` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/meetings/[slug]` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/meetings/[slug]/edit` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/meetings/new` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/prozesse` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/prozesse/[slug]` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/prozesse/[slug]/edit` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/prozesse/new` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/sprints/[slug]` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/sprints/[slug]/board` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/sprints/[slug]/rueckblick` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/strategie-und-ziele` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/strategie-und-ziele/strategie/neu` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/strategie-und-ziele/ziele/neu` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/targets/[id]` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/targets/[id]/edit` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/templates` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/templates/[id]` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/templates/[id]/edit` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/templates/new` | canonical | U / U | Source inventory only. |
| `/vereinsleitung/vorhaben-und-umsetzung` | canonical | U / U | Source inventory only. |

## Authenticated redirects excluded from visual scoring

| Alias | Registry target |
| --- | --- |
| `/anliegen` | `/login?callbackUrl=:param` |
| `/dashboard/admin/communications` | `/dashboard/communication/email-sender` |
| `/dashboard/admin/users/new` | `/dashboard/admin/people-access/new` |
| `/dashboard/admin/users` | `/dashboard/admin/people-access` |
| `/dashboard/anliegen-meldungen` | `dynamic` |
| `/dashboard/finance/income_statement` | `/dashboard/finance/reports` |
| `/dashboard/planner` | `/dashboard/planner/week` |
| `/dashboard/registrations/archiv` | `/tenant/:param/cockpit/registrations/archiv` |
| `/dashboard/registrations` | `/tenant/:param/cockpit/registrations` |
| `/dashboard/registrations/warteliste` | `/tenant/:param/cockpit/registrations/warteliste` |
| `/dashboard/target-groups/[id]` | `/dashboard/communication/zielgruppen/:param` |
| `/dashboard/target-groups/new` | `/dashboard/communication/zielgruppen/new` |
| `/dashboard/target-groups` | `/dashboard/communication/zielgruppen` |
| `/dashboard/teams/new` | `/dashboard/teams/register` |
| `/dashboard/veranstaltungen/[eventId]` | `dynamic` |
| `/dashboard/website/news/[id]` | `/dashboard/website/news/:param/edit` |
| `/vereinsleitung/finanzen` | `dynamic` |
| `/vereinsleitung/finanzen/rechnungen` | `/dashboard/finance/invoices` |
| `/vereinsleitung/initiativen/backlog` | `dynamic` |
| `/vereinsleitung/initiativen` | `dynamic` |
| `/vereinsleitung/sprints` | `dynamic` |
| `/vereinsleitung/strategie` | `dynamic` |
| `/vereinsleitung/targets/new` | `dynamic` |
| `/vereinsleitung/targets` | `dynamic` |
| `/vereinsleitung/vorhaben` | `dynamic` |

## Release and evidence · 21:45 CET

The three Sponsoring candidates remain draft. The exact #1115 preview at `f9df28e0` restored sponsor detail navigation with its schema-lag fallback. A read-only comparison on the repository-documented STAGE endpoint found both channel columns absent and exactly one migration in the candidate and absent on STAGE, `20261223175500_sponsor_channel_visibility`. The 25 historical migration names absent from the checkout were recorded as pre-existing drift. No failed unfinished migration was returned. The additive SQL passed against synthetic data in local PGlite. The repository's guarded runner calls the tenant Club Admin and Finance permission reconciliation services in write mode after deploying migrations. The write-mode runner's current role discovery and catalog predicates were rechecked on STAGE in a read-only transaction. All five Finance catalog entries already exist. There are 80 missing assignments across 20 affected Club Admin roles. The routine would change access, so the guarded run and the release remain pending. The remaining release gates include migrated signed-in workflow, reader/manager/admin and tenant checks, measured performance, STAGE build verification and same-revision promotion. External sponsor email is a separate draft slice.

### Draft checkpoints

| Change | CI/preview and bounded evidence |
| --- | --- |
| [Sponsoring #1113](https://github.com/Clipse078/sportclubevo-webapp/pull/1113), [#1114](https://github.com/Clipse078/sportclubevo-webapp/pull/1114), [#1115](https://github.com/Clipse078/sportclubevo-webapp/pull/1115) | Checked heads `2e60fa12`, `227a32ea` and `f9df28e0`. Green CI and signed-in fallback read. Full publication and role acceptance awaits migration. |
| [Communication #1116](https://github.com/Clipse078/sportclubevo-webapp/pull/1116) | `8ed7eb68` passed all four workflows. Tested reply recipient confirmation, tenant and context attachment scope, immutable retry and a read-only delivery status check. [Exact preview](https://sportclubevo-webapp-stage-jrvfz64vg-mds-projects-462da62c.vercel.app) built. Signed-in inbox, verified inbound association and reload recovery remain open. |
| [People and Teams #1117](https://github.com/Clipse078/sportclubevo-webapp/pull/1117) | `9839447a` passed all four workflows. Reviewed synthetic 320/1180 screenshots from an eight-width fixture. Full global styles and authorized live role comparison remain open. |
| [Warteliste #1118](https://github.com/Clipse078/sportclubevo-webapp/pull/1118) | `869145a9` passed all four workflows. Reproduced off-screen focus with 65 fake applicants and verified corrected results pagination. |
| [Membership #1119](https://github.com/Clipse078/sportclubevo-webapp/pull/1119) | `c53a668c` passed all four workflows. Bounded results, preferred-name lookup, Swiss dates and dense-list responsive fixtures. |
| [Finance #1120](https://github.com/Clipse078/sportclubevo-webapp/pull/1120) | `5961c10c` adds the DOM scrolling fallback following the earlier design workflow failure. All three triggered workflows passed and the revised preview is ready. Tests cover the existing filtered and selected keys. |
| [Roles #1121](https://github.com/Clipse078/sportclubevo-webapp/pull/1121) | `37466fb7` passed all four workflows. Tests verify the tenant and active assignment count, dates and keyboard interaction with responsive synthetic records. |
| [Tasks #1122](https://github.com/Clipse078/sportclubevo-webapp/pull/1122) | `9f9f86d2` passed local Chromium at 320–5120 px with a native link fixture. Hosted router, reader/manager UAT, and exact candidate CI remain open at this checkpoint. |

Continue with signed-in comparison and missing state coverage for these drafts. Prioritize sponsor release gates and the shared inbound mail boundary first. Tasks management has scoped Chromium evidence. Planning/events, publishing and dashboard work have source-level evidence only. Keep broad support and remaining pages in inventory until they get their own route and role evidence.

### Shared inbox refresh recovery · 23 December, 22:00 CET

The draft for `/dashboard/communication/inbox` remembers only the conversation and request identifiers in the current browser tab, scoped to the signed-in account and tenant. Reopening that thread can check the status through the existing guarded operation. The original draft and recipients, signature and attachment details stay in memory and disappear on refresh. An uncertain restored request can only be checked. The attachment, dispatch and server authorization contracts are unchanged. A focused Chromium case covers a simulated send interruption, reopening, account/tenant isolation, no retry from restored metadata, and eventual confirmation. Check exact CI, signed-in interaction and production-grade reconciliation before rollout. Preserve the current release gate on Sponsoring.


- **Inbox priority follow-up:** `34a4a7b0` all four workflows green, exact preview READY, application login prevented signed-in inbox check. Michael confirmed the record-context message-first interaction, including external email replies in the same timeline, as a whole-club requirement. Isolated candidate legacy IMAP scope/cursor fixes verified with stubbed services; full CI and signed-in checks pending. No production release or send. Full inbound matching/compose remains unverified. See communication audit.

- Owner refinement: order sponsor sections and jump links as Stammdaten → Kontakte & Verträge → Engagements & Rechnungen (where authorized) → Interne Kommentare → Kommunikation. External record-context history now follows internal comments, with message-first labels while still explicitly read-only. Source-order unique-anchor assertions passed; exact CI and signed-in visual review pending. No send enablement. Use this ordering as a default where both surfaces exist; others may adapt to purpose while preserving the distinction.
