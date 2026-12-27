import { loadFinanceReadIdentity, resolveFinanceIdentity } from "@/lib/finance/server/finance-identity";
import { authorize } from "./service";

// Default to fresh, non-impersonated authorization for existing action callers.
export async function invoiceContext(mode: "read" | "action" = "action") {
  const { ctx, tenant } = mode === "read"
    ? await loadFinanceReadIdentity()
    : await resolveFinanceIdentity("action");
  authorize(ctx);
  return { ctx, tenant };
}
