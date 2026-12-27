/** Stable Finance hub links. Standalone legacy routes remain supported. */
export const FINANCE_HUB_WORK = [
  "fees", "invoice", "invoices", "banking", "budget", "actuals", "forecast", "commitments", "planning",
] as const;
export type FinanceHubWork = typeof FINANCE_HUB_WORK[number];
type Query = Record<string, string | string[] | undefined>;
const FIELDS = ["work", "yearId", "mode", "periodIndex", "periodStart", "periodEnd",
  "page", "lifecycle", "approval", "q", "register", "recipient", "compose", "account", "group"] as const;
export type FinanceHubQuery = Partial<Record<typeof FIELDS[number], string>>;

export function normalizeFinanceHubQuery(raw: Query): FinanceHubQuery {
  const result: FinanceHubQuery = {};
  for (const field of FIELDS) {
    const value = raw[field];
    // Repeated/ambiguous query parameters must not select a different view.
    if (typeof value === "string" && value.length > 0 && value.length <= (field === "q" ? 250 : 180)) {
      result[field] = value;
    }
  }
  return result;
}

export function resolveFinanceHubWork(requested: string | undefined, enabled: readonly FinanceHubWork[]): FinanceHubWork | null {
  return enabled.find(work => work === requested) ?? null;
}

/** Preserve the current editor and its validated URL state when embedded.
 * Direct legacy views keep their established canonical path. */
export function financeWorkspaceHref(work: FinanceHubWork, params: URLSearchParams, inline: boolean): string {
  const query = new URLSearchParams();
  // Never carry unknown parameters between editors.
  for (const field of FIELDS) {
    if (field === "work" || !params.has(field)) continue;
    const values = params.getAll(field);
    if (values.length !== 1) continue;
    const value = normalizeFinanceHubQuery({ [field]: values[0] })[field];
    if (value !== undefined) query.set(field, value);
  }
  if (inline) {
    // Keep work first to make bookmarks and read-only route contracts consistent.
    const result = new URLSearchParams({ work });
    query.forEach((value, key) => result.set(key, value));
    return "/dashboard/finance?" + result.toString() + "#finance-work";
  }
  const path = work === "fees" || work === "invoice" ? "invoices" : work;
  return "/dashboard/finance/" + path + (query.size ? "?" + query.toString() : "");
}
