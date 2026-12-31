/** Search intent only. Never use as a substitute for source-specific access checks. */
export const scopes = {
  person: "people", personen: "people", team: "teams", teams: "teams",
  organisation: "orgUnits", organisationseinheit: "orgUnits", organisationseinheiten: "orgUnits",
  ziel: "goals", ziele: "goals", strategie: "strategies", strategien: "strategies",
  aufgabe: "tasks", aufgaben: "tasks", dokument: "documents", dokumente: "documents", ordner: "folders",
  sitzung: "meetings", sitzungen: "meetings",
  termin: "events", termine: "events", sponsor: "sponsors", sponsoren: "sponsors",
  rechnung: "invoices", rechnungen: "invoices",
} as const;

export function foldSearch(value: string) {
  return value.toLocaleLowerCase("de-CH").normalize("NFKD").replace(/\p{M}/gu, "")
    .replace(/ß/g, "ss").replace(/([aou])e/g, "$1").trim().replace(/\s+/g, " ");
}

type Intent = {
  text: string;
  action: boolean;
  reference?: string;
  scope?: typeof scopes[keyof typeof scopes];
  owner?: "me";
  status?: "offen" | "aktiv" | "abgeschlossen" | "backlog";
  team?: string;
  when?: "heute" | "morgen";
};

export function parseSearch(raw: string): Intent {
  const query = raw.trim().slice(0, 180);
  if (query.startsWith(">")) return { action: true, text: query.slice(1).trim() };
  const exact = /^sce[ -]?(\d{1,19})$/i.exec(query);
  if (exact) return { action: false, text: "", reference: "SCE-" + exact[1].padStart(6,"0") };

  const tenantExact = /^([a-z0-9]{2,12})-(\d+)$/i.exec(query);
  if (tenantExact) return { action: false, text: "", reference: query.toUpperCase() };

  const intent: Intent = { action: false, text: "" };
  const terms: string[] = [];
  for (const token of query.split(/\s+/)) {
    const word = token.toLocaleLowerCase("de-CH");
    const type = word.replace(/^typ:/, "");
    if (!intent.scope && Object.hasOwn(scopes,type)) {
      intent.scope = scopes[type as keyof typeof scopes];
    } else if (word === "meine" || word === "bei:mir") intent.owner = "me";
    else if (word === "heute" || word === "morgen") intent.when = word;
    else if (/^team:.+/.test(word)) intent.team = token.slice(5);
    else if (word === "offenen" || word === "offene" || word === "status:offen") intent.status = "offen";
    else if (word === "status:aktiv") intent.status = "aktiv";
    else if (word === "status:abgeschlossen") intent.status = "abgeschlossen";
    else if (word === "status:backlog") intent.status = "backlog";
    else terms.push(token);
  }
  intent.text = terms.join(" ");
  return intent;
}

/** Whole numeric team codes avoid F2 → F12 or F20. Apply only to authorised candidates. */
export function matchesSearchTerms(title: string, query: string) {
  const words = foldSearch(title).split(/[^\p{L}\p{N}]+/u);
  return foldSearch(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean).every(term =>
    words.some(word => /\d/.test(term) ? word === term : word.startsWith(term)));
}
