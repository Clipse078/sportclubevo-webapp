/** Reusable, tenant-neutral draft starters. No context data or permissions are copied. */
export const DOCUMENTATION_PAGE_TEMPLATES = [
  { id: "blank", label: "Leere Seite", sections: [] },
  { id: "meeting", label: "Sitzungsprotokoll", sections: ["Datum und Teilnehmende", "Traktanden", "Beschlüsse", "Aufgaben und Verantwortliche", "Nächster Termin"] },
  { id: "process", label: "Prozessbeschreibung", sections: ["Zweck und Geltungsbereich", "Verantwortlichkeiten", "Ablauf", "Kontrollen und Ausnahmen", "Weiterführende Informationen"] },
  { id: "handover", label: "Übergabe", sections: ["Aufgabenbereich", "Aktueller Stand", "Offene Aufgaben", "Wichtige Kontakte", "Nächste Schritte"] },
  { id: "policy", label: "Richtlinie", sections: ["Ziel und Geltungsbereich", "Grundsätze", "Verantwortlichkeiten", "Umsetzung", "Überprüfung"] },
] as const;
export type DocumentationPageTemplateId = typeof DOCUMENTATION_PAGE_TEMPLATES[number]["id"];

export function parseDocumentationPageTemplate(value: unknown): DocumentationPageTemplateId | null {
  if (value === undefined) return "blank";
  return DOCUMENTATION_PAGE_TEMPLATES.find(item => item.id === value)?.id ?? null;
}

export function documentationTemplateSections(id: DocumentationPageTemplateId): readonly string[] {
  return DOCUMENTATION_PAGE_TEMPLATES.find(item => item.id === id)?.sections ?? [];
}
