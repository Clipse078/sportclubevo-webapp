/**
 * Section-level presentation metadata for nav-aligned permission editors.
 * Presentation only — does not affect authorization semantics.
 */

import type { SceIconRegistryName } from "@/components/design-system/icons/registry";
import type {
  PermissionPresentationSection,
  PermissionUnit,
} from "@/lib/roles/nav-permission-presentation";
import { isControlChecked, isWochenplannerAvailable } from "@/lib/roles/nav-permission-presentation";

export type PermissionSectionKey =
  | "Platform"
  | "Tagesbetrieb"
  | "Öffentliche Kanäle"
  | "Governance"
  | "Organisation"
  | "Website"
  | "Betrieb"
  | "Führung"
  | "System";

export type PermissionSectionStatus = "active" | "partial" | "inactive";

export type PermissionSectionAccent = {
  key: PermissionSectionKey;
  label: PermissionSectionKey;
  description: string;
  sceIcon: SceIconRegistryName;
  /** Restrained accent for icons, dots, and tinted surfaces */
  accent: string;
  accentMuted: string;
  accentSurface: string;
  accentBorder: string;
};

function sectionAccent(
  key: PermissionSectionKey,
  description: string,
  sceIcon: SceIconRegistryName,
  accent: string,
): PermissionSectionAccent {
  return {
    key, label: key, description, sceIcon, accent,
    accentMuted: `color-mix(in srgb, ${accent} 65%, var(--muted))`,
    accentSurface: `color-mix(in srgb, ${accent} 8%, var(--surface))`,
    accentBorder: `color-mix(in srgb, ${accent} 22%, var(--border))`,
  };
}

export const PERMISSION_SECTION_ACCENTS: Record<PermissionSectionKey, PermissionSectionAccent> = {
  "Platform": sectionAccent(
    "Platform", "Plattformbetrieb, Mandanten und Integrationen.", "dashboard", "rgb(86 119 164)",
  ),
  "Tagesbetrieb": sectionAccent(
    "Tagesbetrieb", "Teams, Personen, Planung und Kommunikation.", "organisation", "rgb(49 111 192)",
  ),
  "Öffentliche Kanäle": sectionAccent(
    "Öffentliche Kanäle", "Website, Publikationen, App und Infoboard.", "website", "rgb(19 136 113)",
  ),
  "Governance": sectionAccent(
    "Governance", "Dokumente, Freigaben und vertrauliche Fälle.", "audit", "rgb(144 92 39)",
  ),
  "Organisation": sectionAccent(
    "Organisation", "Vereinsstruktur, Teams, Personen und sportliche Organisation.", "organisation", "rgb(99 130 246)",
  ),
  "Website": sectionAccent(
    "Website", "Inhalte, News und Website-Verwaltung.", "website", "rgb(52 211 153)",
  ),
  "Betrieb": sectionAccent(
    "Betrieb", "Training, Spielbetrieb, Wochenplanung und operative Abläufe.", "planning", "rgb(167 139 250)",
  ),
  "Führung": sectionAccent(
    "Führung", "Führungs- und Steuerungsbereiche des Vereins.", "insight", "rgb(251 191 36)",
  ),
  "System": sectionAccent(
    "System", "Administration, Zugänge, Rollen und Systemeinstellungen.", "settings", "rgb(148 163 184)",
  ),
};

export function getPermissionSectionAccent(
  sectionLabel: string,
): PermissionSectionAccent {
  return (
    PERMISSION_SECTION_ACCENTS[sectionLabel as PermissionSectionKey] ?? {
      key: "System",
      label: sectionLabel as PermissionSectionKey,
      description: "Zugriff auf diesen Bereich des Vereins.",
      sceIcon: "settings",
      accent: PERMISSION_SECTION_ACCENTS.System.accent,
      accentMuted: PERMISSION_SECTION_ACCENTS.System.accentMuted,
      accentSurface: PERMISSION_SECTION_ACCENTS.System.accentSurface,
      accentBorder: PERMISSION_SECTION_ACCENTS.System.accentBorder,
    }
  );
}

