import "server-only";
import { publicationPurposeBlock } from "./publication-purpose";
import { hasRestrictedSavedAudience, UNSUPPORTED_SAVED_AUDIENCE } from "@/lib/communication/zielgruppen/saved-sponsor-scope";

/** Recheck stored group rules at the server publication boundary, including
 * already-ready drafts and email attempts made before a group changed. */
export async function resolvedPublicationPurposeBlock(tenantId: string, meta: unknown, audience: unknown) {
  const direct = publicationPurposeBlock(meta, audience);
  if (direct) return direct;
  return await hasRestrictedSavedAudience(tenantId, audience)
    ? { code: "SAVED_AUDIENCE_RESTRICTED", message: UNSUPPORTED_SAVED_AUDIENCE }
    : null;
}
