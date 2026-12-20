/** Keeps multipart Server Action payloads below the existing default body limit. */
export const CLUBCORNER_UPLOAD_LIMIT=750000;

/** Independent limits for assignments and distinct player contact snapshots per person. */
export const CLUBCORNER_ENTRY_LIMIT=36;
export const CLUBCORNER_LIMIT_REASONS={
 "assignment-limit":`Mehr als ${CLUBCORNER_ENTRY_LIMIT} Team- und Funktionszuordnungen. Bitte Quelldaten prüfen.`,
 "contact-source-limit":`Mehr als ${CLUBCORNER_ENTRY_LIMIT} unterschiedliche Kontaktdatensätze. Bitte Quelldaten prüfen.`
};
export type ClubcornerSelection="all"|"active"|"staff"|"contacts";
export function clubcornerSelection(value:unknown,hold:unknown):ClubcornerSelection{
 if(value===undefined||value==="all")return "all";
 if(hold===true&&(value==="active"||value==="staff"||value==="contacts"))return value;
 throw Error("Invalid Clubcorner hold review");
}
export const CLUBCORNER_SELECTION_REASONS={
 "no-active-role":"Keine aktive Mitgliedschaft oder Funktion im Export",
 "outside-staff-selection":"Ausserhalb der gewählten Vereinsfunktionen",
 "identity:existing-name-needs-review":"Gleicher Name im Verein. Geburtsdatum und Identität prüfen."
};
