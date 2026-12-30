import { isOwnAccountMembershipActive, type OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { prisma } from "@/lib/db/prisma";
import {
  downloadWorkspaceDocument,
  WorkspaceDocumentDownloadServiceError,
} from "@/lib/workspace/document-download-service";
import { getWorkspaceAttachmentContentDisposition } from "@/lib/workspace/upload-types";

export const PRIVATE_REFERENCE_HEADERS = { "Cache-Control": "private, no-store" } as const;

export function privateReferenceUnavailable(status = 404): Response {
  return Response.json({ error: "Datei ist nicht verfügbar." }, { status, headers: PRIVATE_REFERENCE_HEADERS });
}

export function validPrivateReferenceId(value: string | null): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

/** The caller must resolve the reference from its live business-resource and
 * Workspace access gates; no caller-supplied document or version IDs are trusted.
 * Recheck exact membership and require a fresh positive scan at storage delivery.
 */
export async function deliverCleanPrivateReference(
  scope: OwnAccountMembershipScope,
  version: { documentId: string; versionId: string } | null,
): Promise<Response> {
  if (!version || !await isOwnAccountMembershipActive(prisma, scope)) {
    return privateReferenceUnavailable();
  }
  try {
    const download = await downloadWorkspaceDocument({
      tenantId: scope.tenantId,
      actorUserId: scope.userId,
      documentId: version.documentId,
      versionId: version.versionId,
      requireCleanScan: true,
    });
    // A storage request can outlive the session that authorised it. Do not
    // disclose the response stream after that exact membership was revoked.
    if (!await isOwnAccountMembershipActive(prisma, scope)) {
      await download.stream.cancel().catch(() => undefined);
      return privateReferenceUnavailable();
    }
    return new Response(download.stream, {
      headers: {
        ...PRIVATE_REFERENCE_HEADERS,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": getWorkspaceAttachmentContentDisposition(download.filename),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return privateReferenceUnavailable(error instanceof WorkspaceDocumentDownloadServiceError ? 404 : 503);
  }
}
