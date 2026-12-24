/**
 * Single source of truth for navigation, module definitions, and permission mapping.
 *
 * All other nav/module files derive from this config.
 * Do not hardcode routes, permissions, or module descriptions elsewhere.
 */

import { COMMUNICATION_HUB_ROUTE_PERMISSIONS } from "@/lib/communication/hub-access";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import {
  INFOBOARD_READ_PERMISSIONS,
  NEWS_READ_PERMISSIONS,
  PUBLISHING_READ_PERMISSIONS,
  WEBSITE_READ_PERMISSIONS,
} from "@/lib/permissions/content-view-permissions";
import { PLANNING_ALLOCATIONS_VIEW_PERMISSIONS } from "@/lib/permissions/planning-allocation-permissions";
import {
  VEREINSLEITUNG_DEMO_PERMISSIONS,
  VEREINSLEITUNG_STRATEGIC_VIEW_PERMISSIONS,
} from "@/lib/nav/vereinsleitung-access";
import type { WorkspaceContext } from "@/lib/workspace/workspace-context";
import { TENANT_DOCUMENTATION_HUB_ROUTE_PERMISSIONS } from "@/lib/tenant-documentation/tenant-documentation-route-permissions";

// ── Types ────────────────────────────────────────────────────────────────────

export type NavContext = WorkspaceContext;

export type NavItemChild = {
  key: string;
  label: string;
  href: string;
  permissionKeys?: PermissionKey[];
  /** SCE-CD-01R1: requires Role.canAccessVereinsleitung in addition to permissions. */
  requiresVereinsleitungMembership?: boolean;
  /** Shell workspace visibility; defaults to club-only. */
  navContexts?: NavContext[];
  /** Visual grouping in sidebar (primary workflow vs admin). */
  navSection?: "primary" | "admin";
  /** When true, only highlight on exact pathname match (e.g. billing overview). */
  matchExact?: boolean;
  /** Distinct label for nav icon registry when `label` duplicates another nav item. */
  navIconLabel?: string;
};

export type NavCapabilityContext = {
  /** AUFGABEN-05-UI: participation/self/guardian domain without tasks.view */
  personalActionsModule?: boolean;
  /** SCE-CD-01R1: assigned role with Role.canAccessVereinsleitung */
  vereinsleitungWorkspace?: boolean;
};

export type NavItem = {
  key: string;
  label: string;
  href: string;
  permissionKeys?: PermissionKey[];
  /** SCE-CD-01R1: requires Role.canAccessVereinsleitung in addition to permissions. */
  requiresVereinsleitungMembership?: boolean;
  /** When true, item is also visible when {@link NavCapabilityContext.personalActionsModule}. */
  personalActionsNavFallback?: boolean;
  /** Shell workspace visibility; defaults to club-only. */
  navContexts?: NavContext[];
  /** Whether the active season query param should propagate to this href. */
  carrySeason?: boolean;
  /** Sub-items rendered as indented children in the sidebar. */
  children?: NavItemChild[];
};

export type NavSection = {
  /**
   * Label shown as a sidebar section divider.
   * Undefined = no divider (top-level item such as Dashboard).
   */
  sectionLabel?: string;
  items: NavItem[];
};

export type ModuleDefinition = {
  key: string;
  label: string;
  description: string;
  href: string;
  permissionKeys?: PermissionKey[];
  carrySeason?: boolean;
};

// ── Navigation sections ───────────────────────────────────────────────────────
//
// PLATFORM-UX-01: Final sidebar order with conceptual grouping communicated
// only through restrained section separators (no visible section headings).
// Section labels are sr-only for assistive technology.
//
// Order: Dashboard · Planung · Organisation · Mitglieder · Anmeldungen ·
// Aufgaben · Helfereinsätze · Kommunikation | Website · Infoboard |
// … · Dokumente (Club L1) · Formulare & Freigaben · … |
// Trainer & Staff · Meetings · Club Entwicklung · Material · Finanzen · Sponsoring |
// Formulare & Freigaben · Vorfälle & Disziplin | Administration

