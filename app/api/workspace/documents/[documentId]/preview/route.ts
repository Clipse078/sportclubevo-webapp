/**
 * GET /api/workspace/documents/[documentId]/preview
 *
 * Returns a tenant-scoped Workspace document for inline browser display.
 *
 * Differences from the /download route:
 *   - Content-Disposition is always "inline" — the browser renders in place.
 *   - Only image/* and application/pdf are served inline; other types are
 *     redirected to the /download endpoint.
 *
 * Permission: WORKSPACE_VIEW
 */

export const runtime = "nodejs";

import { NextResponse } from "next/server";
import {isArticlePhotoMime} from "@/lib/club-operations/article-photo";
import {cleanDevelopmentReferenceVersionWhere} from "@/lib/workspace/reference/clean-reference-version";

import { PERMISSIONS } from "@/lib/permissions/permissions";
import { matchesWorkspaceDeliveryTenant } from "@/lib/workspace/access/document-delivery-scope";
import { getTenantFromSession } from "@/lib/tenants/queries";
import { WorkspaceAuthorizationError } from "@/lib/workspace/access/workspace-authorization";
import { assertWorkspaceDocumentReadWithOptionalBreakGlass } from "@/lib/workspace/governance/workspace-governance-read-authorization";
import { requireWorkspaceApiActor } from "@/lib/workspace/workspace-api-actor";
import {
  getWorkspaceDocumentVersionForDownload,
  WorkspaceDocumentVersionAccessError,
} from "@/lib/workspace/document-version-access-service";
import { isWorkspaceInlinePreviewSupported, matchesWorkspaceInlinePreviewMime, workspaceInlinePreviewMime } from "@/lib/workspace/storage/preview-policy";
import {
  assertWorkspaceVersionSafeForDelivery,
  WorkspaceContentDeliveryBlockedError,
} from "@/lib/workspace/malware-scan/content-delivery-gate";
import { cancelWorkspaceContentStream, revalidateWorkspaceContentDelivery } from "@/lib/workspace/access/revalidate-content-delivery";
import { prisma } from "@/lib/db/prisma";
import { getWorkspaceStorageProvider } from "@/lib/workspace/upload-storage";
import { resolveWorkspaceVersionIdQuery } from "@/lib/workspace/version/version-query";

function privateJson(body: object, init: {status:number}) {
  return NextResponse.json(body, { ...init, headers: { "Cache-Control":"private, no-store", "X-Content-Type-Options":"nosniff" } });
}

function safeFilename(raw: string): string {
  return raw.replace(/[^\w.\-]/g, "_").slice(0, 200);
}

type Params = {
  params: Promise<{
    documentId: string;
  }>;
};

