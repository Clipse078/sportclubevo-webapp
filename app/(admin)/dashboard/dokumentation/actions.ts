"use server";

import { redirect } from "next/navigation";
import { parseDocumentationPageTemplate } from "@/lib/tenant-documentation/page-templates";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireTenantDocumentationApiActor } from "@/lib/tenant-documentation/tenant-documentation-api-actor";
import { initializeDocumentation } from "@/lib/tenant-documentation/page-tree-service";

export async function createInitialDocumentationPageAction(_state: string | null, data: FormData): Promise<string | null> {
  const access = await requireTenantDocumentationApiActor(PERMISSIONS.TENANT_DOCUMENTATION_MANAGE);
  if (!access.ok || !access.permissionKeys.includes(PERMISSIONS.TENANT_DOCUMENTATION_EDIT)
    || !access.permissionKeys.includes(PERMISSIONS.TENANT_DOCUMENTATION_VIEW)
    || access.actorUserId !== access.session.user.id) return "Keine Berechtigung zur Einrichtung.";
  const title = data.get("title");
  if (typeof title !== "string" || !title.trim() || title.trim().length > 120) return "Bitte einen Seitentitel mit höchstens 120 Zeichen eingeben.";
  const templateId = parseDocumentationPageTemplate(data.get("templateId") ?? undefined);
  if (templateId === null) return "Ungültige Seitenvorlage.";
  let pageId: string;
  try {
    const page = templateId === "blank" ? await initializeDocumentation(access.actor, title) : await initializeDocumentation(access.actor, title, templateId);
    pageId = page.id;
  } catch {
    return "Die Dokumentation konnte nicht eingerichtet werden. Bitte die Seite neu laden oder die Club-Administration kontaktieren.";
  }
  redirect(`/dashboard/dokumentation/p/${encodeURIComponent(pageId)}?edit=1`);
}
