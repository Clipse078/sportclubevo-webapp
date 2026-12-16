import { cache } from "react";
import { requireTenant } from "@/lib/tenants/require-tenant";

// Share the active-club lookup only within a render, keyed by the exact URL slug.
// Membership and permissions remain checked by the page. Writes resolve afresh.
export const readRegistrationTenant = cache((slug: string) => requireTenant(slug));
