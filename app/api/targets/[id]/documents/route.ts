import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";
import { hasWorkspaceTenantViewCapability } from "@/lib/workspace/access/workspace-authorization";
import { downloadWorkspaceDocument, WorkspaceDocumentDownloadServiceError } from "@/lib/workspace/document-download-service";
import { getWorkspaceAttachmentContentDisposition } from "@/lib/workspace/upload-types";
import {
  canLinkTargetDocuments, createTargetDocumentScope, findTargetDownloadVersion, linkTargetDocumentVersion,
  listTargetDocuments, searchTargetDocumentOptions,
} from "@/lib/targets/target-document-references";

type RouteContext = { params: Promise<{ id: string }> };
const privateHeaders = { "Cache-Control": "private, no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: privateHeaders });
}

function privateResponse(response: Response) {
  response.headers.set("Cache-Control", privateHeaders["Cache-Control"]);
  return response;
}

function validId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

async function authorize(targetId: string, write: boolean) {
  const access = await requireStrategicApiContext(write
    ? [PERMISSIONS.TARGETS_MANAGE]
    : [PERMISSIONS.TARGETS_VIEW, PERMISSIONS.TARGETS_MANAGE]);
  if (!access.ok) return { ok: false as const, response: privateResponse(access.response) };
  const { actor, actorUserId, tenantId } = access.context;
  if (!hasWorkspaceTenantViewCapability(actor.permissionKeys)) {
    return { ok: false as const, response: json({ error: "Dokumente sind nicht verfügbar." }, 403) };
  }
  if (write) {
    const user = (await auth())?.user;
    if (user?.id !== actorUserId || user.activeTenantId !== tenantId || user.isImpersonating ||
      (user.effectiveUserId && user.effectiveUserId !== actorUserId) ||
      (user.actorUserId && user.actorUserId !== actorUserId)) {
      return { ok: false as const, response: json({ error: "Eine eigene Vereinssitzung ist erforderlich." }, 403) };
    }
  }
  const goal = await requireTargetAccess({ actor, id: targetId, access: write ? "write" : "read" });
  if (!goal.ok) return { ok: false as const, response: privateResponse(goal.response) };
  if (write && !await canLinkTargetDocuments(tenantId, targetId)) {
    return { ok: false as const, response: json({ error: "Ziel oder Strategie ist abgeschlossen. Dokumente sind schreibgeschützt." }, 409) };
  }
  return { ok: true as const, context: access.context };
}

export async function GET(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const query = new URL(request.url).searchParams;
  const search = query.get("q");
  const reference = query.get("reference");
  const rawOffset = query.get("offset");
  if (!validId(id) || query.size > 1 || (query.size === 1 && search === null && reference === null && rawOffset === null) ||
    (search !== null && (search.trim().length < 2 || search.length > 100)) ||
    (reference !== null && !validId(reference)) || (rawOffset !== null && !/^\d{1,4}$/.test(rawOffset))) {
    return json({ error: "Eingaben prüfen." }, 400);
  }
  try {
    const access = await authorize(id, search !== null);
    if (!access.ok) return access.response;
    const scope = await createTargetDocumentScope(access.context);
    if (search !== null) return json(await searchTargetDocumentOptions(scope, search.trim()));
    if (reference === null) return json(await listTargetDocuments(scope, id, Number(rawOffset ?? 0)));

    const version = await findTargetDownloadVersion(scope, id, reference);
    if (!version) return json({ error: "Datei ist nicht verfügbar." }, 404);
    const download = await downloadWorkspaceDocument({
      tenantId: scope.tenantId,
      actorUserId: scope.actorUserId,
      documentId: version.documentId,
      versionId: version.id,
      requireCleanScan: true,
    });
    return new Response(download.stream, {
      headers: {
        ...privateHeaders,
        "Content-Type": "application/octet-stream",
        "Content-Disposition": getWorkspaceAttachmentContentDisposition(download.filename),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof WorkspaceDocumentDownloadServiceError) {
      return json({ error: "Datei ist nicht verfügbar." }, 404);
    }
    return json({ error: "Dokumente konnten nicht geladen werden." }, 503);
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") ?? "")) {
    return json({ error: "JSON ist erforderlich." }, 415);
  }
  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!validId(id) || !body || typeof body !== "object" || Object.keys(body).length !== 1 || !validId(body.versionId)) {
    return json({ error: "Eingaben prüfen." }, 400);
  }
  try {
    const access = await authorize(id, true);
    if (!access.ok) return access.response;
    const scope = await createTargetDocumentScope(access.context);
    const saved = await linkTargetDocumentVersion(scope, id, body.versionId);
    return saved
      ? json({ ok: true })
      : json({ error: "Datei ist nicht verfügbar." }, 404);
  } catch {
    return json({ error: "Verknüpfung konnte nicht gespeichert werden. Bitte erneut versuchen." }, 503);
  }
}
