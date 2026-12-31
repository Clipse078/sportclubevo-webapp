import { NextRequest, NextResponse } from "next/server";

import { PERMISSIONS } from "@/lib/permissions/permissions";
import { evaluateWorkspaceDocumentMove } from "@/lib/workspace/access/document-move-authorization";
import { isAllowedWorkspaceDocumentMoveOutcome } from "@/lib/workspace/access/move-impact";
import { requireWorkspaceApiActor } from "@/lib/workspace/workspace-api-actor";
import { assertWorkspaceDocumentEdit } from "@/lib/workspace/workspace-resource-guards";
import { WorkspaceAuthorizationError } from "@/lib/workspace/access/workspace-authorization";

type RouteContext = { params: Promise<{ documentId: string }> };

export async function POST(request: NextRequest, context: RouteContext) {
  const access = await requireWorkspaceApiActor(PERMISSIONS.WORKSPACE_MANAGE);
  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  const { documentId } = await context.params;
  const id = documentId?.trim();
  if (!id) {
    return NextResponse.json({ error: "Dokument-ID fehlt." }, { status: 400 });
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

  if (expectedSourceFolderId !== undefined) {
    // Do not expose stale-source metadata to an actor who cannot edit the document.
    try {
      assertWorkspaceDocumentEdit(access.actor, id);
    } catch (error) {
      if (error instanceof WorkspaceAuthorizationError) return NextResponse.json({ allowed: false, error: "Dokument nicht gefunden." }, { status: 404 });
      throw error;
    }
  }

  // Use the existing access evaluator first; never reveal source metadata on a denied move.
  const result = evaluateWorkspaceDocumentMove({
    actor: access.actor,
    documentId: id,
    newFolderId,
  });

  if (expectedSourceFolderId !== undefined &&
      isAllowedWorkspaceDocumentMoveOutcome(result.impact.outcome) &&
      access.actor.graph.documents.get(id)?.folderId !== expectedSourceFolderId) {
    return NextResponse.json({ allowed: false, error: "Quellordner geändert." }, { status: 409 });
  }

  return NextResponse.json(
    {
      impact: result.impact,
      allowed: isAllowedWorkspaceDocumentMoveOutcome(result.impact.outcome),
      message: result.message ?? null,
    },
    { status: 200 },
  );
}
