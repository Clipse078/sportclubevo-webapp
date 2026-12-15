# SCE creation review inventory

15 December 2026 · [Creation standard](SCE-CREATION.md) · source d701a0a40

Use these as review candidates. Multiple links may reach the same form. Preserve deep links and confirm the parent, permissions, save and cancel behaviour before marking a flow complete. Include mobile, desktop and ultrawide evidence.

## Dedicated new and neu routes

Check redirects as well as direct editors. The route list covers signed-in pages under app/(admin).

- [ ] [/dashboard/admin/commercial/billing/contracts/new](../../app/%28admin%29/dashboard/admin/commercial/billing/contracts/new/page.tsx)
- [ ] [/dashboard/admin/commercial/billing/customers/new](../../app/%28admin%29/dashboard/admin/commercial/billing/customers/new/page.tsx)
- [ ] [/dashboard/admin/commercial/billing/invoices/new](../../app/%28admin%29/dashboard/admin/commercial/billing/invoices/new/page.tsx)
- [ ] [/dashboard/admin/commercial/billing/settings/legal-entities/new](../../app/%28admin%29/dashboard/admin/commercial/billing/settings/legal-entities/new/page.tsx)
- [ ] [/dashboard/admin/people-access/new](../../app/%28admin%29/dashboard/admin/people-access/new/page.tsx)
- [ ] [/dashboard/admin/tenants/new](../../app/%28admin%29/dashboard/admin/tenants/new/page.tsx)
- [ ] [/dashboard/admin/users/new](../../app/%28admin%29/dashboard/admin/users/new/page.tsx) · redirect present
- [ ] [/dashboard/administration/roles/new](../../app/%28admin%29/dashboard/administration/roles/new/page.tsx)
- [ ] [/dashboard/aufgaben/anforderungen/neu](../../app/%28admin%29/dashboard/aufgaben/anforderungen/neu/page.tsx) · redirect present
- [ ] [/dashboard/aufgaben/neu](../../app/%28admin%29/dashboard/aufgaben/neu/page.tsx)
- [ ] [/dashboard/aufgaben/serien/neu](../../app/%28admin%29/dashboard/aufgaben/serien/neu/page.tsx)
- [ ] [/dashboard/communication/inbox/new](../../app/%28admin%29/dashboard/communication/inbox/new/page.tsx)
- [ ] [/dashboard/communication/kampagnen/new](../../app/%28admin%29/dashboard/communication/kampagnen/new/page.tsx)
- [ ] [/dashboard/communication/mitteilungen/new](../../app/%28admin%29/dashboard/communication/mitteilungen/new/page.tsx)
- [ ] [/dashboard/communication/vorlagen/new](../../app/%28admin%29/dashboard/communication/vorlagen/new/page.tsx) · redirect present
- [ ] [/dashboard/communication/zielgruppen/new](../../app/%28admin%29/dashboard/communication/zielgruppen/new/page.tsx)
- [ ] [/dashboard/events/matches/new](../../app/%28admin%29/dashboard/events/matches/new/page.tsx)
- [ ] [/dashboard/events/other/new](../../app/%28admin%29/dashboard/events/other/new/page.tsx)
- [ ] [/dashboard/events/tournaments/new](../../app/%28admin%29/dashboard/events/tournaments/new/page.tsx)
- [ ] [/dashboard/events/trainings/new](../../app/%28admin%29/dashboard/events/trainings/new/page.tsx)
- [ ] [/dashboard/matchcenter/new](../../app/%28admin%29/dashboard/matchcenter/new/page.tsx)
- [ ] [/dashboard/org-units/new](../../app/%28admin%29/dashboard/org-units/new/page.tsx)
- [ ] [/dashboard/persons/new](../../app/%28admin%29/dashboard/persons/new/page.tsx)
- [ ] [/dashboard/planner/new](../../app/%28admin%29/dashboard/planner/new/page.tsx)
- [ ] [/dashboard/sponsoring/new](../../app/%28admin%29/dashboard/sponsoring/new/page.tsx) · redirect present
- [ ] [/dashboard/target-groups/new](../../app/%28admin%29/dashboard/target-groups/new/page.tsx) · redirect present
- [ ] [/dashboard/teams/new](../../app/%28admin%29/dashboard/teams/new/page.tsx) · redirect present
- [ ] [/dashboard/tournamentcenter/new](../../app/%28admin%29/dashboard/tournamentcenter/new/page.tsx)
- [ ] [/dashboard/training/new](../../app/%28admin%29/dashboard/training/new/page.tsx)
- [ ] [/dashboard/users/new](../../app/%28admin%29/dashboard/users/new/page.tsx) · redirect present
- [ ] [/dashboard/veranstaltungen/new](../../app/%28admin%29/dashboard/veranstaltungen/new/page.tsx)
- [ ] [/dashboard/vereine/[clubId]/teams/new](../../app/%28admin%29/dashboard/vereine/%5BclubId%5D/teams/new/page.tsx)
- [ ] [/dashboard/vereine/new](../../app/%28admin%29/dashboard/vereine/new/page.tsx)
- [ ] [/dashboard/website/components/new](../../app/%28admin%29/dashboard/website/components/new/page.tsx)
- [ ] [/dashboard/website/news/new](../../app/%28admin%29/dashboard/website/news/new/page.tsx)
- [ ] [/dashboard/website/pages/new](../../app/%28admin%29/dashboard/website/pages/new/page.tsx)
- [ ] [/vereinsleitung/initiativen/new](../../app/%28admin%29/vereinsleitung/initiativen/new/page.tsx) · redirect present
- [ ] [/vereinsleitung/meetings/new](../../app/%28admin%29/vereinsleitung/meetings/new/page.tsx) · redirect present
- [ ] [/vereinsleitung/prozesse/new](../../app/%28admin%29/vereinsleitung/prozesse/new/page.tsx) · redirect present
- [ ] [/vereinsleitung/strategie-und-ziele/strategie/neu](../../app/%28admin%29/vereinsleitung/strategie-und-ziele/strategie/neu/page.tsx) · redirect present
- [ ] [/vereinsleitung/strategie-und-ziele/ziele/neu](../../app/%28admin%29/vereinsleitung/strategie-und-ziele/ziele/neu/page.tsx) · redirect present
- [ ] [/vereinsleitung/targets/new](../../app/%28admin%29/vereinsleitung/targets/new/page.tsx) · redirect present
- [ ] [/vereinsleitung/templates/new](../../app/%28admin%29/vereinsleitung/templates/new/page.tsx) · redirect present

