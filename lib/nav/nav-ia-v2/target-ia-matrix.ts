/**
 * SCE-NAV-IA-V2-01 — canonical target IA matrix (audit / implementation spec only).
 */

import type { AppNavigationDomainId } from "@/lib/nav/app-navigation-domains";
import type { NavIaV2TargetL1, TargetIaRecord, OrganisationMigrationRecord } from "@/lib/nav/nav-ia-v2/types";
import { getNavDestinationSceIconName } from "@/lib/nav/nav-destination-sce-icons";

/** Pre-V2-02 club L1 domain id (audit-only). */
export type LegacyV1ClubNavigationDomainId = AppNavigationDomainId | "organisation";

/** Proposed L1 domain icon (existing SCE V2 masters only). */
export const TARGET_L1_SCE_ICONS: Record<NavIaV2TargetL1, string> = {
  dashboard: "dashboard",
  planung: "planning",
  kommunikation: "communication",
  club: "club",
  publishing: "publish",
  admin: "settings",
};

const PUBLISHING_KEYS = new Set([
  "website",
  "website-overview",
  "website-news",
  "website-pages",
  "website-homepage",
  "website-navigation",
  "website-blocks",
  "website-media",
  "website-editorial",
  "website-publishing",
  "website-components",
  "website-settings",
  "infoboard",
  "infoboard-overview",
  "infoboard-preview",
  "mobile-app",
]);

const CLUB_ORGANISATION_KEYS = new Set(["organisation", "org-units"]);

const CLUB_PEOPLE_KEYS = new Set([
  "teams",
  "personen",
  "mitglieder",
  "datenschutz",
  "trainer-staff",
]);

const CLUB_MEMBERSHIP_KEYS = new Set([
  "anmeldungen",
  "registrierungen",
  "warteliste",
  "archiv",
]);

const CLUB_DEVELOPMENT_KEYS = new Set([
  "club-entwicklung",
  "club-entwicklung-uebersicht",
  "club-entwicklung-strategien",
  "club-entwicklung-ziele",
  "club-entwicklung-aufgaben",
  "club-entwicklung-umsetzungsplanung",
  "club-entwicklung-sitzungen",
  "meetings",
]);

const CLUB_OPERATIONS_KEYS = new Set([
  "anliegen-meldungen",
  "material",
  "helfereinsaetze",
  "formulare-freigaben",
  "vorfaelle-disziplin",
]);

const CLUB_WISSEN_UNTERLAGEN_KEYS = new Set(["tenant-documentation", "workspace"]);

const CLUB_FINANCE_KEYS = new Set(["finanzen"]);
const CLUB_SPONSORING_KEYS = new Set(["sponsoring"]);

const CLUB_ADMIN_INTEGRATION_KEYS = new Set([
  "provider-mapping",
  "admin-integrations",
  "communication-email-sender",
]);

const CLUB_ADMIN_STAMMDATEN_KEYS = new Set(["vereine", "competitions"]);

const CLUB_ADMIN_KEYS = new Set([
  "administration",
  "admin-tenant-roles",
  "admin-seasons",
  "admin-facilities",
  "admin-branding",
  "admin-people-access",
  "admin-roles",
  "admin-tenants",
  ...CLUB_ADMIN_INTEGRATION_KEYS,
  ...CLUB_ADMIN_STAMMDATEN_KEYS,
]);

const PLANUNG_KEYS = new Set([
  "planung",
  "wochenplanner",
  "vereinsprogramm",
  "trainingcenter",
  "matchcenter",
  "tournamentcenter",
  "veranstaltungen",
]);

const KOMMUNIKATION_KEYS = new Set([
  "communication",
  "communication-overview",
  "communication-mitteilungen",
  "communication-kampagnen",
  "communication-zielgruppen",
]);

const DASHBOARD_KEYS = new Set(["dashboard"]);