export const NAV_SECTIONS: NavSection[] = [
  // ── Platform workspace (sr-only: Platform) ─────────────────────────────────
  {
    sectionLabel: "Platform",
    items: [
      {
        key: "platform-dashboard",
        label: "Platform Dashboard",
        href: "/dashboard/platform",
        navContexts: ["platform"],
      },
      {
        key: "platform-clubs",
        label: "Clubs",
        href: "/dashboard/admin/tenants",
        permissionKeys: [PERMISSIONS.TENANTS_VIEW, PERMISSIONS.TENANTS_MANAGE],
        navContexts: ["platform"],
      },
      {
        key: "platform-commercial",
        label: "Commercial",
        href: "/dashboard/admin/commercial/billing",
        permissionKeys: [PERMISSIONS.BILLING_VIEW],
        navContexts: ["platform"],
        children: [
          {
            key: "platform-commercial-billing-overview",
            label: "Übersicht",
            navIconLabel: "Commercial Billing Übersicht",
            href: "/dashboard/admin/commercial/billing",
            permissionKeys: [PERMISSIONS.BILLING_VIEW],
            navContexts: ["platform"],
            navSection: "primary",
            matchExact: true,
          },
          {
            key: "platform-commercial-billing-customers",
            label: "Kunden",
            navIconLabel: "Commercial Billing Kunden",
            href: "/dashboard/admin/commercial/billing/customers",
            permissionKeys: [PERMISSIONS.BILLING_VIEW],
            navContexts: ["platform"],
            navSection: "primary",
          },
          {
            key: "platform-commercial-billing-contracts",
            label: "Verträge",
            navIconLabel: "Commercial Billing Verträge",
            href: "/dashboard/admin/commercial/billing/contracts",
            permissionKeys: [PERMISSIONS.BILLING_VIEW],
            navContexts: ["platform"],
            navSection: "primary",
          },
          {
            key: "platform-commercial-billing-invoices",
            label: "Rechnungen",
            navIconLabel: "Commercial Billing Rechnungen",
            href: "/dashboard/admin/commercial/billing/invoices",
            permissionKeys: [PERMISSIONS.BILLING_VIEW],
            navContexts: ["platform"],
            navSection: "primary",
          },
          {
            key: "platform-commercial-billing-reconciliation",
            label: "Bankabgleich",
            navIconLabel: "Commercial Billing Bankabgleich",
            href: "/dashboard/admin/commercial/billing/reconciliation",
            permissionKeys: [PERMISSIONS.BILLING_VIEW],
            navContexts: ["platform"],
            navSection: "primary",
          },
          {
            key: "platform-commercial-billing-settings",
            label: "Einstellungen",
            navIconLabel: "Commercial Billing Einstellungen",
            href: "/dashboard/admin/commercial/billing/settings",
            permissionKeys: [PERMISSIONS.BILLING_VIEW],
            navContexts: ["platform"],
            navSection: "admin",
          },
          {
            key: "platform-commercial-billing-operations",
            label: "Operations",
            navIconLabel: "Commercial Billing Operations",
            href: "/dashboard/admin/commercial/billing/operations",
            permissionKeys: [PERMISSIONS.BILLING_MANAGE],
            navContexts: ["platform"],
            navSection: "admin",
          },
        ],
      },
      {
        key: "platform-integrations",
        label: "Integrations",
        href: "/dashboard/admin/integrations",
        permissionKeys: [PERMISSIONS.TENANTS_MANAGE],
        navContexts: ["platform"],
      },
      {
        key: "platform-access",
        label: "Access & Security",
        href: "/dashboard/users",
        permissionKeys: [PERMISSIONS.USERS_MANAGE],
        navContexts: ["platform"],
        children: [
          {
            key: "platform-users",
            label: "Benutzerverwaltung",
            href: "/dashboard/users",
            permissionKeys: [PERMISSIONS.USERS_MANAGE],
            navContexts: ["platform"],
          },
          {
            key: "platform-permissions",
            label: "Berechtigungen",
            href: "/dashboard/permissions",
            permissionKeys: [PERMISSIONS.USERS_MANAGE],
            navContexts: ["platform"],
          },
          {
            key: "platform-roles",
            label: "Rollenverwaltung",
            href: "/dashboard/roles",
            permissionKeys: [PERMISSIONS.USERS_MANAGE],
            navContexts: ["platform"],
          },
        ],
      },
      {
        key: "platform-operations",
        label: "Runtime & Deployment",
        href: "/dashboard/runtime",
        permissionKeys: [PERMISSIONS.USERS_MANAGE],
        navContexts: ["platform"],
      },
    ],
  },

  // ── Daily club operations (sr-only: Tagesbetrieb) ─────────────────────────
  {
    sectionLabel: "Tagesbetrieb",
    items: [
      {
        key: "dashboard",
        label: "Dashboard",
        href: "/dashboard",
        carrySeason: true,
        navContexts: ["club"],
      },
      {
        key: "planung",
        label: "Planung",
        href: "/dashboard/planner/week",
        carrySeason: false,
        permissionKeys: [
          ...PLANNING_ALLOCATIONS_VIEW_PERMISSIONS,
          PERMISSIONS.TRAININGS_DELETE,
        ],
        children: [
          {
            // PLANNING-HUB-01 — Wochenplaner is the default operational surface.
            key: "wochenplanner",
            label: "Wochenplaner",
            href: "/dashboard/planner/week",
            permissionKeys: [...PLANNING_ALLOCATIONS_VIEW_PERMISSIONS],
          },
          {
            key: "vereinsprogramm",
            label: "Vereinsprogramm",
            href: "/dashboard/programm",
            permissionKeys: [
              PERMISSIONS.EVENTS_VIEW,
              PERMISSIONS.EVENTS_MANAGE,
              PERMISSIONS.TRAININGS_VIEW,
              PERMISSIONS.TRAININGS_MANAGE,
              PERMISSIONS.WOCHENPLAN_MANAGE,
            ],
          },
          {
            key: "trainingcenter",
            label: "Trainings",
            href: "/dashboard/training",
            // ADMIN-DELETE-02A-C2: keep in sync with the page-level guard's
            // permission set (TRAININGS_VIEW | TRAININGS_MANAGE |
            // TRAININGS_DELETE) so a trainings.delete-only caller can reach
            // this nav entry.
            permissionKeys: [
              PERMISSIONS.TRAININGS_VIEW,
              PERMISSIONS.TRAININGS_MANAGE,
              PERMISSIONS.TRAININGS_DELETE,
            ],
          },
          {
            // DASHBOARD-SHELL-UX-01: MatchCenter moved from a standalone
            // Betrieb entry into Planung, alongside the other two canonical
            // operational modules. Route/permissions unchanged.
            key: "matchcenter",
            label: "Spiele",
            href: "/dashboard/matchcenter",
            permissionKeys: [PERMISSIONS.EVENTS_VIEW, PERMISSIONS.EVENTS_MANAGE],
          },
          {
            // TOURNAMENTCENTER-01: canonical Tournament Management MVP.
            // Reuses Event.type=TOURNAMENT + events.view/events.manage —
            // no dedicated tournaments.* permission was introduced.
            key: "tournamentcenter",
            label: "Turniere",
            href: "/dashboard/tournamentcenter",
            permissionKeys: [PERMISSIONS.EVENTS_VIEW, PERMISSIONS.EVENTS_MANAGE],
          },
          {
            // CLUB-EVENTS-01: dedicated Veranstaltungen module for tenant-managed
            // club events (type=OTHER). Route moved from /dashboard/events to the
            // focused /dashboard/veranstaltungen module.
            key: "veranstaltungen",
            label: "Veranstaltungen",
            href: "/dashboard/veranstaltungen",
            permissionKeys: [PERMISSIONS.EVENTS_VIEW, PERMISSIONS.EVENTS_MANAGE],
          },
        ],
      },
      {
        // SCE-NAV-IA-REFINEMENT-01: Organisation = strukturelle Einheiten (kein Personen/Teams-Hub).
        key: "organisation",
        label: "Organisationseinheiten",
        href: "/dashboard/org-units",
        permissionKeys: [PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE],
      },
      {
        key: "teams",
        label: "Teams",
        href: "/dashboard/teams",
        permissionKeys: [PERMISSIONS.TEAMS_VIEW, PERMISSIONS.TEAMS_MANAGE],
        carrySeason: true,
      },
      {
        key: "personen",
        label: "Personen",
        href: "/dashboard/persons",
        permissionKeys: [PERMISSIONS.PEOPLE_VIEW, PERMISSIONS.PEOPLE_MANAGE],
      },
      {
        // PLATFORM-UX-01: membership lifecycle module — distinct from Personen
        // (canonical person/master data). Shell only until workflows exist.
        key: "mitglieder",
        label: "Mitglieder",
        href: "/dashboard/mitglieder",
        permissionKeys: TENANT_ADMINISTRATION_PERMISSIONS,
      },
      {
        key: "datenschutz",
        label: "Datenschutzerklärungen",
        href: "/dashboard/mitglieder?datenschutz=1",
        permissionKeys: [PERMISSIONS.USERS_MANAGE_MEMBERSHIPS, PERMISSIONS.PEOPLE_VIEW, PERMISSIONS.PEOPLE_CONTACT_VIEW, PERMISSIONS.CONSENT_LINK_ISSUE, PERMISSIONS.PEOPLE_MANAGE, PERMISSIONS.PEOPLE_CONTACT_MANAGE, PERMISSIONS.TEAMS_MANAGE],
      },
      {
        key: "anmeldungen",
        label: "Anmeldungen",
        href: "/dashboard/registrations",
        permissionKeys: [PERMISSIONS.REGISTRATIONS_VIEW, PERMISSIONS.REGISTRATIONS_EDIT],
        children: [
          {
            key: "registrierungen",
            label: "Registrierungen",
            href: "/dashboard/registrations",
            permissionKeys: [PERMISSIONS.REGISTRATIONS_VIEW, PERMISSIONS.REGISTRATIONS_EDIT],
          },
          {
            key: "warteliste",
            label: "Warteliste",
            href: "/dashboard/registrations/warteliste",
            permissionKeys: [PERMISSIONS.REGISTRATIONS_VIEW, PERMISSIONS.REGISTRATIONS_EDIT],
          },
          {
            key: "archiv",
            label: "Archiv",
            href: "/dashboard/registrations/archiv",
            permissionKeys: [PERMISSIONS.REGISTRATIONS_VIEW, PERMISSIONS.REGISTRATIONS_EDIT],
          },
        ],
      },
      {
        key: "aufgaben",
        label: "Aufgaben",
        href: "/dashboard/aufgaben",
        permissionKeys: [PERMISSIONS.TASKS_VIEW],
        personalActionsNavFallback: true,
      },
      {
        key: "helfereinsaetze",
        label: "Helfereinsätze",
        href: "/dashboard/helfereinsaetze",
        permissionKeys: TENANT_ADMINISTRATION_PERMISSIONS,
      },
      {
        key: "communication",
        label: "Kommunikation",
        href: "/dashboard/communication",
        permissionKeys: [
          ...TENANT_ADMINISTRATION_PERMISSIONS,
          PERMISSIONS.COMMUNICATION_CLUB_VIEW,
          PERMISSIONS.COMMUNICATION_CLUB_SEND,
          PERMISSIONS.COMMUNICATION_INBOX_VIEW,
        ],
        children: [
          {
            key: "communication-overview",
            label: "Übersicht",
            navIconLabel: "Kommunikation Übersicht",
            href: "/dashboard/communication",
            permissionKeys: COMMUNICATION_HUB_ROUTE_PERMISSIONS,
            matchExact: true,
          },
          {
            key: "communication-mitteilungen",
            label: "Mitteilungen",
            href: "/dashboard/communication/mitteilungen",
            permissionKeys: [
              PERMISSIONS.COMMUNICATION_CLUB_VIEW,
              PERMISSIONS.COMMUNICATION_CLUB_SEND,
            ],
          },
          {
            key: "communication-kampagnen",
            label: "Kampagnen",
            href: "/dashboard/communication/kampagnen",
            permissionKeys: [
              PERMISSIONS.COMMUNICATION_CLUB_VIEW,
              PERMISSIONS.COMMUNICATION_CLUB_SEND,
            ],
          },
          {
            key: "communication-zielgruppen",
            label: "Zielgruppen",
            href: "/dashboard/communication/zielgruppen",
            permissionKeys: [
              PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_VIEW,
              PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE,
            ],
          },
        ],
      },
    ],
  },

  // ── Public channels (sr-only: Öffentliche Kanäle) ─────────────────────────
  {
    sectionLabel: "Öffentliche Kanäle",
    items: [
      {
        key: "website",
        label: "Website",
        href: "/dashboard/website",
        permissionKeys: [...WEBSITE_READ_PERMISSIONS, ...NEWS_READ_PERMISSIONS],
        children: [
          {
            key: "website-news",
            label: "News",
            href: "/dashboard/website/news",
            permissionKeys: [...NEWS_READ_PERMISSIONS],
          },
          {
            key: "website-overview",
            label: "Übersicht",
            href: "/dashboard/website",
            permissionKeys: [PERMISSIONS.NEWS_MANAGE, PERMISSIONS.WEBSITE_MANAGE],
            matchExact: true,
          },
          {
            key: "website-pages",
            label: "Seiten",
            href: "/dashboard/website/pages",
            permissionKeys: [PERMISSIONS.WEBSITE_MANAGE],
          },
          {
            key: "website-homepage",
            label: "Homepage Builder",
            href: "/dashboard/website/homepage",
            permissionKeys: [PERMISSIONS.WEBSITE_MANAGE],
          },
          {
            key: "website-navigation",
            label: "Navigation",
            href: "/dashboard/website/navigation",
            permissionKeys: [PERMISSIONS.WEBSITE_MANAGE],
          },
          {
            key: "website-blocks",
            label: "Block-Bibliothek",
            href: "/dashboard/website/blocks",
            permissionKeys: [PERMISSIONS.WEBSITE_MANAGE],
          },
          {
            key: "website-components",
            label: "Wiederverwendbare Inhalte",
            href: "/dashboard/website/components",
            permissionKeys: [PERMISSIONS.WEBSITE_MANAGE],
          },
          {
            key: "website-editorial",
            label: "Redaktion",
            href: "/dashboard/website/editorial",
            permissionKeys: [PERMISSIONS.WEBSITE_MANAGE],
          },
          {
            key: "website-publishing",
            label: "Publizieren",
            href: "/dashboard/website/publishing",
            permissionKeys: [...PUBLISHING_READ_PERMISSIONS],
          },
          {
            key: "website-settings",
            label: "Einstellungen",
            href: "/dashboard/website/settings",
            permissionKeys: [PERMISSIONS.WEBSITE_MANAGE],
          },
        ],
      },
      {
        key: "website-media",
        label: "Medien",
        href: "/dashboard/website/media",
        permissionKeys: [PERMISSIONS.NEWS_MANAGE, PERMISSIONS.WEBSITE_MANAGE],
      },
      {
        key: "mobile-app",
        label: "Mobile App",
        href: "/dashboard/website/settings",
        permissionKeys: [PERMISSIONS.WEBSITE_MANAGE],
      },
      {
        key: "infoboard",
        label: "Infoboard",
        href: "/dashboard/infoboard",
        permissionKeys: [...INFOBOARD_READ_PERMISSIONS],
        children: [
          {
            key: "infoboard-overview",
            label: "Übersicht",
            href: "/dashboard/infoboard",
            permissionKeys: [PERMISSIONS.INFOBOARD_MANAGE, PERMISSIONS.EVENTS_PUBLISH_INFOBOARD],
            matchExact: true,
          },
          {
            key: "infoboard-preview",
            label: "Vorschau",
            href: "/dashboard/infoboard/preview",
            permissionKeys: [...INFOBOARD_READ_PERMISSIONS],
          },
        ],
      },
    ],
  },

  // ── Leadership / management (sr-only: Führung) ────────────────────────────
  {
    sectionLabel: "Führung",
    items: [
      {
        key: "trainer-staff",
        label: "Trainer & Staff",
        href: "/dashboard/trainer-staff",
        permissionKeys: TENANT_ADMINISTRATION_PERMISSIONS,
      },
      {
        key: "club-entwicklung",
        label: "Vereinsentwicklung",
        href: "/vereinsleitung/club-entwicklung",
        navContexts: ["club"],
        permissionKeys: VEREINSLEITUNG_STRATEGIC_VIEW_PERMISSIONS,
        requiresVereinsleitungMembership: true,
        children: [
          {
            key: "club-entwicklung-uebersicht",
            label: "Übersicht",
            href: "/vereinsleitung/club-entwicklung",
            navContexts: ["club"],
            permissionKeys: VEREINSLEITUNG_STRATEGIC_VIEW_PERMISSIONS,
            requiresVereinsleitungMembership: true,
            matchExact: true,
          },
          {
            key: "club-entwicklung-strategien",
            label: "Strategien",
            href: "/vereinsleitung/strategie-und-ziele?ansicht=strategie",
            navContexts: ["club"],
            permissionKeys: [PERMISSIONS.TARGETS_VIEW, PERMISSIONS.TARGETS_MANAGE],
            requiresVereinsleitungMembership: true,
          },
          {
            key: "club-entwicklung-ziele",
            label: "Ziele",
            href: "/vereinsleitung/strategie-und-ziele?ansicht=ziele",
            navContexts: ["club"],
            permissionKeys: [PERMISSIONS.TARGETS_VIEW, PERMISSIONS.TARGETS_MANAGE],
            requiresVereinsleitungMembership: true,
          },
          {
            key: "club-entwicklung-aufgaben",
            label: "Projektaufgaben",
            href: "/vereinsleitung/vorhaben-und-umsetzung?ansicht=aufgaben",
            navContexts: ["club"],
            permissionKeys: [
              PERMISSIONS.INITIATIVES_VIEW,
              PERMISSIONS.INITIATIVES_MANAGE,
              PERMISSIONS.TASKS_VIEW,
            ],
            requiresVereinsleitungMembership: true,
          },
          {
            key: "club-entwicklung-umsetzungsplanung",
            label: "Umsetzungsplanung",
            href: "/vereinsleitung/vorhaben-und-umsetzung?ansicht=umsetzungsphasen",
            navContexts: ["club"],
            permissionKeys: [...PLANNING_ALLOCATIONS_VIEW_PERMISSIONS],
            requiresVereinsleitungMembership: true,
          },
          {
            key: "club-entwicklung-sitzungen",
            label: "Sitzungen",
            href: "/vereinsleitung/meetings",
            navContexts: ["club"],
            permissionKeys: [PERMISSIONS.MEETINGS_VIEW, PERMISSIONS.MEETINGS_MANAGE],
            requiresVereinsleitungMembership: true,
          },
        ],
      },
      {
        key: "anliegen-meldungen",
        label: "Anliegen & Meldungen",
        href: "/dashboard/anliegen-meldungen",
        navContexts: ["club"],
        permissionKeys: [
          PERMISSIONS.MELDUNGEN_HANDLE,
          PERMISSIONS.MELDUNGEN_VIEW_ALL,
          PERMISSIONS.MELDUNGEN_SUBMIT,
        ],
      },
      {
        key: "material",
        label: "Material & Inventar",
        href: "/vereinsleitung/material",
        navContexts: ["club"],
        permissionKeys: VEREINSLEITUNG_DEMO_PERMISSIONS,
        requiresVereinsleitungMembership: true,
      },
      {
        key: "finanzen",
        label: "Finanzen",
        href: "/dashboard/finance",
        navContexts: ["club"],
        permissionKeys: [PERMISSIONS.FINANCE_VIEW],
      },
      {
        key: "sponsoring",
        label: "Sponsoring",
        href: "/dashboard/sponsoring",
        permissionKeys: [PERMISSIONS.SPONSORING_VIEW, PERMISSIONS.SPONSORING_MANAGE],
      },
    ],
  },

  // ── Governance / control (sr-only: Governance) ────────────────────────────
  {
    sectionLabel: "Governance",
    items: [
      {
        key: "workspace",
        label: "Dokumente",
        href: "/dashboard/workspace",
        permissionKeys: [
          PERMISSIONS.WORKSPACE_VIEW,
          PERMISSIONS.WORKSPACE_MANAGE,
        ],
      },
      {
        key: "tenant-documentation",
        label: "Dokumentation",
        href: "/dashboard/dokumentation",
        navContexts: ["club"],
        permissionKeys: [...TENANT_DOCUMENTATION_HUB_ROUTE_PERMISSIONS],
      },
      {
        key: "formulare-freigaben",
        label: "Formulare & Freigaben",
        href: "/dashboard/formulare-freigaben",
        permissionKeys: TENANT_ADMINISTRATION_PERMISSIONS,
      },
      {
        key: "vorfaelle-disziplin",
        label: "Vorfälle & Disziplin",
        href: "/dashboard/vorfaelle-disziplin",
        permissionKeys: TENANT_ADMINISTRATION_PERMISSIONS,
      },
    ],
  },

  // ── System (sr-only: System) ────────────────────────────────────────────────
  {
    sectionLabel: "System",
    items: [
      {
        key: "provider-mapping",
        label: "Anbieter-Zuordnung",
        href: "/dashboard/teams/provider-mapping",
        permissionKeys: [PERMISSIONS.TEAMS_VIEW, PERMISSIONS.TEAMS_MANAGE],
      },
      {
        key: "communication-email-sender",
        label: "E-Mail-Absender",
        href: "/dashboard/communication/email-sender",
        permissionKeys: TENANT_ADMINISTRATION_PERMISSIONS,
      },
      {
        key: "vereine",
        label: "Referenzvereine",
        href: "/dashboard/vereine",
        permissionKeys: [PERMISSIONS.ORG_VIEW, PERMISSIONS.ORG_MANAGE],
      },
      {
        key: "competitions",
        label: "Wettkämpfe",
        href: "/dashboard/competitions",
        permissionKeys: [PERMISSIONS.COMPETITIONS_VIEW, PERMISSIONS.COMPETITIONS_MANAGE],
      },
      {
        key: "administration",
        label: "Admin",
        href: "/dashboard/admin",
        permissionKeys: TENANT_ADMINISTRATION_PERMISSIONS,
        children: [
          {
            // RPERM-05: tenant-facing Roles & Permissions module. Gated by
            // TENANT-scope roles.view/roles.manage only — a platform Super
            // Admin without a tenant membership never satisfies these, so
            // this entry stays hidden for a platform-only session, matching
            // "does not automatically see tenant role management without a
            // tenant membership/context".
            key: "admin-tenant-roles",
            label: "Rollen & Berechtigungen",
            href: "/dashboard/administration/roles",
            permissionKeys: [PERMISSIONS.ROLES_VIEW, PERMISSIONS.ROLES_MANAGE],
          },
          {
            key: "admin-seasons",
            label: "Saisons",
            href: "/dashboard/seasons",
            permissionKeys: [PERMISSIONS.SEASONS_VIEW, PERMISSIONS.SEASONS_MANAGE],
          },
          {
            key: "admin-facilities",
            label: "Anlagen & Ressourcen",
            href: "/dashboard/admin/facilities",
            permissionKeys: [PERMISSIONS.FACILITIES_VIEW, PERMISSIONS.FACILITIES_MANAGE],
          },
          {
            key: "admin-branding",
            label: "Darstellung",
            href: "/dashboard/admin/branding",
            permissionKeys: [PERMISSIONS.USERS_MANAGE],
          },
          {
            // ACCESS-ONBOARDING-03: canonical Club Admin People & Access hub.
            key: "admin-people-access",
            label: "Personen & Zugänge",
            href: "/dashboard/admin/people-access",
            permissionKeys: [PERMISSIONS.USERS_VIEW, PERMISSIONS.USERS_MANAGE],
          },
          {
            key: "admin-roles",
            label: "Rollen",
            href: "/dashboard/roles",
            permissionKeys: [PERMISSIONS.USERS_MANAGE],
          },
          {
            key: "admin-tenants",
            label: "Tenants",
            href: "/dashboard/admin/tenants",
            permissionKeys: [PERMISSIONS.TENANTS_VIEW, PERMISSIONS.TENANTS_MANAGE],
          },
          {
            key: "admin-integrations",
            label: "Integrationen",
            href: "/dashboard/admin/integrations",
            permissionKeys: [PERMISSIONS.TENANTS_MANAGE],
          },
        ],
      },
    ],
  },
];