## Named creation components

This pass covers named Create forms, dialogs, panels, drawers and NewForm components under components/admin. Check inline triggers, global shortcuts, activity composers and empty states separately. A panel marker indicates layout adoption only.

- [ ] [aufgaben/AufgabenQuickCreateDialog](../../components/admin/aufgaben/AufgabenQuickCreateDialog.tsx)
- [ ] [aufgaben/MeineAufgabenQuickCreateDialog](../../components/admin/aufgaben/MeineAufgabenQuickCreateDialog.tsx)
- [ ] [aufgaben/RequirementCreateForm](../../components/admin/aufgaben/RequirementCreateForm.tsx)
- [ ] [aufgaben/RequirementQuickCreateDialog](../../components/admin/aufgaben/RequirementQuickCreateDialog.tsx)
- [ ] [aufgaben/contextual/ContextualTaskCreateDialog](../../components/admin/aufgaben/contextual/ContextualTaskCreateDialog.tsx)
- [ ] [club-development/VereinsentwicklungFullPageCreatePanel](../../components/admin/club-development/VereinsentwicklungFullPageCreatePanel.tsx)
- [ ] [competitions/CompetitionCreateDialog](../../components/admin/competitions/CompetitionCreateDialog.tsx)
- [ ] [events/MatchEventCreateForm](../../components/admin/events/MatchEventCreateForm.tsx)
- [ ] [events/OtherEventCreateForm](../../components/admin/events/OtherEventCreateForm.tsx)
- [ ] [events/TournamentEventCreateForm](../../components/admin/events/TournamentEventCreateForm.tsx)
- [ ] [events/TrainingEventCreateForm](../../components/admin/events/TrainingEventCreateForm.tsx)
- [ ] [facilities/CreateFacilityComposerDialog](../../components/admin/facilities/CreateFacilityComposerDialog.tsx)
- [ ] [initiatives/CreateInitiativeComposerDialog](../../components/admin/initiatives/CreateInitiativeComposerDialog.tsx)
- [ ] [matchcenter/MatchCreateForm](../../components/admin/matchcenter/MatchCreateForm.tsx)
- [ ] [planner/PlannerEntryCreateForm](../../components/admin/planner/PlannerEntryCreateForm.tsx)
- [ ] [planner/WeekplannerPlanCreateDialog](../../components/admin/planner/WeekplannerPlanCreateDialog.tsx)
- [ ] [roles/CreateTenantRoleComposerDialog](../../components/admin/roles/CreateTenantRoleComposerDialog.tsx) · shared panel
- [ ] [roles/CreateTenantRoleForm](../../components/admin/roles/CreateTenantRoleForm.tsx)
- [ ] [seasons/CreateSeasonComposerDialog](../../components/admin/seasons/CreateSeasonComposerDialog.tsx)
- [ ] [seasons/CreateSeasonForm](../../components/admin/seasons/CreateSeasonForm.tsx)
- [ ] [sponsoring/SponsorOrganisationCreateForm](../../components/admin/sponsoring/SponsorOrganisationCreateForm.tsx)
- [ ] [targets/CreateTargetComposerDialog](../../components/admin/targets/CreateTargetComposerDialog.tsx)
- [ ] [teams/TeamCreateForm](../../components/admin/teams/TeamCreateForm.tsx)
- [ ] [tournamentcenter/TournamentCreateForm](../../components/admin/tournamentcenter/TournamentCreateForm.tsx)
- [ ] [training/TrainingCreateForm](../../components/admin/training/TrainingCreateForm.tsx)
- [ ] [training/TrainingSeriesCreateForm](../../components/admin/training/TrainingSeriesCreateForm.tsx)
- [ ] [veranstaltungen/VeranstaltungCreateForm](../../components/admin/veranstaltungen/VeranstaltungCreateForm.tsx)
- [ ] [workspace/CreateRootFolderDialog](../../components/admin/workspace/CreateRootFolderDialog.tsx)
- [ ] [workspace/CreateSubfolderForm](../../components/admin/workspace/CreateSubfolderForm.tsx)
- [ ] [workspace/CreateWorkspaceFolderDialog](../../components/admin/workspace/CreateWorkspaceFolderDialog.tsx)
- [ ] [workspace/inspector/WorkspaceDocumentRequirementCreateDialog](../../components/admin/workspace/inspector/WorkspaceDocumentRequirementCreateDialog.tsx)