const LABEL_V2_OVERRIDES: Record<string, string> = {
  planung: "Planung",
  communication: "Kommunikation",
  "club-entwicklung": "Vereinsentwicklung",
  "website-overview": "Publishing-Übersicht",
  meetings: "Sitzungen",
  "trainer-staff": "Trainer & Mitarbeitende",
  "formulare-freigaben": "Formulare & Freigaben",
  "vorfaelle-disziplin": "Vorfälle & Disziplin",
  "admin-people-access": "Personen & Zugänge",
  "admin-facilities": "Anlagen & Ressourcen",
};

export function resolveNavKeyTargetL1(
  key: string,
  currentL1: LegacyV1ClubNavigationDomainId | AppNavigationDomainId | null = null,
): NavIaV2TargetL1 | AppNavigationDomainId {
  if (key.startsWith("platform-")) {
    if (currentL1 && String(currentL1).startsWith("platform-")) {
      return currentL1 as AppNavigationDomainId;
    }
    return "platform-overview";
  }
  if (DASHBOARD_KEYS.has(key)) return "dashboard";
  if (PLANUNG_KEYS.has(key)) return "planung";
  if (KOMMUNIKATION_KEYS.has(key)) return "kommunikation";
  if (PUBLISHING_KEYS.has(key)) return "publishing";
  if (CLUB_ADMIN_KEYS.has(key)) {
    return "admin";
  }
  if (
    CLUB_ORGANISATION_KEYS.has(key) ||
    CLUB_PEOPLE_KEYS.has(key) ||
    CLUB_MEMBERSHIP_KEYS.has(key) ||
    CLUB_DEVELOPMENT_KEYS.has(key) ||
    CLUB_WISSEN_UNTERLAGEN_KEYS.has(key) ||
    CLUB_OPERATIONS_KEYS.has(key) ||
    CLUB_FINANCE_KEYS.has(key) ||
    CLUB_SPONSORING_KEYS.has(key)
  ) {
    return "club";
  }
  return "club";
}

function resolveTargetL2(key: string): string {
  if (DASHBOARD_KEYS.has(key)) return "Persönliche Übersicht";
  if (PLANUNG_KEYS.has(key)) {
    if (key === "planung") return "Planung";
    return "Sport & Termine";
  }
  if (KOMMUNIKATION_KEYS.has(key)) {
    return "Nachrichten & Koordination";
  }
  if (PUBLISHING_KEYS.has(key)) {
    if (key.startsWith("infoboard")) return "Infoboard";
    if (key === "mobile-app") return "Mobile App";
    if (key === "website-media") return "Medien";
    if (key === "website-settings") return "Website";
    if (key === "website" || key === "website-overview") return "Website";
    return "Website";
  }
  if (CLUB_ORGANISATION_KEYS.has(key)) return "Organisation";
  if (key === "aufgaben") return "Aufgaben";
  if (CLUB_PEOPLE_KEYS.has(key)) return "Personen & Teams";
  if (CLUB_MEMBERSHIP_KEYS.has(key)) return "Mitgliedschaft";
  if (CLUB_DEVELOPMENT_KEYS.has(key)) return "Vereinsentwicklung";
  if (CLUB_WISSEN_UNTERLAGEN_KEYS.has(key)) return "Wissen & Unterlagen";
  if (CLUB_OPERATIONS_KEYS.has(key)) return "Vereinsbetrieb";
  if (CLUB_FINANCE_KEYS.has(key)) return "Finanzen";
  if (CLUB_SPONSORING_KEYS.has(key)) return "Sponsoring";
  if (CLUB_ADMIN_INTEGRATION_KEYS.has(key)) return "Integrationen & Zuordnungen";
  if (CLUB_ADMIN_STAMMDATEN_KEYS.has(key)) return "Stammdaten";
  if (CLUB_ADMIN_KEYS.has(key)) return "System & Zugänge";
  return "Club";
}

function resolveTargetLocalGroup(key: string, parentKey: string | null): string | null {
  if (parentKey && parentKey !== key) {
    return parentKey;
  }
  return null;
}

