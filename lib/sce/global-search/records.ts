import { parseSearch } from "./query";

export type RecordKind = "strategies" | "goals" | "tasks" | "people" | "teams" | "orgUnits" | "documents" | "folders" | "meetings";
export type RecordResult = {
  kind: RecordKind;
  title: string;
  href: string;
  reference: string | null;
  status: string | null;
};

export const RECORD_LABELS: Record<RecordKind, string> = {
  strategies: "Strategie", goals: "Ziel", tasks: "Aufgabe", people: "Person", teams: "Team", orgUnits: "Organisationseinheit", documents: "Dokument", folders: "Ordner", meetings: "Sitzung",
};

// Only supported filters are executed; unsupported filters are never silently dropped.
export function recordIntent(raw: string) {
  const intent = parseSearch(raw);
  const scope = intent.scope;
  const directory = scope === "people" || scope === "teams" || scope === "orgUnits" || scope === "documents" || scope === "folders" || scope === "meetings";
  const unsupported = intent.action || !!intent.team || !!intent.when ||
    (scope != null && !Object.hasOwn(RECORD_LABELS, scope)) ||
    /(?:^|\s)[\p{L}]+:/u.test(intent.text) ||
    (directory && (!!intent.owner || !!intent.status)) ||
    (scope === "meetings" && (!!intent.reference || intent.text.trim().length < 2)) ||
    intent.status === "backlog" ||
    (intent.status === "offen" && scope !== "tasks") ||
    (intent.status === "aktiv" && (!scope || scope === "tasks"));
  const eligible = !unsupported && (
    !!intent.reference || intent.text.trim().length >= 2 ||
    !!scope && (!!intent.owner || !!intent.status)
  );
  return { ...intent, eligible, unsupported };
}

export function isRecordResult(raw: unknown): raw is RecordResult {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as RecordResult;
  if (!Object.hasOwn(RECORD_LABELS, r.kind) || typeof r.title !== "string" ||
      typeof r.href !== "string" || (r.reference !== null && typeof r.reference !== "string") ||
      (r.status !== null && typeof r.status !== "string")) return false;
  const id = "[A-Za-z0-9_-]+";
  const routes = {
    strategies: new RegExp("^/vereinsleitung/club-entwicklung\\?strategyId=" + id + "$"),
    goals: new RegExp("^/vereinsleitung/targets/" + id + "$"),
    tasks: new RegExp("^/dashboard/aufgaben/" + id + "$"),
    people: new RegExp("^/dashboard/persons/" + id + "$"),
    teams: new RegExp("^/dashboard/teams/" + id + "$"),
    orgUnits: new RegExp("^/dashboard/org-units/" + id + "$"),
    documents: new RegExp("^/dashboard/workspace\\?document=" + id + "$"),
    meetings: new RegExp("^/vereinsleitung/meetings/" + id + "$"),
    folders: new RegExp("^/dashboard/workspace\\?folder=" + id + "$"),
  };
  return routes[r.kind].test(r.href);
}
