import { buildNavigationDomainsFromSections } from "@/lib/nav/app-navigation-domains";
import { describe, expect, it } from "vitest";
import { NAV_SECTIONS, getVisibleNavSections } from "@/lib/nav/nav-config";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { FCA_BOARD_MODULE_MANAGE_KEYS, FCA_BOARD_MODULE_READ_KEYS, missingBoardModuleManageKeys, missingBoardModuleReadKeys } from "@/lib/roles/board-module-access-policy";
import { FCA_VEREINSLEITUNG_CONTRIBUTOR_PILOT_ROLE } from "@/lib/roles/pilot-fc-allschwil-role-definitions";
import { buildRolesAdminTabNavigationConfig } from "@/lib/roles/roles-admin-tab-config";
import { canSeeRoleMemberIdentities } from "@/lib/roles/access";

// Explicit review inventory: update only after documenting the route/API and
// existing-role assessment in docs/roadmap/MODULE-ACCESS-REVIEW.md.
const reviewedDestinations = [
  "admin-branding",
  "admin-facilities",
  "admin-integrations",
  "admin-people-access",
  "admin-roles",
  "admin-seasons",
  "admin-tenant-roles",
  "admin-tenants",
  "administration",
  "anliegen-meldungen",
  "anmeldungen",
  "archiv",
  "aufgaben",
  "club-entwicklung",
  "club-entwicklung-sitzungen",
  "communication",
  "communication-email-sender",
  "communication-kampagnen",
  "communication-mitteilungen",
  "communication-overview",
  "communication-zielgruppen",
  "competitions",
  "dashboard",
  "datenschutz",
  "finanzen",
  "formulare-freigaben",
  "helfereinsaetze",
  "infoboard",
  "infoboard-overview",
  "infoboard-preview",
  "matchcenter",
  "material",
  "mitglieder",
  "mobile-app",
  "organisation",
  "personen",
  "planung",
  "platform-access",
  "platform-clubs",
  "platform-commercial",
  "platform-commercial-billing-contracts",
  "platform-commercial-billing-customers",
  "platform-commercial-billing-invoices",
  "platform-commercial-billing-operations",
  "platform-commercial-billing-overview",
  "platform-commercial-billing-reconciliation",
  "platform-commercial-billing-settings",
  "platform-dashboard",
  "platform-integrations",
  "platform-operations",
  "platform-permissions",
  "platform-roles",
  "platform-users",
  "provider-mapping",
  "registrierungen",
  "sponsoring",
  "teams",
  "tenant-documentation",
  "tournamentcenter",
  "trainer-staff",
  "trainingcenter",
  "veranstaltungen",
  "vereine",
  "vereinsprogramm",
  "vorfaelle-disziplin",
  "warteliste",
  "website",
  "website-blocks",
  "website-components",
  "website-editorial",
  "website-homepage",
  "website-media",
  "website-navigation",
  "website-news",
  "website-overview",
  "website-pages",
  "website-publishing",
  "website-settings",
  "wochenplanner",
  "workspace"
];
const reviewedPermissions = [
  "activities.club_event.approve",
  "activities.match.approve",
  "activities.tournament.approve",
  "activities.training.approve",
  "billing.manage",
  "billing.view",
  "communication.club.engagement_detail",
  "communication.club.send",
  "communication.club.view",
  "communication.inbox.manage",
  "communication.inbox.reply",
  "communication.inbox.settings",
  "communication.inbox.view",
  "communication.team.send",
  "communication.team.view",
  "communication.templates.manage",
  "communication.templates.view",
  "communication.zielgruppen.manage",
  "communication.zielgruppen.view",
  "competitions.delete",
  "competitions.manage",
  "competitions.view",
  "consent.audit.view",
  "consent.decision.record",
  "consent.evidence.verify",
  "consent.link.issue",
  "consent.media.view",
  "consent.template.approve",
  "events.delete",
  "events.import",
  "events.manage",
  "events.publish_infoboard",
  "events.publish_website",
  "events.view",
  "facilities.delete",
  "facilities.manage",
  "facilities.view",
  "finance.actual.manage",
  "finance.actual.view",
  "finance.admin",
  "finance.approve",
  "finance.budget.manage",
  "finance.budget.view",
  "finance.commitment.approve",
  "finance.commitment.manage",
  "finance.commitment.policy.manage",
  "finance.commitment.submit",
  "finance.commitment.view",
  "finance.forecast.manage",
  "finance.forecast.view",
  "finance.publication.view",
  "finance.reporting.distribute",
  "finance.reporting.publish",
  "finance.reporting.share",
  "finance.share.manage",
  "finance.structure.manage",
  "finance.view",
  "fixtures.create",
  "fixtures.edit_all",
  "fixtures.publish_infoboard",
  "fixtures.publish_website",
  "fixtures.submit_for_publication",
  "fixtures.view",
  "functions.manage",
  "infoboard.delete",
  "infoboard.manage",
  "infoboard.view",
  "initiatives.delete",
  "initiatives.manage",
  "initiatives.view",
  "matches.delete",
  "meetings.delete",
  "meetings.manage",
  "meetings.view",
  "meldungen.handle",
  "meldungen.manage",
  "meldungen.submit",
  "meldungen.view_all",
  "news.delete",
  "news.manage",
  "news.view",
  "org.delete",
  "org.manage",
  "org.view",
  "people.assessments.manage",
  "people.assessments.view",
  "people.audit.view",
  "people.contact.manage",
  "people.contact.view",
  "people.delete",
  "people.development.manage",
  "people.development.view",
  "people.finance.manage",
  "people.finance.view",
  "people.health.manage",
  "people.health.view",
  "people.manage",
  "people.private_documents.manage",
  "people.private_documents.view",
  "people.view",
  "planning.allocations.manage",
  "planning.allocations.view",
  "registrations.delete",
  "registrations.edit",
  "registrations.view",
  "requirements.create",
  "requirements.manage",
  "requirements.view",
  "requirements.view_aggregate",
  "roles.assign",
  "roles.delete",
  "roles.manage",
  "roles.view",
  "seasons.delete",
  "seasons.manage",
  "seasons.view",
  "sponsoring.manage",
  "sponsoring.view",
  "targets.delete",
  "targets.manage",
  "targets.view",
  "tasks.assign",
  "tasks.create",
  "tasks.delete",
  "tasks.manage",
  "tasks.view",
  "tasks.view_all",
  "teams.budget.view",
  "teams.delete",
  "teams.manage",
  "teams.view",
  "templates.manage",
  "templates.view",
  "tenant_documentation.edit",
  "tenant_documentation.manage",
  "tenant_documentation.publish",
  "tenant_documentation.view",
  "tenants.delete",
  "tenants.manage",
  "tenants.view",
  "tournaments.delete",
  "trainings.delete",
  "trainings.manage",
  "trainings.view",
  "users.delete",
  "users.impersonate",
  "users.impersonate_tenant",
  "users.invite",
  "users.manage",
  "users.manage_memberships",
  "users.view",
  "website.delete",
  "website.manage",
  "website.view",
  "wochenplan.manage",
  "workspace.audit.view",
  "workspace.break_glass",
  "workspace.delete",
  "workspace.governance.manage",
  "workspace.manage",
  "workspace.view"
];

