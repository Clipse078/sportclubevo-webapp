import { getTenantClubCrestUrlCached } from "@/lib/server/request-cache";
import { fallback, type Appearance } from "./theme";

export async function invoiceAppearance(tenant: {
  id: string;
  primaryColor: string | null;
  secondaryColor: string | null;
}): Promise<Appearance> {
  const safe = (value: string | null, base: string) =>
    value && /^#[0-9a-f]{6}$/i.test(value) ? value : base;
  const defaults = {
    primary: safe(tenant.primaryColor, fallback.primary),
    secondary: safe(tenant.secondaryColor, fallback.secondary),
  };
  const url = await getTenantClubCrestUrlCached(tenant.id);
  if (!url) return { ...defaults, logo: null, unavailable: false };
  try {
    const { loadTenantPublicationLogo } = await import("@/lib/finance/artifacts/finance-publication-pdf/publication-pdf-images");
    const asset = await loadTenantPublicationLogo(url, true);
    if (asset)
      return {
        ...defaults,
        logo:
          "data:image/png;base64," +
          Buffer.from(asset.bytes).toString("base64"),
        unavailable: false,
      };
  } catch {
    // An invalid asset must never cause a fallback to another club.
  }
  return { ...defaults, logo: null, unavailable: true };
}
