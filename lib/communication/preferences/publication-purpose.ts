import type { Prisma } from "@prisma/client";
import type { CommunicationAudienceSpec } from "@/lib/communication/platform/audience/zielgruppe-definition";
import { sponsorSelectorsAreEmpty } from "@/lib/sponsoring/sponsor-audience-selectors";

export type PublicationPurpose = "CLUB_INFORMATION" | "PARTNER_ADVERTISING";

export const publicationPurposeLabel: Record<PublicationPurpose, string> = {
  CLUB_INFORMATION: "Vereinsinformation",
  PARTNER_ADVERTISING: "Partnerwerbung",
};

export const PARTNER_DRAFT_NOTICE = "Partnerwerbung kann als Entwurf gespeichert werden. Freigabe und Versand sind gesperrt.";
export const SPONSOR_AUDIENCE_NOTICE = "Sponsor-Zielgruppen bleiben bis zur Freigabe auf Entwürfe beschränkt.";

export function isPublicationPurpose(value: unknown): value is PublicationPurpose {
  return value === "CLUB_INFORMATION" || value === "PARTNER_ADVERTISING";
}

export function readPublicationPurpose(meta: unknown): PublicationPurpose | null | undefined {
  if (!meta || typeof meta !== "object" || !Object.hasOwn(meta, "purpose")) return undefined;
  const { purpose } = meta as { purpose: unknown };
  return isPublicationPurpose(purpose) ? purpose : null;
}

export function withPublicationPurpose(meta: Prisma.JsonValue | Prisma.InputJsonValue | null | undefined, purpose: PublicationPurpose): Prisma.InputJsonObject {
  const object = meta && typeof meta === "object" && !Array.isArray(meta) ? meta : {};
  return { ...object, purpose } as Prisma.InputJsonObject;
}

export function hasSponsorAudience(audienceSpecJson: unknown): boolean {
  const audience = audienceSpecJson as Partial<CommunicationAudienceSpec> | null;
  return Array.isArray(audience?.components) && audience.components.some(component => {
    if (!component) return false;
    const sourceKey = component.domainAudience?.sourceKey;
    return !sponsorSelectorsAreEmpty(component.sponsor) ||
      typeof sourceKey === "string" && /^(sponsor|sponsoring)\./.test(sourceKey);
  });
}

export function publicationPurposeBlock(meta: unknown, audience: unknown) {
  const purpose = readPublicationPurpose(meta);
  if (purpose === null) return { code: "PUBLICATION_PURPOSE_INVALID", message: "Bitte den Zweck der Nachricht prüfen." };
  if (purpose === "PARTNER_ADVERTISING" || hasSponsorAudience(audience)) {
    return {
      code: "PARTNER_ADVERTISING_BLOCKED",
      message: purpose === "PARTNER_ADVERTISING" ? PARTNER_DRAFT_NOTICE : SPONSOR_AUDIENCE_NOTICE,
    };
  }
  return null;
}
