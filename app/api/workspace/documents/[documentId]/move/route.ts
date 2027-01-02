import { NextRequest, NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getTenantFromSession } from "@/lib/tenants/queries";
import { WorkspaceAuthorizationError } from "@/lib/workspace/access/workspace-authorization";
import { assertWorkspaceDocumentEdit } from "@/lib/workspace/workspace-resource-guards";
import { requireWorkspaceApiActor } from "@/lib/workspace/workspace-api-actor";
import {
  moveWorkspaceDocument,
  WorkspaceDocumentMoveServiceError,
} from "@/lib/workspace/document-move-service";

type Params = { params: Promise<{ documentId: string }> };

function mapMoveError(error: WorkspaceDocumentMoveServiceError): number {
  switch (error.code) {
    case "INVALID_INPUT":
    case "DUPLICATE_DOCUMENT_NAME":
    case "INVALID_DESTINATION":
      return 400;
    case "DOCUMENT_NOT_FOUND":
      return 404;
    case "TENANT_FORBIDDEN":
      return 403;
    case "INVALID_LIFECYCLE_STATE":
    case "SOURCE_FOLDER_CHANGED":
      return 409;
    case "MOVE_DENIED":
      return 403;
    default:
      return 500;
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  const access = await requireWorkspaceApiActor(PERMISSIONS.WORKSPACE_MANAGE);
  if (!access.ok) {
    return NextResponse.json(
      { error: access.error },
      { status: access.status },
    );
  }

  const tenant = await getTenantFromSession(access.tenantId);
  if (!tenant) {
    return NextResponse.json({ error: "Tenant nicht gefunden." }, { status: 404 });
  }

  const { documentId } = await params;

  try {
    assertWorkspaceDocumentEdit(access.actor, documentId);
  } catch (error) {
    if (error instanceof WorkspaceAuthorizationError) {
      return NextResponse.json(
        { error: "Dokument nicht gefunden.", code: "DOCUMENT_NOT_FOUND" },
        { status: 404 },
      );
    }
    throw error;
  }

  let body: { folderId?: string | null; expectedSourceFolderId?: unknown };
  try {
    body = (await request.json()) as { folderId?: string | null; expectedSourceFolderId?: unknown };
  } catch {
    return NextResponse.json({ error: "Ungültiger JSON-Body." }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Ungültiger JSON-Body." }, { status: 400 });
  }
  const expectedSourceFolderId = body.expectedSourceFolderId;
  if (expectedSourceFolderId !== undefined && expectedSourceFolderId !== null &&
      (typeof expectedSourceFolderId !== "string" || !expectedSourceFolderId.trim() || expectedSourceFolderId.trim() !== expectedSourceFolderId)) {
    return NextResponse.json({ error: "Ungültiger Quellordner." }, { status: 400 });
  }

  if (expectedSourceFolderId !== undefined &&
      (typeof body.folderId !== "string" || !body.folderId.trim() || body.folderId.trim() !== body.folderId || body.folderId === expectedSourceFolderId)) {
    return NextResponse.json({ error: "Ungültiger Zielordner." }, { status: 400 });
  }

  const newFolderId =
    typeof body.folderId === "string" && body.folderId.trim()
      ? body.folderId.trim()
      : null;

  try {
    const result = await moveWorkspaceDocument({
      tenantId: tenant.id,
      actorUserId: access.actorUserId,
      actor: access.actor,
      documentId,
      newFolderId,
      expectedSourceFolderId,
    });
    return NextResponse.json({ success: true, document: result });
  } catch (error) {
    if (error instanceof WorkspaceDocumentMoveServiceError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: mapMoveError(error) },
      );
    }
    throw error;
  }
}