function resolveMigrationReason(key: string, currentL1: LegacyV1ClubNavigationDomainId | null): string {
  if (currentL1 === "organisation") {
    if (PUBLISHING_KEYS.has(key)) {
      return "Publishing ist eigenständige Verantwortungsdomäne (Kanäle/Inhalte).";
    }
    if (KOMMUNIKATION_KEYS.has(key)) {
      return "Koordinationsmodul; gehört semantisch zu Kommunikation, nicht Organisation.";
    }
    return "Organisation wird unter Club als Struktur-/Stammdatenbereich geführt.";
  }
  if (currentL1 === "club" && PUBLISHING_KEYS.has(key)) {
    return "Website/Infoboard/Inhalte werden zur Publishing-L1-Domäne promoted.";
  }
  if (PLANUNG_KEYS.has(key)) {
    return "Unverändert: operative Sport- und Terminplanung.";
  }
  return "Semantische Zuordnung gemäss Verantwortungsdomäne V2.";
}

export function buildTargetIaRecord(input: {
  key: string;
  label: string;
  route: string;
  currentL1: LegacyV1ClubNavigationDomainId | AppNavigationDomainId | null;
  parentKey: string | null;
  permissionKeys: import("@/lib/permissions/permissions").PermissionKey[] | undefined;
  classification: TargetIaRecord["classification"];
  workspace: TargetIaRecord["workspace"];
  visibleInHeader: boolean;
  visibleInExplorer: boolean;
  mobileEligible: boolean;
}): TargetIaRecord {
  const targetL1 = resolveNavKeyTargetL1(input.key, input.currentL1);
  const targetL2 = resolveTargetL2(input.key);
  const icon = getNavDestinationSceIconName(input.key);

  return {
    key: input.key,
    route: input.route,
    label: input.label,
    labelV2: LABEL_V2_OVERRIDES[input.key] ?? input.label,
    icon,
    targetL1,
    targetL2,
    targetLocalGroup: resolveTargetLocalGroup(input.key, input.parentKey),
    visibility: {
      header: input.visibleInHeader,
      explorer: input.visibleInExplorer,
      mobileEligible: input.mobileEligible,
    },
    permissionKeys: input.permissionKeys,
    classification: input.classification,
    workspace: input.workspace,
    routePreserved: true,
    migrationReason: resolveMigrationReason(input.key, input.currentL1),
  };
}

export function buildOrganisationMigrationRecords(
  inventory: Array<{
    key: string;
    label: string;
    route: string;
    currentL1: AppNavigationDomainId | null;
    parentKey?: string | null;
  }>,
): OrganisationMigrationRecord[] {
  const orgDomainKeys = inventory.filter((row) =>
    wasLegacyOrganisationNavDestination({
      key: row.key,
      parentKey: row.parentKey ?? null,
    }),
  );

  return orgDomainKeys.map((row) => {
    const legacyTopKey = row.parentKey ?? row.key;
    const legacyCurrentL1 = resolveLegacyClubNavItemDomainId(legacyTopKey);
    const target = buildTargetIaRecord({
      ...row,
      currentL1: legacyCurrentL1,
      parentKey: row.parentKey ?? null,
      permissionKeys: undefined,
      classification: "SECONDARY_DESTINATION",
      workspace: "club",
      visibleInHeader: true,
      visibleInExplorer: true,
      mobileEligible: true,
    });

    let disposition: OrganisationMigrationRecord["disposition"] = "MOVE_TO_CLUB";
    if (target.targetL1 === "kommunikation") {
      disposition = "MOVE_ELSEWHERE";
    } else if (target.targetL1 === "publishing") {
      disposition = "MOVE_ELSEWHERE";
    }

    return {
      key: row.key,
      label: row.label,
      route: row.route,
      targetL1: target.targetL1 as NavIaV2TargetL1,
      targetL2: target.targetL2,
      targetGroup: target.targetL2,
      reason: target.migrationReason,
      disposition,
    };
  });
}

