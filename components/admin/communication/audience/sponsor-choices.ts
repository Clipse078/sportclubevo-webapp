import type { AudienceChoice } from "./AudienceChoiceList";
import { selectedOptionNames } from "./selected-option-names";

type Organisation = {
  id: string;
  name: string;
  contacts: { id: string; displayName: string; isPrimary: boolean }[];
};

export function sponsorChoices(organisations: Organisation[], orgIds: string[], contactIds: string[]) {
  const selected = new Set(orgIds);
  const direct = new Set(contactIds);
  const companies: AudienceChoice[] = [];
  const contacts: AudienceChoice[] = [];
  for (const org of organisations) {
    const count = org.contacts.length;
    companies.push({
      id: org.id,
      name: org.name,
      badge: count === 1 ? "1 Kontakt" : count + " Kontakte",
    });
    const covered = selected.has(org.id);
    for (const contact of org.contacts) {
      contacts.push({
        id: contact.id,
        name: contact.displayName.trim() || "Kontakt ohne Namen",
        detail: org.name,
        badge: contact.isPrimary ? "Hauptkontakt" : undefined,
        covered,
        locked: covered && !direct.has(contact.id),
      });
    }
  }
  return { companies, contacts };
}

export function choiceSummary(ids: string[], options: { id: string; name: string }[]) {
  const names = selectedOptionNames(ids, options).slice(0, 3);
  if (!names.length) return ids.length ? `${ids.length} nicht geladen` : "";
  const rest = ids.length - names.length;
  return names.join(", ") + (rest ? ` (+${rest})` : "");
}

export function sponsorSummary(orgIds: string[], contactIds: string[], choices: ReturnType<typeof sponsorChoices>) {
  return [
    orgIds.length ? "Organisationen · " + choiceSummary(orgIds, choices.companies) : "",
    contactIds.length ? "Direkt · " + choiceSummary(contactIds, choices.contacts) : "",
  ].filter(Boolean).join(" / ") || "Keine Empfänger ausgewählt";
}