// ── Module definitions (dashboard cards) ─────────────────────────────────────

export const MODULE_DEFINITIONS: ModuleDefinition[] = [
  {
    key: "admin",
    label: "Admin",
    description: "Tenant-Setup, Organisation, Benutzer und Plattform-Governance.",
    href: "/admin",
    permissionKeys: [PERMISSIONS.USERS_MANAGE],
    carrySeason: false,
  },
  {
    key: "vereinsleitung",
    label: "Vereinsleitung",
    description: "Meetings, Aufgaben, KPIs und Entscheidungen.",
    href: "/vereinsleitung",
    permissionKeys: VEREINSLEITUNG_STRATEGIC_VIEW_PERMISSIONS,
    carrySeason: false,
  },
  {
    key: "seasons",
    label: "Saisons",
    description: "Führende Struktur für Teams, Events und Planner.",
    href: "/dashboard/seasons",
    permissionKeys: [PERMISSIONS.SEASONS_VIEW, PERMISSIONS.SEASONS_MANAGE],
    carrySeason: true,
  },
  {
    key: "saisonplanner",
    label: "Saisonplanner",
    description: "Trainings, Matches, Turniere und Ferienperioden.",
    href: "/dashboard/planner",
    permissionKeys: [PERMISSIONS.WOCHENPLAN_MANAGE],
    carrySeason: true,
  },
  {
    key: "teams",
    label: "Teams",
    description: "Teams saisongeführt verwalten und aufbauen.",
    href: "/dashboard/teams",
    permissionKeys: [PERMISSIONS.TEAMS_VIEW, PERMISSIONS.TEAMS_MANAGE],
    carrySeason: true,
  },
  {
    key: "competitions",
    label: "Wettkämpfe",
    description: "Ligen, Cups und Turnierserie — Wettkampfmetadaten verwalten und synchronisieren.",
    href: "/dashboard/competitions",
    permissionKeys: [PERMISSIONS.COMPETITIONS_VIEW, PERMISSIONS.COMPETITIONS_MANAGE],
    carrySeason: false,
  },
  {
    key: "events",
    label: "Events",
    description: "Matches, Turniere, Trainings und Vereinsereignisse.",
    href: "/dashboard/events",
    permissionKeys: [PERMISSIONS.EVENTS_VIEW, PERMISSIONS.EVENTS_MANAGE],
    carrySeason: true,
  },
  {
    key: "personen",
    label: "Personen",
    description: "Stammdaten für Spieler, Trainer und weitere Rollen.",
    href: "/dashboard/persons",
    permissionKeys: [PERMISSIONS.PEOPLE_VIEW, PERMISSIONS.PEOPLE_MANAGE],
    carrySeason: false,
  },
  {
    key: "infoboard",
    label: "Infoboard",
    description: "Öffentliches Anzeigeboard für Events, Resultate und Spielplan.",
    href: "/dashboard/infoboard",
    permissionKeys: [...INFOBOARD_READ_PERMISSIONS],
    carrySeason: false,
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function hasAccess(userKeys: PermissionKey[], required?: PermissionKey[]): boolean {
  if (!required || required.length === 0) return true;
  return required.some((p) => userKeys.includes(p));
}

function hasVereinsleitungNavMembership(
  item: Pick<NavItem, "requiresVereinsleitungMembership">,
  capabilities?: NavCapabilityContext,
): boolean {
  if (!item.requiresVereinsleitungMembership) return true;
  return capabilities?.vereinsleitungWorkspace === true;
}

function hasNavItemAccess(
  userKeys: PermissionKey[],
  item: Pick<
    NavItem,
    "key" | "permissionKeys" | "personalActionsNavFallback" | "requiresVereinsleitungMembership"
  >,
  capabilities?: NavCapabilityContext,
): boolean {
  if (!hasVereinsleitungNavMembership(item, capabilities)) {
    return false;
  }
  if (
    item.requiresVereinsleitungMembership &&
    capabilities?.vereinsleitungWorkspace === true
  ) {
    return true;
  }
  if (item.key === "datenschutz") {
    const has = (key: PermissionKey) => userKeys.includes(key);
    return [PERMISSIONS.USERS_MANAGE_MEMBERSHIPS, PERMISSIONS.PEOPLE_VIEW, PERMISSIONS.PEOPLE_CONTACT_VIEW].every(has) &&
      (has(PERMISSIONS.CONSENT_LINK_ISSUE) || [PERMISSIONS.PEOPLE_MANAGE, PERMISSIONS.PEOPLE_CONTACT_MANAGE, PERMISSIONS.TEAMS_MANAGE].every(has));
  }
  if (hasAccess(userKeys, item.permissionKeys)) {
    return true;
  }
  if (item.personalActionsNavFallback && capabilities?.personalActionsModule) {
    return true;
  }
  return false;
}

// Delegated readers can reach the Administration child pages, not its protected landing page.
const DELEGATED_ADMIN_CHILDREN = new Set([
  "admin-tenant-roles", "admin-seasons", "admin-facilities", "admin-people-access",
]);
function delegatedAdminChild(item: NavItem, keys: PermissionKey[]) {
  if (item.key !== "administration") return undefined;
  return item.children?.find(child => DELEGATED_ADMIN_CHILDREN.has(child.key) &&
    (child.key === "admin-people-access"
      ? keys.includes(PERMISSIONS.USERS_VIEW)
      : hasAccess(keys, child.permissionKeys)));
}
const DEFAULT_NAV_CONTEXTS: NavContext[] = ["club"];

function isVisibleInNavContext(
  navContexts: NavContext[] | undefined,
  workspaceContext: NavContext,
): boolean {
  const contexts = navContexts ?? DEFAULT_NAV_CONTEXTS;
  return contexts.includes(workspaceContext);
}

/** Returns nav sections filtered to workspace context and permission keys. */
export function getVisibleNavSections(
  permissionKeys: PermissionKey[],
  workspaceContext: NavContext = "club",
  capabilities?: NavCapabilityContext,
): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items
      .filter((item) => isVisibleInNavContext(item.navContexts, workspaceContext))
      .filter((item) => hasNavItemAccess(permissionKeys, item, capabilities) || Boolean(delegatedAdminChild(item, permissionKeys)))
      .map((item) => ({
        ...item,
        ...(item.key === "communication" && !hasAccess(permissionKeys, COMMUNICATION_HUB_ROUTE_PERMISSIONS)
          ? { href: item.children?.find((child) => hasAccess(permissionKeys, child.permissionKeys))?.href ?? item.href }
          : {}),
        ...(item.key === "administration" && !hasAccess(permissionKeys, item.permissionKeys)
          ? { href: delegatedAdminChild(item, permissionKeys)?.href ?? item.href }
          : {}),
        children: item.children
          ?.filter((child) => isVisibleInNavContext(child.navContexts, workspaceContext))
          ?.filter((child) => hasVereinsleitungNavMembership(child, capabilities))
          ?.filter((child) => item.key !== "administration" || hasAccess(permissionKeys, item.permissionKeys) || (DELEGATED_ADMIN_CHILDREN.has(child.key) && (child.key !== "admin-people-access" || permissionKeys.includes(PERMISSIONS.USERS_VIEW))))
          ?.filter(
            (child) =>
              (child.requiresVereinsleitungMembership &&
                capabilities?.vereinsleitungWorkspace === true) ||
              hasAccess(permissionKeys, child.permissionKeys),
          ),
      })),
  })).filter((section) => section.items.length > 0);
}

/** Top-level module keys in canonical sidebar order for the given permissions. */
export function getTopLevelNavModuleKeys(
  permissionKeys: PermissionKey[],
  workspaceContext: NavContext = "club",
  capabilities?: NavCapabilityContext,
): string[] {
  return getVisibleNavSections(permissionKeys, workspaceContext, capabilities).flatMap(
    (section) => section.items.map((item) => item.key),
  );
}

/** Returns module definitions visible to the given permission keys. */
export function getVisibleModules(permissionKeys: PermissionKey[]): ModuleDefinition[] {
  return MODULE_DEFINITIONS.filter((m) => hasAccess(permissionKeys, m.permissionKeys));
}

/**
 * Flattens nav sections to a flat list (parent + children interleaved).
 * Used by legacy adapters in lib/permissions/.
 */
export function flattenNavSections(
  sections: NavSection[],
): Array<{ label: string; href: string; permissionKeys?: PermissionKey[] }> {
  return sections.flatMap((section) =>
    section.items.flatMap((item) => [
      { label: item.label, href: item.href, permissionKeys: item.permissionKeys },
      ...(item.children ?? []).map((c) => ({
        label: c.label,
        href: c.href,
        permissionKeys: c.permissionKeys,
      })),
    ]),
  );
}