function countUnitStandardControls(unit: PermissionUnit, selectedKeys: Set<string>): {
  total: number;
  selected: number;
} {
  if (unit.isDerived) {
    const available = isWochenplannerAvailable(selectedKeys);
    return { total: 1, selected: available ? 1 : 0 };
  }

  let total = 0;
  let selected = 0;

  for (const control of unit.standardControls) {
    total += 1;
    if (isControlChecked(control, selectedKeys)) selected += 1;
  }

  return { total, selected };
}

export function countSectionModules(section: PermissionPresentationSection): number {
  return section.units.length;
}

export function countSectionStandardControls(
  section: PermissionPresentationSection,
): number {
  return section.units.reduce(
    (sum, unit) => sum + countUnitStandardControls(unit, new Set()).total,
    0,
  );
}

export function countSectionSelectedStandardControls(
  section: PermissionPresentationSection,
  selectedKeys: Set<string>,
): number {
  return section.units.reduce((sum, unit) => {
    const { selected } = countUnitStandardControls(unit, selectedKeys);
    return sum + selected;
  }, 0);
}

export function countSectionActiveModules(
  section: PermissionPresentationSection,
  selectedKeys: Set<string>,
): number {
  return section.units.filter((unit) => {
    const { selected } = countUnitStandardControls(unit, selectedKeys);
    return selected > 0;
  }).length;
}

export function getPermissionSectionStatus(
  section: PermissionPresentationSection,
  selectedKeys: Set<string>,
): PermissionSectionStatus {
  const total = countSectionStandardControls(section);
  const selected = countSectionSelectedStandardControls(section, selectedKeys);

  if (selected === 0) return "inactive";
  if (selected >= total) return "active";
  return "partial";
}

export function getPermissionSectionStatusLabel(
  status: PermissionSectionStatus,
): string {
  switch (status) {
    case "active":
      return "Aktiv";
    case "partial":
      return "Teilweise aktiv";
    case "inactive":
      return "Nicht aktiv";
  }
}

export function countAllGrantableStandardControls(
  sections: PermissionPresentationSection[],
): number {
  return sections.reduce(
    (sum, section) => sum + countSectionStandardControls(section),
    0,
  );
}

export function countAllSelectedStandardControls(
  sections: PermissionPresentationSection[],
  selectedKeys: Set<string>,
): number {
  return sections.reduce(
    (sum, section) => sum + countSectionSelectedStandardControls(section, selectedKeys),
    0,
  );
}

export function countAllActiveModules(
  sections: PermissionPresentationSection[],
  selectedKeys: Set<string>,
): number {
  return sections.reduce(
    (sum, section) => sum + countSectionActiveModules(section, selectedKeys),
    0,
  );
}

export function collectAllGrantableKeys(
  sections: PermissionPresentationSection[],
  supplementalUnit: PermissionUnit | null,
): string[] {
  const keys = new Set<string>();

  for (const section of sections) {
    for (const unit of section.units) {
      for (const control of unit.standardControls) {
        for (const key of control.permissionKeys) keys.add(key);
      }
      for (const advanced of unit.advancedPermissions) keys.add(advanced.key);
    }
  }

  if (supplementalUnit) {
    for (const control of supplementalUnit.standardControls) {
      for (const key of control.permissionKeys) keys.add(key);
    }
    for (const advanced of supplementalUnit.advancedPermissions) keys.add(advanced.key);
  }

  return Array.from(keys);
}

export function isUnitActive(
  unit: PermissionUnit,
  selectedKeys: Set<string>,
): boolean {
  const { selected } = countUnitStandardControls(unit, selectedKeys);
  return selected > 0;
}

export function getUnitAccentForSection(
  sectionLabel: string,
  unit: PermissionUnit,
  selectedKeys: Set<string>,
): { accent: string; accentSurface: string } {
  const sectionAccent = getPermissionSectionAccent(sectionLabel);
  const active = isUnitActive(unit, selectedKeys);

  return {
    accent: active ? sectionAccent.accent : "var(--text-2)",
    accentSurface: active ? sectionAccent.accentSurface : "var(--surface-2)",
  };
}