/** Publishing L2 taxonomy — publication channels (R5.4), not abstract content buckets. */
export const PUBLISHING_TARGET_L2_GROUPS = [
  {
    id: "website",
    label: "Website",
    headerVisible: true,
    keys: ["website"],
  },
  {
    id: "infoboard",
    label: "Infoboard",
    headerVisible: true,
    keys: ["infoboard"],
  },
  {
    id: "mobile-app",
    label: "Mobile App",
    headerVisible: true,
    keys: ["mobile-app"],
  },
  {
    id: "medien",
    label: "Medien",
    headerVisible: true,
    keys: ["website-media"],
  },
] as const;

/** PO-approved Verein (Club L1) secondary navigation order — desktop panel and mobile explorer. */
export const CLUB_VEREIN_L2_LABEL_ORDER = [
  "Vereinsentwicklung",
  "Organisation",
  "Personen & Teams",
  "Mitgliedschaft",
  "Vereinsbetrieb",
  "Aufgaben",
  "Finanzen",
  "Sponsoring",
  "Wissen & Unterlagen",
] as const;

/** Club L2 taxonomy (header-visible subset vs explorer-only deep admin). */
export const CLUB_TARGET_L2_GROUPS = [
  {
    id: "vereinsentwicklung",
    label: "Vereinsentwicklung",
    headerVisible: true,
    keys: [
      "club-entwicklung",
      "club-entwicklung-uebersicht",
      "club-entwicklung-strategien",
      "club-entwicklung-ziele",
      "club-entwicklung-aufgaben",
      "club-entwicklung-umsetzungsplanung",
      "club-entwicklung-sitzungen",
    ],
  },
  {
    id: "organisation",
    label: "Organisation",
    headerVisible: true,
    keys: ["organisation"],
  },
  {
    id: "people-teams",
    label: "Personen & Teams",
    headerVisible: true,
    keys: ["teams", "personen", "mitglieder", "datenschutz", "trainer-staff"],
  },
  {
    id: "mitgliedschaft",
    label: "Mitgliedschaft",
    headerVisible: true,
    keys: ["anmeldungen", "registrierungen", "warteliste", "archiv"],
  },
  {
    id: "club-betrieb",
    label: "Vereinsbetrieb",
    headerVisible: true,
    keys: [
      "anliegen-meldungen",
      "helfereinsaetze",
      "formulare-freigaben",
      "vorfaelle-disziplin",
      "material",
    ],
  },
  {
    id: "aufgaben",
    label: "Aufgaben",
    headerVisible: true,
    keys: ["aufgaben"],
  },
  {
    id: "finanzen",
    label: "Finanzen",
    headerVisible: true,
    keys: ["finanzen"],
  },
  {
    id: "sponsoring",
    label: "Sponsoring",
    headerVisible: true,
    keys: ["sponsoring"],
  },
  {
    id: "wissen-unterlagen",
    label: "Wissen & Unterlagen",
    headerVisible: true,
    keys: ["tenant-documentation", "workspace"],
  },
] as const;

/** Admin L1 domain — tenant Club Admin modules (explorer + contextual row). */
export const ADMIN_TARGET_L2_GROUPS = [
  {
    id: "administration",
    label: "System & Zugänge",
    headerVisible: true,
    keys: [
      "administration",
      "admin-tenant-roles",
      "admin-seasons",
      "admin-facilities",
      "admin-branding",
      "admin-people-access",
      "admin-roles",
    ],
  },
  {
    id: "stammdaten",
    label: "Stammdaten",
    headerVisible: true,
    keys: ["vereine", "competitions"],
  },
  {
    id: "integrationen",
    label: "Integrationen & Zuordnungen",
    headerVisible: true,
    keys: ["provider-mapping", "admin-integrations", "communication-email-sender"],
  },
] as const;

