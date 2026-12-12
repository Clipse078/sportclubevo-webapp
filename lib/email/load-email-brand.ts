import { resolveTransactionalSceEmailLogoAbsoluteUrl } from "./resolve-transactional-sce-email-logo-url";
import { tenantEmailHeader, type EmailBrand } from "./templates/tenant-header";

export async function loadEmailBrand(tenantId: string, knownName?: string): Promise<EmailBrand> {
  const wordmark = resolveTransactionalSceEmailLogoAbsoluteUrl();
  let name = knownName ?? "";
  try {
    const { getCurrentTenantContextByIdCached, getTenantClubCrestUrlCached } = await import("@/lib/server/request-cache");
    if (!name) name = (await getCurrentTenantContextByIdCached(tenantId))?.name ?? "";
    const crest = await getTenantClubCrestUrlCached(tenantId);
    return { wordmark, name, crest };
  } catch {
    // Missing artwork must never interrupt delivery or borrow a different tenant's crest.
    return { wordmark, name };
  }
}

export async function tenantMessageHtml(tenantId: string, bodyHtml: string) {
  const header = tenantEmailHeader(await loadEmailBrand(tenantId));
  return `<div style="max-width:560px;margin:0 auto">${header}${bodyHtml}</div>`;
}