describe("Module access release review", () => {
  it("requires review of every new navigation destination and permission", () => {
    expect(NAV_SECTIONS.flatMap(section => section.items.flatMap(item => [
      item.key, ...(item.children ?? []).map(child => child.key),
    ])).sort()).toEqual(reviewedDestinations);
    expect([...new Set(Object.values(PERMISSIONS))].sort()).toEqual([...new Set(reviewedPermissions)].sort());
  });

  it("does not automatically grant own-team budget access to the board pilot or generic team-reader navigation", () => {
    expect(FCA_VEREINSLEITUNG_CONTRIBUTOR_PILOT_ROLE.permissionKeys).not.toContain(PERMISSIONS.TEAMS_BUDGET_VIEW);
    expect(FCA_BOARD_MODULE_READ_KEYS).not.toContain(PERMISSIONS.TEAMS_BUDGET_VIEW);
    expect(getVisibleNavSections([PERMISSIONS.TEAMS_BUDGET_VIEW]).flatMap(section=>section.items)).toEqual(getVisibleNavSections([]).flatMap(section=>section.items));
  });

  it("exposes board read modules without enabling privileged administration", () => {
    const sections = getVisibleNavSections([...FCA_BOARD_MODULE_READ_KEYS, PERMISSIONS.TEAMS_VIEW]);
    const items = sections.flatMap(section => section.items);
    const admin = items.find(item => item.key === "administration");
    expect(admin?.href).toBe("/dashboard/administration/roles");
    expect(admin?.children?.map(child => child.key)).toEqual(["admin-tenant-roles", "admin-seasons", "admin-facilities", "admin-people-access"]);
    for (const key of ["sponsoring", "provider-mapping", "vereine", "competitions"]) {
      expect(items.some(item => item.key === key)).toBe(true);
    }
    expect(items.some(item => item.key === "communication-email-sender")).toBe(false);
    expect(FCA_BOARD_MODULE_READ_KEYS.every(key => key.endsWith(".view"))).toBe(true);
    expect(missingBoardModuleReadKeys(FCA_BOARD_MODULE_READ_KEYS)).toEqual([]);
    expect(missingBoardModuleReadKeys([PERMISSIONS.SPONSORING_VIEW])).not.toContain(PERMISSIONS.SPONSORING_VIEW);
  });

  it("exposes sponsoring to sponsor readers and managers independently", () => {
    for (const key of [PERMISSIONS.SPONSORING_VIEW, PERMISSIONS.SPONSORING_MANAGE]) {
      const items = getVisibleNavSections([key]).flatMap(s => s.items);
      expect(items.some(item => item.key === "sponsoring")).toBe(true);
      expect(items.some(item => item.key === "administration")).toBe(false);
    }
    expect(getVisibleNavSections([PERMISSIONS.USERS_VIEW]).flatMap(s => s.items).some(item => item.key === "sponsoring")).toBe(false);
  });

  it("places Sponsoring under the visible Verein header group for board members", () => {
    const boardKeys = FCA_VEREINSLEITUNG_CONTRIBUTOR_PILOT_ROLE.permissionKeys;
    const club = buildNavigationDomainsFromSections(getVisibleNavSections([...boardKeys])).find(d => d.id === "club");
    const sponsor = club?.destinations.find(d => d.key === "sponsoring");
    expect(sponsor?.href).toBe("/dashboard/sponsoring");
    expect(sponsor?.canonicalL2Group).toBe("Sponsoring");
    expect(club?.l2GroupMetadata?.find(g => g.id === "sponsoring")?.headerVisible).toBe(true);
    const unauthorized = buildNavigationDomainsFromSections(getVisibleNavSections([PERMISSIONS.USERS_VIEW]));
    expect(unauthorized.flatMap(d => d.destinations).some(d => d.key === "sponsoring")).toBe(false);
  });

  it("retains the new invite preset without sending, deletion, or membership administration", () => {
    const keys = FCA_VEREINSLEITUNG_CONTRIBUTOR_PILOT_ROLE.permissionKeys;
    expect(FCA_BOARD_MODULE_READ_KEYS.every(key => keys.includes(key))).toBe(true);
    expect(keys).not.toContain(PERMISSIONS.USERS_MANAGE_MEMBERSHIPS);
    expect(keys).not.toContain(PERMISSIONS.COMMUNICATION_CLUB_SEND);
    expect(keys).toContain(PERMISSIONS.SPONSORING_MANAGE);
    expect(FCA_BOARD_MODULE_MANAGE_KEYS).toEqual([PERMISSIONS.SPONSORING_MANAGE]);
    expect(missingBoardModuleManageKeys(FCA_BOARD_MODULE_READ_KEYS)).toEqual([PERMISSIONS.SPONSORING_MANAGE]);
    expect(missingBoardModuleManageKeys(keys)).toEqual([]);
    expect(keys).not.toContain(PERMISSIONS.ROLES_MANAGE);
    expect(keys).not.toContain(PERMISSIONS.USERS_MANAGE);
    expect(keys).not.toContain(PERMISSIONS.ROLES_DELETE);
  });

  it("does not expose account identities through role view alone", () => {
    expect(canSeeRoleMemberIdentities([PERMISSIONS.ROLES_VIEW])).toBe(false);
    expect(canSeeRoleMemberIdentities([PERMISSIONS.ROLES_VIEW, PERMISSIONS.USERS_VIEW])).toBe(true);
    expect(canSeeRoleMemberIdentities([PERMISSIONS.ROLES_MANAGE])).toBe(true);
    expect(canSeeRoleMemberIdentities([PERMISSIONS.ROLES_ASSIGN])).toBe(true);
  });

  it("hides the mutation-only assignment tab from read-only users", () => {
    expect(buildRolesAdminTabNavigationConfig(false).tabs.find(tab => tab.key === "assignments")?.visible).toBe(false);
  });
});
