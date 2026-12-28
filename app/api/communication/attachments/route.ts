import { composerUploadsAvailable, UPLOAD_PAUSED } from "@/lib/communication/composer-upload-policy";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { privateInboxJson } from "@/lib/communication/inbox/private-response";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { resolveRequestAnyPermission } from "@/lib/permissions/resolve-request-any-permission";
import {
  createUploadedAttachment,
  CommunicationAttachmentServiceError,
} from "@/lib/communication/attachment-service";
import {
  CommunicationAttachmentValidationError,
  MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES,
} from "@/lib/communication/attachment-validation";
import { canStageComposerAttachment, isComposerAttachmentPurpose, COMMUNICATION_ATTACHMENT_UPLOAD_PERMISSIONS } from "@/lib/communication/attachment-upload-permissions";
import { toPublicCommunicationAttachment } from "@/lib/communication/attachment-public-dto";

export const runtime = "nodejs";

function errorResponse(error: unknown) {
  if (error instanceof CommunicationAttachmentValidationError) {
    return privateInboxJson(
      { error: error.message },
      error.code === "FILE_TOO_LARGE" ? 413 : 400,
    );
  }
  if (error instanceof CommunicationAttachmentServiceError) {
    const status =
      error.code === "FORBIDDEN"
        ? 403
        : error.code === "STORAGE_FAILED" || error.code === "PERSISTENCE_FAILED"
          ? 502
          : 400;
    return privateInboxJson({ error: error.message }, status);
  }
  console.error("Communication attachment upload failed.");
  return privateInboxJson(
    { error: "Die Datei konnte nicht gespeichert werden." },
    500,
  );
}

export async function POST(request: NextRequest) {
  try {
    const tenant = await getActiveTenant();
    if (!tenant) return privateInboxJson({ error: "Nicht authentifiziert." }, 401);
    const access = await resolveRequestAnyPermission(COMMUNICATION_ATTACHMENT_UPLOAD_PERMISSIONS, tenant.id);
    if (access.kind !== "granted") {
      return privateInboxJson({ error: "Nicht autorisiert." }, access.kind === "unauthenticated" ? 401 : 403);
    }
    const actorUserId = access.session.user.effectiveUserId ?? access.session.user.id;
    if (!actorUserId) return privateInboxJson({ error: "Nicht autorisiert." }, 403);
    // First check scope before parsing a potentially large multipart body.
    const effective = await readFreshRecordSources(prisma, { tenantId: tenant.id, tenantKey: tenant.key, userId: actorUserId });
    if (!effective || !canStageComposerAttachment(effective, null)) {
      return privateInboxJson({ error: "Nicht autorisiert." }, 403);
    }
    if (!composerUploadsAvailable()) return privateInboxJson({ error: UPLOAD_PAUSED }, 503);
    const formData = await request.formData();
    const values = formData.getAll("purpose");
    const purpose = values[0] ?? null;
    if (values.length > 1 || (purpose !== null && !isComposerAttachmentPurpose(purpose))) {
      return privateInboxJson({ error: "Ungültiger Verwendungszweck." }, 400);
    }
    if (!canStageComposerAttachment(effective, purpose)) {
      return privateInboxJson({ error: "Nicht autorisiert." }, 403);
    }
    const files = formData.getAll("file");
    if (files.length !== 1 || !(files[0] instanceof File)) {
      return privateInboxJson(
        { error: "Bitte genau eine Datei auswählen." },
        400,
      );
    }
    const file = files[0];
    if (file.size > MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES) {
      return privateInboxJson(
        { error: "Die Datei überschreitet 10 MiB." },
        413,
      );
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    const current = await readFreshRecordSources(prisma, { tenantId: tenant.id, tenantKey: tenant.key, userId: actorUserId });
    if (!current || !canStageComposerAttachment(current, purpose)) {
      return privateInboxJson({ error: "Nicht autorisiert." }, 403);
    }
    const attachment = await createUploadedAttachment({
      tenantId: tenant.id,
      actorUserId,
      filename: file.name,
      declaredContentType: file.type,
      buffer,
      ingestionMetadata: { source: "COMMUNICATION_COMPOSER" },
    });

    return privateInboxJson(
      {
        attachment: toPublicCommunicationAttachment({
          id: attachment.id,
          filename: attachment.sanitizedFilename,
          contentType: attachment.contentType,
          sizeBytes: attachment.sizeBytes,
          lifecycleStatus: attachment.lifecycleStatus,
          scanStatus: attachment.scanStatus,
        }),
      },
      201,
    );
  } catch (error) {
    return errorResponse(error);
  }
}
