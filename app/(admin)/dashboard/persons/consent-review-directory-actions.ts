"use server";
import { getActiveTenantId } from "@/lib/tenants/active-tenant";
import { campaignConsentDependencies } from "@/lib/consent/campaign-review-access";
import { parseCampaignDirectoryInput, readCampaignReviewDirectory } from "@/lib/consent/campaign-review-directory";

/** Only the existing People + contact + consent link-issue scope may read this
 * picker; never accept a tenant or permission claim from the browser. */
export async function readConsentReviewDirectory(input: unknown) {
  try {
    const filter = parseCampaignDirectoryInput(input);
    const tenantId = await getActiveTenantId();
    if (!tenantId) return { ok: false as const };
    const deps = campaignConsentDependencies(tenantId);
    const actor = await deps.authorize("ISSUE_LINK");
    if (!actor || actor.tenantId !== tenantId) return { ok: false as const };
    const page = await readCampaignReviewDirectory(tenantId, filter);
    const current = await deps.authorize("ISSUE_LINK");
    if (current?.tenantId !== tenantId || current.actorPersonId !== actor.actorPersonId) return { ok: false as const };
    return { ok: true as const, ...page };
  } catch {
    return { ok: false as const };
  }
}
