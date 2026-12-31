export const PERMISSIONS = {
  USERS_VIEW: "users.view",
  USERS_MANAGE: "users.manage",
  USERS_IMPERSONATE: "users.impersonate",
  /** TENANT — Club Admin may view the product as another member of the same club. */
  USERS_IMPERSONATE_TENANT: "users.impersonate_tenant",
  USERS_INVITE: "users.invite",
  USERS_MANAGE_MEMBERSHIPS: "users.manage_memberships",

  SEASONS_VIEW: "seasons.view",
  SEASONS_MANAGE: "seasons.manage",
  // ADMIN-DELETE-SEASON-01: canonical permanent-deletion permission. Deliberately
  // separate from SEASONS_MANAGE — holding "manage" (create/edit) must never
  // implicitly grant permanent deletion. Follows the "<module>.delete" convention
  // established by TEAMS_DELETE (ADMIN-DELETE-01A) and extended by ADMIN-DELETE-02A.
  SEASONS_DELETE: "seasons.delete",

  TEAMS_VIEW: "teams.view",
  /** Explicit own active team-season budget projection; never organisation finance access. */
  TEAMS_BUDGET_VIEW: "teams.budget.view",
  TEAMS_MANAGE: "teams.manage",
  // ADMIN-DELETE-01A: canonical permanent-deletion permission. Deliberately
  // separate from TEAMS_MANAGE — holding "manage" (create/edit/archive) must
  // never implicitly grant permanent deletion. Module-scoped delete
  // permissions follow this "<module>.delete" naming convention as
  // permanent-deletion support is extended to other modules.
  TEAMS_DELETE: "teams.delete",

  COMPETITIONS_VIEW: "competitions.view",
  COMPETITIONS_MANAGE: "competitions.manage",
  // ADMIN-HARD-DELETE-UI-UPLIFT: canonical permanent-deletion permission for Competitions.
  // Deliberately separate from COMPETITIONS_MANAGE — archive/edit access must never imply
  // permanent deletion. Follows the "<module>.delete" convention.
  COMPETITIONS_DELETE: "competitions.delete",

  // Consent authority is independent of general member/contact management.
  CONSENT_LINK_ISSUE: "consent.link.issue",
  CONSENT_TEMPLATE_APPROVE: "consent.template.approve",
  CONSENT_DECISION_RECORD: "consent.decision.record",
  CONSENT_EVIDENCE_VERIFY: "consent.evidence.verify",
  CONSENT_MEDIA_VIEW: "consent.media.view",
  CONSENT_AUDIT_VIEW: "consent.audit.view",

  PEOPLE_VIEW: "people.view",
  PEOPLE_MANAGE: "people.manage",
  // PERSONS-01: canonical permanent-deletion permission for Person master
  // data. Deliberately separate from PEOPLE_MANAGE — create/edit/archive
  // access must never implicitly grant permanent deletion. Follows the
  // "<module>.delete" convention established by TEAMS_DELETE (ADMIN-DELETE-01A).
  PEOPLE_DELETE: "people.delete",

  // PERSON-UX-03: Granular Person-domain permissions.
  // Sensitive domains require explicit authorization — people.view alone does
  // NOT imply any of the following. Each is independently assignable by a
  // Club Admin through the role-management UI (all are grantableByAdmin=true,
  // scope=TENANT). No named role receives these automatically; assignment is
  // always via configurable RolePermission rows.
  //
  // Canonical domain-to-permission mapping (reused by AUDIT-01):
  //   Development / assessments → PEOPLE_DEVELOPMENT_VIEW / _MANAGE
  //   Assessments sub-type      → PEOPLE_ASSESSMENTS_VIEW / _MANAGE
  //   Health / medical          → PEOPLE_HEALTH_VIEW / _MANAGE
  //   Finance                   → PEOPLE_FINANCE_VIEW / _MANAGE
  //   Private documents         → PEOPLE_PRIVATE_DOCUMENTS_VIEW / _MANAGE
  //   Audit history             → PEOPLE_AUDIT_VIEW
  PEOPLE_DEVELOPMENT_VIEW: "people.development.view",
  PEOPLE_DEVELOPMENT_MANAGE: "people.development.manage",
  PEOPLE_ASSESSMENTS_VIEW: "people.assessments.view",
  PEOPLE_ASSESSMENTS_MANAGE: "people.assessments.manage",
  PEOPLE_HEALTH_VIEW: "people.health.view",
  PEOPLE_HEALTH_MANAGE: "people.health.manage",
  PEOPLE_FINANCE_VIEW: "people.finance.view",
  PEOPLE_FINANCE_MANAGE: "people.finance.manage",
  PEOPLE_PRIVATE_DOCUMENTS_VIEW: "people.private_documents.view",
  PEOPLE_PRIVATE_DOCUMENTS_MANAGE: "people.private_documents.manage",
  PEOPLE_AUDIT_VIEW: "people.audit.view",

  // PERSON-UX-10: Guardian relationships and emergency contacts.
  // These cover privacy-sensitive operational contact data:
  //   - GuardianRelationship (Person↔Person links)
  //   - PersonEmergencyContact (standalone contact records)
  // VIEW alone grants read; MANAGE covers create/update/delete.
  // Both are grantableByAdmin=true, scope=TENANT — club admins
  // receive them automatically via the RPERM-04 seeding policy.
  PEOPLE_CONTACT_VIEW: "people.contact.view",
  PEOPLE_CONTACT_MANAGE: "people.contact.manage",

  EVENTS_VIEW: "events.view",
  EVENTS_MANAGE: "events.manage",
  EVENTS_IMPORT: "events.import",
  EVENTS_PUBLISH_WEBSITE: "events.publish_website",
  EVENTS_PUBLISH_INFOBOARD: "events.publish_infoboard",
  // CLUB-EVENTS-01-C1: canonical permanent-deletion permission for tenant-managed
  // Veranstaltungen (EventType.OTHER). Deliberately separate from EVENTS_MANAGE —
  // create/edit/archive/restore access must never implicitly grant permanent
  // deletion. Follows the "<module>.delete" convention established by
  // TEAMS_DELETE (ADMIN-DELETE-01A) and extended through ADMIN-DELETE-02A.
  EVENTS_DELETE: "events.delete",
  /** SCE-ACTIVITY-CREATE-01C — approve Club Event submissions (independent from create). */
  ACTIVITIES_CLUB_EVENT_APPROVE: "activities.club_event.approve",
  /** SCE-ACTIVITY-CREATE-01D — approve Training submissions (independent from create). */
  ACTIVITIES_TRAINING_APPROVE: "activities.training.approve",
  ACTIVITIES_MATCH_APPROVE: "activities.match.approve",
  /** SCE-ACTIVITY-CREATE-01F — approve Tournament submissions (independent from create). */
  ACTIVITIES_TOURNAMENT_APPROVE: "activities.tournament.approve",
  // ADMIN-DELETE-02A: canonical permanent-deletion permissions for the
  // MatchCenter/TournamentCenter modules, following the "<module>.delete"
  // convention established by TEAMS_DELETE (ADMIN-DELETE-01A/01B). Both
  // target the canonical Event model (type=MATCH / type=TOURNAMENT — see
  // prisma/schema.prisma) and are deliberately separate from EVENTS_MANAGE —
  // archive/cancel/edit access must never implicitly grant permanent
  // deletion.
  MATCHES_DELETE: "matches.delete",
  TOURNAMENTS_DELETE: "tournaments.delete",

  FIXTURES_VIEW: "fixtures.view",
  FIXTURES_CREATE: "fixtures.create",
  FIXTURES_EDIT_ALL: "fixtures.edit_all",
  FIXTURES_SUBMIT_FOR_PUBLICATION: "fixtures.submit_for_publication",
  FIXTURES_PUBLISH_WEBSITE: "fixtures.publish_website",
  FIXTURES_PUBLISH_INFOBOARD: "fixtures.publish_infoboard",

  WOCHENPLAN_MANAGE: "wochenplan.manage",
  NEWS_VIEW: "news.view",
  NEWS_MANAGE: "news.manage",
  // ADMIN-HARD-DELETE-UI-UPLIFT: canonical permanent-deletion permission for News articles.
  // Deliberately separate from NEWS_MANAGE — create/edit/archive access must never imply
  // permanent deletion. Follows the "<module>.delete" convention.
  NEWS_DELETE: "news.delete",
  WEBSITE_VIEW: "website.view",
  WEBSITE_MANAGE: "website.manage",
  // ADMIN-HARD-DELETE-UI-UPLIFT: canonical permanent-deletion permission for Website content
  // (pages, nav items, and media assets). Deliberately separate from WEBSITE_MANAGE.
  WEBSITE_DELETE: "website.delete",
  INFOBOARD_VIEW: "infoboard.view",
  INFOBOARD_MANAGE: "infoboard.manage",
  // ADMIN-HARD-DELETE-UI-UPLIFT: canonical permanent-deletion permission for Infoboard records.
  // Deliberately separate from INFOBOARD_MANAGE. Follows the "<module>.delete" convention.
  INFOBOARD_DELETE: "infoboard.delete",
  FUNCTIONS_MANAGE: "functions.manage",

  // Strategic modules — all three now DB-backed via PermissionModule enum
  TARGETS_VIEW: "targets.view",
  TARGETS_MANAGE: "targets.manage",

  MEETINGS_VIEW: "meetings.view",
  MEETINGS_MANAGE: "meetings.manage",

  INITIATIVES_VIEW: "initiatives.view",
  INITIATIVES_MANAGE: "initiatives.manage",

  // AUFGABEN-01 — operational task module (not membership administration).
  TASKS_VIEW: "tasks.view",
  TASKS_CREATE: "tasks.create",
  TASKS_ASSIGN: "tasks.assign",
  /** Tenant-wide task visibility (read-only operational perspective). */
  TASKS_VIEW_ALL: "tasks.view_all",
  TASKS_MANAGE: "tasks.manage",
  /** Permanent deletion of operational Aufgaben — separate from tasks.manage. */
  TASKS_DELETE: "tasks.delete",

  // AUFGABEN-06G1 — individual requirement campaigns (separate from tasks.*).
  REQUIREMENTS_VIEW: "requirements.view",
  REQUIREMENTS_CREATE: "requirements.create",
  REQUIREMENTS_MANAGE: "requirements.manage",
  REQUIREMENTS_VIEW_AGGREGATE: "requirements.view_aggregate",

  TEMPLATES_VIEW: "templates.view",
  TEMPLATES_MANAGE: "templates.manage",

  /** SCE-COMM-02 — organisation-wide Zielgruppen administration (not team trainers by default). */
  COMMUNICATION_ZIELGRUPPEN_VIEW: "communication.zielgruppen.view",
  COMMUNICATION_ZIELGRUPPEN_MANAGE: "communication.zielgruppen.manage",

  /** SCE-COMM-04 — team-scoped programme communication (view/send are separate). */
  COMMUNICATION_TEAM_VIEW: "communication.team.view",
  COMMUNICATION_TEAM_SEND: "communication.team.send",

  /** SCE-COMM-11 — organisation/club-level programme communication. */
  COMMUNICATION_CLUB_VIEW: "communication.club.view",
  COMMUNICATION_CLUB_SEND: "communication.club.send",
  COMMUNICATION_CLUB_ENGAGEMENT_DETAIL: "communication.club.engagement_detail",

  /** SCE-COMM-13 — Sponsor-domain read/select for communication audiences (not send). */
  SPONSORING_VIEW: "sponsoring.view",
  SPONSORING_MANAGE: "sponsoring.manage",

  /** SCE-COMM-15 — Communication Center unified inbox. */
  COMMUNICATION_INBOX_VIEW: "communication.inbox.view",
  COMMUNICATION_INBOX_MANAGE: "communication.inbox.manage",
  COMMUNICATION_INBOX_REPLY: "communication.inbox.reply",
  COMMUNICATION_INBOX_SETTINGS: "communication.inbox.settings",
  /** SCE-COMM-16 — reusable platform communication templates. */
  COMMUNICATION_TEMPLATES_VIEW: "communication.templates.view",
  COMMUNICATION_TEMPLATES_MANAGE: "communication.templates.manage",

  REGISTRATIONS_VIEW: "registrations.view",
  REGISTRATIONS_EDIT: "registrations.edit",
  // ADMIN-DELETE-03B: canonical permanent-deletion permission for
  // Registrations (Anmeldungen). Deliberately separate from
  // REGISTRATIONS_EDIT — managing/archiving a registration must never
  // implicitly grant permanent deletion. Follows the "<module>.delete"
  // convention established by TEAMS_DELETE (ADMIN-DELETE-01A) and
  // extended through all subsequent ADMIN-DELETE slices.
  REGISTRATIONS_DELETE: "registrations.delete",

  /** SCE-ANLIEGEN-01 — Vereinsbetrieb service desk (reporter portal). */
  MELDUNGEN_SUBMIT: "meldungen.submit",
  /** Internal handling of assigned / delegated cases. */
  MELDUNGEN_HANDLE: "meldungen.handle",
  /** Full internal queue visibility («Alle Meldungen»). */
  MELDUNGEN_VIEW_ALL: "meldungen.view_all",
  /** Routing configuration (not auto-granted to Club Admin on STAGE). */
  MELDUNGEN_MANAGE: "meldungen.manage",

  TENANTS_VIEW: "tenants.view",
  TENANTS_MANAGE: "tenants.manage",

  BILLING_VIEW: "billing.view",
  BILLING_MANAGE: "billing.manage",

  /** SCE-FINANCE-01B — organisation finance (not platform billing). */
  FINANCE_VIEW: "finance.view",
  FINANCE_BUDGET_VIEW: "finance.budget.view",
  FINANCE_BUDGET_MANAGE: "finance.budget.manage",
  FINANCE_APPROVE: "finance.approve",
  FINANCE_ACTUAL_VIEW: "finance.actual.view",
  FINANCE_ACTUAL_MANAGE: "finance.actual.manage",
  FINANCE_FORECAST_VIEW: "finance.forecast.view",
  FINANCE_FORECAST_MANAGE: "finance.forecast.manage",
  FINANCE_STRUCTURE_MANAGE: "finance.structure.manage",
  FINANCE_ADMIN: "finance.admin",
  /** SCE-FINANCE-06A — publishing & sharing (view ≠ share ≠ publish). */
  FINANCE_PUBLICATION_VIEW: "finance.publication.view",
  FINANCE_REPORTING_SHARE: "finance.reporting.share",
  FINANCE_REPORTING_PUBLISH: "finance.reporting.publish",
  FINANCE_REPORTING_DISTRIBUTE: "finance.reporting.distribute",
  FINANCE_SHARE_MANAGE: "finance.share.manage",
  FINANCE_COMMITMENT_VIEW: "finance.commitment.view",
  FINANCE_COMMITMENT_MANAGE: "finance.commitment.manage",
  FINANCE_COMMITMENT_SUBMIT: "finance.commitment.submit",
  FINANCE_COMMITMENT_APPROVE: "finance.commitment.approve",
  FINANCE_COMMITMENT_POLICY_MANAGE: "finance.commitment.policy.manage",

  ORG_VIEW: "org.view",
  ORG_MANAGE: "org.manage",
  // ADMIN-DELETE-ORG-01: canonical permanent-deletion permission for OrgUnit
  // records. Deliberately separate from ORG_MANAGE — create/edit/archive
  // must never implicitly grant permanent deletion. Follows the "<module>.delete"
  // convention established by TEAMS_DELETE (ADMIN-DELETE-01A).
  ORG_DELETE: "org.delete",

  FACILITIES_VIEW: "facilities.view",
  FACILITIES_MANAGE: "facilities.manage",
  // ADMIN-DELETE-FACILITIES-01: canonical permanent-deletion permission for
  // Facility and FacilityResource records. Deliberately separate from
  // FACILITIES_MANAGE. Follows the "<module>.delete" convention.
  FACILITIES_DELETE: "facilities.delete",

  // ADMIN-DELETE-TENANT-01: SCE Super Admin only. Tenant permanent deletion is
  // the highest-impact operation in the platform. Separate from TENANTS_MANAGE
  // to require explicit, elevated authority. Tenant-local Club Admins do NOT
  // hold this permission — only the platform super_admin role carries it.
  TENANTS_DELETE: "tenants.delete",

  WORKSPACE_VIEW: "workspace.view",
  WORKSPACE_MANAGE: "workspace.manage",
  // ADMIN-DELETE-03A / ADMIN-DELETE-WORKSPACE-01: canonical permanent-deletion
  // permission for Workspace content (documents and folders). Deliberately
  // separate from WORKSPACE_MANAGE — holding "manage" (upload/archive/restore)
  // must never implicitly grant permanent deletion. Follows the
  // "<module>.delete" convention established by TEAMS_DELETE (ADMIN-DELETE-01A)
  // and extended through ADMIN-DELETE-02A/ADMIN-DELETE-SEASON-01.
  WORKSPACE_DELETE: "workspace.delete",
  /** WORKSPACE-08-01 — governance audit read (explicit; not implied by manage). */
  WORKSPACE_AUDIT_VIEW: "workspace.audit.view",
  /** WORKSPACE-08-02 — governance operations (revoke break-glass; not content ACL). */
  WORKSPACE_GOVERNANCE_MANAGE: "workspace.governance.manage",
  /** WORKSPACE-08-02 — explicit exceptional Workspace read access (not manage). */
  WORKSPACE_BREAK_GLASS: "workspace.break_glass",

  /** SCE Tenant Documentation — Confluence-style wiki workspace */
  TENANT_DOCUMENTATION_VIEW: "tenant_documentation.view",
  TENANT_DOCUMENTATION_EDIT: "tenant_documentation.edit",
  TENANT_DOCUMENTATION_PUBLISH: "tenant_documentation.publish",
  TENANT_DOCUMENTATION_MANAGE: "tenant_documentation.manage",

  TRAININGS_VIEW: "trainings.view",
  TRAININGS_MANAGE: "trainings.manage",
  /** SCE-PILOT-03 — Wochenplaner allocation read without TrainingCenter manage. */
  PLANNING_ALLOCATIONS_VIEW: "planning.allocations.view",
  /** SCE-PILOT-03 — pitch/dressing-room overrides without event/series manage. */
  PLANNING_ALLOCATIONS_MANAGE: "planning.allocations.manage",
  // ADMIN-DELETE-02A: canonical permanent-deletion permission, following the
  // "<module>.delete" convention established by TEAMS_DELETE (ADMIN-DELETE-
  // 01A/01B). Deliberately separate from TRAININGS_MANAGE — archive/edit
  // access must never implicitly grant permanent deletion of a
  // TrainingSeries.
  TRAININGS_DELETE: "trainings.delete",

  // RPERM-02: role management permissions — defined here, not yet used in guards
  ROLES_VIEW: "roles.view",
  ROLES_MANAGE: "roles.manage",
  ROLES_ASSIGN: "roles.assign",
  // ADMIN-HARD-DELETE-UI — permanent deletion of non-system tenant roles.
  // Deliberately separate from ROLES_MANAGE — archiving/editing a role must
  // never implicitly grant permanent deletion. Follows the "<module>.delete"
  // convention established by TEAMS_DELETE (ADMIN-DELETE-01A).
  ROLES_DELETE: "roles.delete",

  // ADMIN-HARD-DELETE-UI — permanent deletion of Meetings, Initiatives, and Targets.
  // These are cross-cutting Vereinsleitung entities (no tenant FK). Permanent
  // deletion requires a dedicated permission separate from *.manage so that
  // routine editorial access never implies destructive authority.
  MEETINGS_DELETE: "meetings.delete",
  INITIATIVES_DELETE: "initiatives.delete",
  TARGETS_DELETE: "targets.delete",

  // ADMIN-HARD-DELETE-UI — platform-level global User account deletion.
  // scope=PLATFORM — only the SCE super_admin role carries this permission.
  // Never grantable by club admins. Deliberately separate from USERS_MANAGE.
  USERS_DELETE: "users.delete",
} as const;

export type PermissionKey = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];