export type NavHeaderL2GroupDefinition = {
  id: string;
  label: string;
  headerVisible?: boolean;
  keys?: readonly string[];
};

export const ROUTES_REQUIRING_CHANGE: string[] = [];
export const REDIRECTS_REQUIRED: string[] = [];

/** V1 club L1 mapping retained for migration audit (SCE-NAV-IA-V2-01). */
export const LEGACY_CLUB_NAV_ITEM_TO_DOMAIN: Record<string, LegacyV1ClubNavigationDomainId> = {
  dashboard: "dashboard",
  planung: "planning",
  organisation: "organisation",
  mitglieder: "organisation",
  datenschutz: "organisation",
  anmeldungen: "organisation",
  helfereinsaetze: "organisation",
  "trainer-staff": "organisation",
  communication: "communication",
  workspace: "communication",
  aufgaben: "communication",
  website: "club",
  infoboard: "club",
  meetings: "club",
  "club-entwicklung": "club",
  material: "club",
  finanzen: "club",
  sponsoring: "club",
  "formulare-freigaben": "club",
  "vorfaelle-disziplin": "club",
  administration: "club",
};

export function resolveLegacyClubNavItemDomainId(
  navItemKey: string,
): LegacyV1ClubNavigationDomainId | null {
  return LEGACY_CLUB_NAV_ITEM_TO_DOMAIN[navItemKey] ?? null;
}

export function mapNavIaV2TargetL1ToAppDomainId(
  targetL1: NavIaV2TargetL1 | AppNavigationDomainId,
): AppNavigationDomainId {
  switch (targetL1) {
    case "dashboard":
      return "dashboard";
    case "planung":
      return "planning";
    case "kommunikation":
      return "communication";
    case "club":
      return "club";
    case "publishing":
      return "publishing";
    case "admin":
      return "admin";
    default:
      return targetL1 as AppNavigationDomainId;
  }
}

export function resolveClubWorkspaceNavItemDomainId(navItemKey: string): AppNavigationDomainId | null {
  const targetL1 = resolveNavKeyTargetL1(navItemKey, null);
  if (typeof targetL1 === "string" && targetL1.startsWith("platform-")) {
    return null;
  }
  return mapNavIaV2TargetL1ToAppDomainId(targetL1);
}

export function resolveTargetL2ForNavKey(key: string): string {
  return resolveTargetL2(key);
}

export function resolveDestinationIaMetadata(key: string): {
  targetL2: string;
  visibility: TargetIaRecord["visibility"];
} {
  return {
    targetL2: resolveTargetL2(key),
    visibility: {
      header: true,
      explorer: true,
      mobileEligible: true,
    },
  };
}

export function wasLegacyOrganisationNavDestination(input: {
  key: string;
  parentKey: string | null;
}): boolean {
  const topLevelKey = input.parentKey ?? input.key;
  if (resolveLegacyClubNavItemDomainId(topLevelKey) === "organisation") {
    return true;
  }
  if (input.parentKey === "organisation") {
    return true;
  }
  return false;
}

/** Deterministic L1 default module keys (existing routes only). */
export const CLUB_L1_DEFAULT_DESTINATION_KEYS: Record<NavIaV2TargetL1, string> = {
  dashboard: "dashboard",
  planung: "planung",
  kommunikation: "communication",
  club: "organisation",
  publishing: "website",
  admin: "administration",
};

export const CLUB_L1_SCE_ICON_BY_DOMAIN: Record<NavIaV2TargetL1, string> = {
  dashboard: TARGET_L1_SCE_ICONS.dashboard,
  planung: TARGET_L1_SCE_ICONS.planung,
  kommunikation: TARGET_L1_SCE_ICONS.kommunikation,
  club: TARGET_L1_SCE_ICONS.club,
  publishing: TARGET_L1_SCE_ICONS.publishing,
  admin: TARGET_L1_SCE_ICONS.admin,
};
