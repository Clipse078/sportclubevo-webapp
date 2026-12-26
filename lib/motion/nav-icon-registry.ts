/**
 * SCE-DESIGN-04C — Sidebar nav label → premium animated icon key registry.
 */

import { NAV_SECTIONS } from "@/lib/nav/nav-config";
import type { NavIconKey } from "./nav-icon-keys";

/** Maps every sidebar nav label to its animated icon key. */
const NAV_LABEL_TO_ICON_KEY: Record<string, NavIconKey> = {
  Dashboard: "dashboard",
  "Platform Dashboard": "platform-dashboard",
  Clubs: "clubs",
  Integrations: "integrations",
  "Access & Security": "access-security",
  Operations: "operations",
  "Runtime & Deployment": "operations",
  "Platform Runtime Deployment": "operations",
  Berechtigungen: "berechtigungen",
  Benutzerverwaltung: "benutzerverwaltung",
  Rollenverwaltung: "rollenverwaltung",
  Organisation: "organisation",
  Organisationseinheiten: "organisationseinheiten",
  Zielgruppen: "zielgruppen",
  Teams: "teams",
  Funktionen: "rollen",
  "Anbieter-Zuordnung": "anbieter-mapping",
  Vereine: "vereine",
  Personen: "personen",
  Wettkämpfe: "wettkaempfe",
  Website: "website",
  "CMS Übersicht": "cms-uebersicht",
  News: "news",
  Seiten: "seiten",
  "Homepage Builder": "homepage-builder",
  Navigation: "navigation",
  "Block-Bibliothek": "block-bibliothek",
  Medien: "medien",
  Redaktion: "redaktion",
  Veröffentlichungen: "veroeffentlichungen",
  "Wiederverwendbare Inhalte": "wiederverwendbare-inhalte",
  Einstellungen: "einstellungen",
  Planung: "planung",
  TrainingCenter: "trainingcenter",
  Trainings: "trainingcenter",
  Spiele: "matchcenter",
  Turniere: "tournamentcenter",
  "Kommunikation Übersicht": "kommunikation-uebersicht",
  Mitteilungen: "mitteilungen",
  Kampagnen: "kampagnen",
  Vereinsprogramm: "vereinsprogramm",
  "Mobile App": "mobile-app",
  Sitzungen: "meetings",
  "Anliegen & Meldungen": "anliegen-meldungen",
  Dokumentation: "dokumentation",
  Referenzvereine: "vereine",
  Admin: "administration",
  MatchCenter: "matchcenter",
  TournamentCenter: "tournamentcenter",
  Veranstaltungen: "veranstaltungen",
  Wochenplanner: "wochenplanner",
  Wochenplaner: "wochenplanner",
  Publizieren: "veroeffentlichungen",
  Dokumente: "dokumente",
  Anmeldungen: "anmeldungen",
  Registrierungen: "registrierungen",
  Warteliste: "warteliste",
  Archiv: "archiv",
  Kommunikation: "kommunikation",
  "E-Mail-Absender": "email-absender",
  Infoboard: "infoboard",
  Übersicht: "uebersicht",
  Vorschau: "vorschau",
  Meetings: "meetings",
  Vereinsentwicklung: "club-entwicklung",
  "Club Entwicklung": "club-entwicklung",
  Ziele: "ziele",
  Initiativen: "initiativen",
  "Prozesse & Aufgaben": "prozesse-aufgaben",
  "Material & Inventar": "material-inventar",
  Finanzen: "finanzen",
  Commercial: "commercial",
  Billing: "billing",
  "Commercial Billing Übersicht": "commercial-billing-uebersicht",
  "Commercial Billing Kunden": "commercial-billing-kunden",
  "Commercial Billing Verträge": "commercial-billing-vertraege",
  "Commercial Billing Rechnungen": "commercial-billing-rechnungen",
  "Commercial Billing Bankabgleich": "commercial-billing-bankabgleich",
  "Commercial Billing Einstellungen": "commercial-billing-einstellungen",
  "Commercial Billing Operations": "commercial-billing-operations",
  Abrechnung: "billing",
  Kunden: "personen",
  Verträge: "dokumente",
  Rechnungen: "billing",
  Bankabgleich: "finanzen",
  Customers: "personen",
  Contracts: "dokumente",
  Invoices: "billing",
  Reconciliation: "finanzen",
  Settings: "einstellungen",
  Sponsoring: "sponsoring",
  Mitglieder: "mitglieder",
  Datenschutzerklärungen: "datenschutz",
  Aufgaben: "aufgaben",
  Helfereinsätze: "helfereinsaetze",
  "Trainer & Staff": "trainer-staff",
  "Formulare & Freigaben": "formulare-freigaben",
  "Vorfälle & Disziplin": "vorfaelle-disziplin",
  Administration: "administration",
  "Rollen & Berechtigungen": "rollen-berechtigungen",
  Saisons: "saisons",
  "Anlagen & Ressourcen": "anlagen-ressourcen",
  Darstellung: "darstellung",
  Benutzer: "benutzer",
  "Personen & Zugänge": "benutzer",
  Rollen: "rollen",
  Tenants: "tenants",
  Integrationen: "integrationen",
};

/** Nav icon keys that use the SCE copper-flow motif. */
export const COPPER_FLOW_ICON_KEYS = new Set<NavIconKey>([
  "dashboard",
  "organisation",
  "anbieter-mapping",
  "website",
  "cms-uebersicht",
  "veroeffentlichungen",
  "kommunikation",
  "email-absender",
  "dokumente",
  "planung",
]);

export function tryGetNavIconKey(label: string): NavIconKey | null {
  return Object.hasOwn(NAV_LABEL_TO_ICON_KEY, label) ? NAV_LABEL_TO_ICON_KEY[label] : null;
}

export function getNavIconKey(label: string): NavIconKey {
  const key = tryGetNavIconKey(label);
  if (!key) {
    throw new Error(
      `[nav-icon-registry] Missing animated icon for sidebar label: "${label}"`,
    );
  }
  return key;
}

export function getAllSidebarNavLabels(): string[] {
  return NAV_SECTIONS.flatMap((section) =>
    section.items.flatMap((item) => [
      item.label,
      ...(item.children?.map((child) => child.navIconLabel ?? child.label) ?? []),
    ]),
  );
}

export function getAllSidebarNavIconKeys(): NavIconKey[] {
  return getAllSidebarNavLabels().map(getNavIconKey);
}
