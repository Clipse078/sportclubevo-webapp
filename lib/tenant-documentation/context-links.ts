export const DOCUMENTATION_CONTEXT_TYPES = [
  { id: "org", label: "Organisation", linkLabel: "Organisationseinheit öffnen" },
  { id: "team", label: "Team", linkLabel: "Team öffnen" },
  { id: "strategy", label: "Strategie", linkLabel: "Strategie öffnen" },
  { id: "goal", label: "Ziel", linkLabel: "Ziel öffnen" },
  { id: "task", label: "Aufgabe", linkLabel: "Aufgabe öffnen" },
  { id: "meeting", label: "Sitzung", linkLabel: "Sitzung öffnen" },
] as const;
export type DocumentationContextType = typeof DOCUMENTATION_CONTEXT_TYPES[number]["id"];
export type DocumentationContextOption = { id: string; label: string };
export function parseDocumentationContextType(value: string | null): DocumentationContextType | null {
  return DOCUMENTATION_CONTEXT_TYPES.find(item => item.id === value)?.id ?? null;
}
export function documentationContextHref(type: DocumentationContextType, id: string): string {
  return "/api/tenant-documentation/context-links?" + new URLSearchParams({type,id});
}
