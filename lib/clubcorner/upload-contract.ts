/** Keeps multipart Server Action payloads below the existing default body limit. */
export const CLUBCORNER_UPLOAD_LIMIT=750000;

/** Independent limits for assignments and distinct player contact snapshots per person. */
export const CLUBCORNER_ENTRY_LIMIT=36;
export const CLUBCORNER_LIMIT_REASONS={
 "assignment-limit":`Mehr als ${CLUBCORNER_ENTRY_LIMIT} Team- und Funktionszuordnungen. Bitte Quelldaten prüfen.`,
 "contact-source-limit":`Mehr als ${CLUBCORNER_ENTRY_LIMIT} unterschiedliche Kontaktdatensätze. Bitte Quelldaten prüfen.`
};