export async function GET(
  request: Request,
  { params }: Params,
) {
  const access = await requireWorkspaceApiActor(
    PERMISSIONS.WORKSPACE_VIEW,
  );

  if (!access.ok) {
    return privateJson(
      { error: access.error },
      { status: access.status },
    );
  }

  const sessionTenantId = access.tenantId;

  const tenant = await getTenantFromSession(sessionTenantId);

  if (!tenant || !matchesWorkspaceDeliveryTenant(access, tenant)) {
    return privateJson(
      { error: "Tenant nicht gefunden." },
      { status: 404 },
    );
  }

  const { documentId } = await params;
  const query=new URL(request.url).searchParams;
  const photoValues=query.getAll("materialPhoto");
  const strictPhoto=photoValues.length===1&&photoValues[0]==="1";
  const versionQuery = resolveWorkspaceVersionIdQuery(query);
  if(photoValues.length&&(!strictPhoto||versionQuery.mode!=="historical"))return privateJson({error:"Vorschau ist derzeit nicht verfügbar."},{status:404});

  if (versionQuery.mode === "invalid") {
    return privateJson(
      { error: "Dokument nicht gefunden." },
      { status: 404 },
    );
  }

  const versionId =
    versionQuery.mode === "historical" ? versionQuery.versionId : null;

  try {
    await assertWorkspaceDocumentReadWithOptionalBreakGlass({
      actor: access.actor,
      documentId,
      operation: "PREVIEW",
      breakGlass: strictPhoto?"disallowed":"allowed",
    });
  } catch (error) {
    if (error instanceof WorkspaceAuthorizationError) {
      return privateJson(
        { error: "Dokument nicht gefunden." },
        { status: 404 },
      );
    }
    throw error;
  }

  try {
    let document;

    try {
      document = await getWorkspaceDocumentVersionForDownload({
        tenantId: tenant.id,
        actorUserId: access.actorUserId,
        documentId,
        versionId,
      });
    } catch (error) {
      if (error instanceof WorkspaceDocumentVersionAccessError) {
        return privateJson(
          { error: "Dokument nicht gefunden." },
          { status: 404 },
        );
      }
      throw error;
    }

    if (!document) {
      return privateJson(
        { error: "Dokument nicht gefunden." },
        { status: 404 },
      );
    }

    const pinnedVersionId=document.versionId;
    const photoActive=async()=>!strictPhoto||Boolean(await prisma.workspaceDocumentVersion.findFirst({where:{...cleanDevelopmentReferenceVersionWhere(tenant.id),id:pinnedVersionId,documentId},select:{id:true}}));
    if(strictPhoto&&(!isArticlePhotoMime(document.mimeType,document.sizeBytes)||!await photoActive()))return privateJson({error:"Vorschau ist derzeit nicht verfügbar."},{status:404});
    try {
      await assertWorkspaceVersionSafeForDelivery(prisma, {
        tenantId: tenant.id,
        workspaceDocumentVersionId: document.versionId,
        documentId: document.documentId,
        operation: "PREVIEW",
        actorUserId: access.actorUserId,
        ...(strictPhoto?{requireCleanScan:true as const}:{}),
      });
    } catch (error) {
      if (error instanceof WorkspaceContentDeliveryBlockedError) {
        return privateJson(
          { error: "Vorschau ist derzeit nicht verfügbar." },
          { status: 403 },
        );
      }
      throw error;
    }

    if (!isWorkspaceInlinePreviewSupported(document.mimeType)) {
      const downloadUrl = versionId
        ? `/api/workspace/documents/${encodeURIComponent(documentId)}/download?versionId=${encodeURIComponent(versionId)}`
        : `/api/workspace/documents/${encodeURIComponent(documentId)}/download`;
      const redirect = NextResponse.redirect(new URL(downloadUrl, request.url));
      redirect.headers.set("Cache-Control", "private, no-store");
      return redirect;
    }

    const versionStorageProvider = getWorkspaceStorageProvider(
      document.storageProvider,
    );

    const downloadResult = await versionStorageProvider.download({
      storageReference: document.storageKey,
      filename: document.filename,
      mimeType: document.mimeType,
    });

    if (!downloadResult.ok) {
      return privateJson(
        { error: downloadResult.error },
        { status: downloadResult.status },
      );
    }

    // Reject storage MIME drift before any inline bytes can reach the browser.
    if (!matchesWorkspaceInlinePreviewMime(document.mimeType, downloadResult.contentType)||strictPhoto&&downloadResult.sizeBytes!==document.sizeBytes) {
      cancelWorkspaceContentStream(downloadResult.stream);
      return privateJson({error:"Vorschau ist derzeit nicht verfügbar."},{status:415});
    }
    try {
      if (!await revalidateWorkspaceContentDelivery(access,tenant,documentId,"PREVIEW",strictPhoto)||!await photoActive()) {
        cancelWorkspaceContentStream(downloadResult.stream);
        return privateJson({error:"Dokument nicht gefunden."},{status:404});
      }
      await assertWorkspaceVersionSafeForDelivery(prisma, {
        tenantId:tenant.id,workspaceDocumentVersionId:document.versionId,documentId:document.documentId,
        operation:"PREVIEW", actorUserId:access.actorUserId,...(strictPhoto?{requireCleanScan:true as const}:{}),
      });
    } catch(error) {
      cancelWorkspaceContentStream(downloadResult.stream);
      if (error instanceof WorkspaceContentDeliveryBlockedError) return privateJson({error:"Vorschau ist derzeit nicht verfügbar."},{status:403});
      throw error;
    }
    const headers = new Headers({
      "Cache-Control": "private, no-store",
      "Content-Disposition": `inline; filename="${safeFilename(document.filename)}"`,
      "Content-Type": workspaceInlinePreviewMime(document.mimeType)!,
      "Cross-Origin-Resource-Policy": "same-origin",
      "Content-Security-Policy": "frame-ancestors 'self'",
      "X-Content-Type-Options": "nosniff",
    });

    if (
      Number.isSafeInteger(downloadResult.sizeBytes) &&
      downloadResult.sizeBytes >= 0
    ) {
      headers.set(
        "Content-Length",
        String(downloadResult.sizeBytes),
      );
    }

    return new Response(downloadResult.stream, {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error(
      "[workspace-preview] document preview failed",
      error,
    );

    return privateJson(
      { error: "Vorschau konnte nicht geladen werden." },
      { status: 500 },
    );
  }
}
