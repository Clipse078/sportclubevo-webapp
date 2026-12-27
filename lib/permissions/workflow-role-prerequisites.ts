import { PERMISSIONS as P, type PermissionKey } from "./permissions";
import type { Review } from "./access-matrix";

/**
 * Existing live tenant-role prerequisites shared by server gates and the
 * read-only access explanation. These are NOT complete workflow authorities.
 * Never use the explanation to authorize a request.
 */
const organisationRoster = [P.ORG_VIEW, P.TEAMS_VIEW, P.PEOPLE_VIEW] as const;
const websiteReview = [P.ORG_MANAGE, P.TEAMS_VIEW, P.WEBSITE_MANAGE] as const;
const audience = [P.ORG_VIEW, P.COMMUNICATION_ZIELGRUPPEN_VIEW,
  P.COMMUNICATION_CLUB_VIEW, P.COMMUNICATION_CLUB_SEND] as const;

export const operatorRoleKey = P.USERS_MANAGE_MEMBERSHIPS;
export const sponsorDocumentRoleKey = P.SPONSORING_MANAGE;
export const rosterAudienceExtraKeys = [P.TEAMS_VIEW, P.PEOPLE_VIEW] as const;
export const consentAuditKeys = [P.PEOPLE_VIEW, P.PEOPLE_AUDIT_VIEW,
  P.CONSENT_AUDIT_VIEW, P.CONSENT_MEDIA_VIEW] as const;

type Prerequisite = { label: string; keys: readonly PermissionKey[]; note: string };
export const workflowRolePrerequisites = {
  rosterRead: { label: "Kaderplanung · Lesen", keys: organisationRoster,
    note: "Aktive Vereins- und Teamzugehörigkeit, Saison und Entwurfseigentum werden separat geprüft." },
  rosterManage: { label: "Kaderplanung · Verwalten", keys: [...organisationRoster, P.TEAMS_MANAGE],
    note: "Saison, Zuordnungsregeln und Änderungsprüfung bleiben verbindlich." },
  staff: { label: "Organisation · Mitarbeitende", keys: [P.ORG_MANAGE, P.PEOPLE_VIEW, P.PEOPLE_MANAGE],
    note: "Gültige Organisationseinheit und aktuelle Personenzuordnung erforderlich." },
  websiteReview: { label: "Website · Organisationsvorschau", keys: websiteReview,
    note: "Saison und Freigabe werden separat geprüft; keine automatische Veröffentlichung." },
  websiteModifyTeams: { label: "Website · Teamzuordnungen", keys: [...websiteReview, P.TEAMS_MANAGE],
    note: "Gültige Teamzuordnungen und Freigaberegeln bleiben erforderlich." },
  audience: { label: "Kommunikation · Organisationszielgruppe", keys: audience,
    note: "Nur Vorschau; Empfänger, Zuständigkeit, Präferenzen und Versand werden separat geprüft." },
  rosterAudience: { label: "Kommunikation · Saisonzielgruppe", keys: [...audience, ...rosterAudienceExtraKeys],
    note: "Zusätzlich gültiger Saisonkader; kein Versand durch die Vorschau." },
  forms: { label: "Formulare & Freigaben", keys: [operatorRoleKey],
    note: "Konkrete Vorlage, Auftrag und Freigaberegeln werden separat geprüft." },
  inventory: { label: "Material & Inventar", keys: [operatorRoleKey],
    note: "Zusätzlich Zugang zur Vereinsleitung und Ziele oder Sitzungen verwalten erforderlich." },
  inventoryPeople: { label: "Material / Formulare · Personenauswahl", keys: [operatorRoleKey, P.PEOPLE_VIEW],
    note: "Zusätzlich der jeweilige Arbeitsbereich und die konkrete Person." },
  inventoryTeams: { label: "Material · Teamauswahl", keys: [operatorRoleKey, P.TEAMS_VIEW],
    note: "Zusätzlich Materialzugang und gültiges Team erforderlich." },
  consent: { label: "Einwilligungen · Prüfverlauf", keys: [operatorRoleKey, ...consentAuditKeys],
    note: "Zusätzlich eigenes aktives Personenprofil und zulässige Prüfdaten erforderlich." },
  sponsor: { label: "Sponsoring · Private Dokumente", keys: [sponsorDocumentRoleKey],
    note: "Zusätzlich Sponsorzugriff, Dokumentstatus und Scanfreigabe; kein automatischer Download." },
  discipline: { label: "Vorfälle & Disziplin", keys: [operatorRoleKey],
    note: "Vertrauliche Fallakte nur mit expliziter Fallfreigabe. Vereinsrolle allein reicht nie aus." },
} as const satisfies Record<string, Prerequisite>;

export type RolePrerequisiteState = "notInstalled" | "denied" | "missing" | "roleRequired" | "unknown" | "met";

export function rolePrerequisiteState(
  review: Pick<Review, "installed" | "inherited" | "individual" | "current" | "separate">,
  key: PermissionKey,
): RolePrerequisiteState {
  if (!review.installed.includes(key)) return "notInstalled";
  const effective = review.current.includes(key) || review.separate.includes(key);
  if (!effective) return review.individual.includes(key) ? "denied" : "missing";
  if (!review.inherited) return "unknown";
  return review.inherited.includes(key) ? "met" : "roleRequired";
}

export const prerequisiteStateLabel: Record<RolePrerequisiteState, string> = {
  notInstalled: "Nicht eingerichtet",
  denied: "Einzelsperre",
  missing: "Keine Freigabe",
  roleRequired: "Vereinsweite Rolle fehlt (Einzelrecht reicht nicht)",
  unknown: "Rollenquelle nicht geprüft",
  met: "Rollenrecht vorhanden",
};
