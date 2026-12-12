import { buildPersonalInboxFilterHref, parsePersonalInboxFilter } from "@/lib/personal-actions/aufgaben-scope";
import { buildMeinProgrammHref, parseMeinProgrammUrlState, MEIN_PROGRAMM_BASE_PATH } from "@/lib/personal-agenda/mein-programm-url";
import { sanitizeInternalAppReturnPath } from "@/lib/navigation/safe-internal-app-return-path";

/** Only rebuild query-bearing destinations owned by the personal workspaces. */
export function resolveTaskReturnPath(raw: string | null): string | null {
  if (!raw || raw === "/dashboard") return raw;
  const [path, query] = raw.split("?", 2);
  if (!query) return sanitizeInternalAppReturnPath(raw);
  const params = new URLSearchParams(query);
  if (path === "/dashboard/aufgaben") {
    const inbox = buildPersonalInboxFilterHref(parsePersonalInboxFilter(params.get("filter") ?? undefined));
    return raw === inbox ? inbox : null;
  }
  if (path !== MEIN_PROGRAMM_BASE_PATH) return null;

  const state = parseMeinProgrammUrlState(Object.fromEntries(params));
  const day = params.get("tag");
  if (state.view !== "kalender" || !state.month || !day ||
      !/^\d{4}-\d{2}-\d{2}$/.test(day) || !day.startsWith(state.month + "-")) return null;
  const date = new Date(day);
  if (!Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== day) return null;
  const calendar = buildMeinProgrammHref(state, {}) + "&tag=" + day;
  return raw === calendar ? calendar : null;
}

export function personalTaskReturnLabel(path: string | null) {
  if (path === "/dashboard") return "Zurück zum Dashboard";
  if (path?.startsWith("/dashboard/aufgaben?bereich=meine")) return "Zurück zu meinen Aufgaben";
  if (path?.startsWith(MEIN_PROGRAMM_BASE_PATH + "?")) return "Zurück zum Kalender";
  return null;
}
