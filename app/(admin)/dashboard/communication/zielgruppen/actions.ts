"use server";

import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import { ZIELGRUPPEN_VIEW_ROUTE_PERMISSIONS } from "@/lib/communication/zielgruppen/route-access";
import {
  searchRequirementAudienceOrgUnits,
  searchRequirementAudienceRoles,
  searchRequirementAudienceTeams,
} from "@/lib/requirements/audience-selector-search";
import { searchRequirementAudiencePersons } from "@/lib/requirements/person-search";
import type { ZielgruppeEditorDefinition } from "@/lib/communication/zielgruppen/editor-model";
import { previewZielgruppeRecipients } from "@/lib/communication/zielgruppen/preview-service";
import { parseBulkEmailEntries } from "@/lib/communication/external-contacts/bulk-email-parser";
import { classifyBulkEmailEntries } from "@/lib/communication/external-contacts/bulk-email-classifier";
import {
  searchCommunicationExternalContacts,
} from "@/lib/communication/external-contacts/external-contact-service";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { rethrowFrameworkControlFlow } from "@/lib/next/rethrow-framework-control-flow";

type ActionResult<T> = { ok: true; data: T } | { ok: false; message: string };

type AccessInput = { tenantId: string; tenantKey: string; userId: string };
type AccessDb = Pick<Prisma.TransactionClient, "tenantMembership" | "userRole" | "userPermissionOverride">;

async function requireCurrentAccess(input: AccessInput, mode: "VIEW" | "CONTACT_READ" | "CONTACT_WRITE", db: AccessDb = prisma) {
  const access = await readFreshRecordSources(db, input);
  const has = (key: string) => !!access && !access.denied.has(key) &&
    (access.tenant.includes(key) || access.platform.includes(key));
  const view = has(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_VIEW);
  const manage = has(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE);
  const fallback = !!access && !access.denied.has(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_VIEW) &&
    !access.denied.has(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE) &&
    TENANT_ADMINISTRATION_PERMISSIONS.some(key => access.tenant.includes(key));
  const contactManage = has(PERMISSIONS.PEOPLE_CONTACT_MANAGE);
  const contactRead = has(PERMISSIONS.PEOPLE_CONTACT_VIEW) || contactManage;
  if (!(view || manage || fallback) ||
      (mode === "CONTACT_READ" && !contactRead) ||
      (mode === "CONTACT_WRITE" && !(manage && contactManage))) throw new Error("Keine Berechtigung.");
  return { contactRead };
}

async function requireZielgruppenView(mode: "VIEW" | "CONTACT_READ" | "CONTACT_WRITE" = "VIEW") {
  const session = await requireAnyPermission(mode === "CONTACT_WRITE"
    ? [PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE] : ZIELGRUPPEN_VIEW_ROUTE_PERMISSIONS);
  const tenant = await getActiveTenant();
  if (!tenant) throw new Error("Tenant nicht gefunden.");
  const userId = session.user.effectiveUserId ?? session.user.id;
  const input = { tenantId: tenant.id, tenantKey: tenant.key, userId };
  const access = await requireCurrentAccess(input, mode);
  return { tenant, input, access, actorUserId: session.user.actorUserId ?? session.user.id };
}

function privateActionError(error: unknown, fallback: string) {
  rethrowFrameworkControlFlow(error);
  const safe = ["Keine Berechtigung.", "Ungültige Eingabe.", "Zu viele Adressen.",
    "Archivierter Kontakt kann nicht automatisch reaktiviert werden.", "Bitte ungültige E-Mail-Adressen korrigieren.",
    "Ungültige Zieldefinition.", "Berechtigungsumfang geändert. Bitte Vorschau aktualisieren."];
  return error instanceof Error && safe.includes(error.message) ? error.message : fallback;
}

function checkedEntries(raw: string) {
  if (typeof raw !== "string" || raw.length > 100_000) throw new Error("Ungültige Eingabe.");
  const rows = parseBulkEmailEntries(raw);
  if (rows.length > 200) throw new Error("Zu viele Adressen.");
  return rows;
}

export async function searchZielgruppeOrgUnitsAction(query: string): Promise<
  ActionResult<Array<{ id: string; label: string }>>
> {
  try {
    const {tenant,input} = await requireZielgruppenView();
    const rows = await searchRequirementAudienceOrgUnits(tenant.id, query);
    await requireCurrentAccess(input, "VIEW");
    return { ok: true, data: rows.map((r) => ({ id: r.orgUnitId, label: r.label })) };
  } catch (e) {
    return { ok: false, message: privateActionError(e, "Suche fehlgeschlagen.") };
  }
}

export async function searchZielgruppeTeamsAction(query: string): Promise<
  ActionResult<Array<{ id: string; label: string }>>
> {
  try {
    const {tenant,input} = await requireZielgruppenView();
    const rows = await searchRequirementAudienceTeams(tenant.id, query);
    await requireCurrentAccess(input, "VIEW");
    return { ok: true, data: rows.map((r) => ({ id: r.teamId, label: r.label })) };
  } catch (e) {
    return { ok: false, message: privateActionError(e, "Suche fehlgeschlagen.") };
  }
}

export async function searchZielgruppeRolesAction(query: string): Promise<
  ActionResult<Array<{ id: string; label: string }>>
> {
  try {
    const {tenant,input} = await requireZielgruppenView();
    const rows = await searchRequirementAudienceRoles(tenant.id, query);
    await requireCurrentAccess(input, "VIEW");
    return { ok: true, data: rows.map((r) => ({ id: r.roleId, label: r.label })) };
  } catch (e) {
    return { ok: false, message: privateActionError(e, "Suche fehlgeschlagen.") };
  }
}

export async function previewZielgruppeRecipientsAction(input: {
  definition: ZielgruppeEditorDefinition;
  page?: number;
}): Promise<
  ActionResult<Awaited<ReturnType<typeof previewZielgruppeRecipients>>>
> {
  try {
    const data = await previewZielgruppeRecipients({
      definition: input.definition,
      page: input.page,
    });
    return { ok: true, data };
  } catch (e) {
    return { ok: false, message: privateActionError(e, "Vorschau fehlgeschlagen.") };
  }
}

export async function searchZielgruppeExternalContactsAction(query: string): Promise<
  ActionResult<Array<{ id: string; label: string; description?: string | null }>>
> {
  try {
    const {tenant,input} = await requireZielgruppenView("CONTACT_READ");
    const rows = await searchCommunicationExternalContacts({
      tenantId: tenant.id,
      query,
    });
    await requireCurrentAccess(input, "CONTACT_READ");
    return { ok: true, data: rows };
  } catch (e) {
    return { ok: false, message: privateActionError(e, "Suche fehlgeschlagen.") };
  }
}

export async function classifyZielgruppeBulkEmailsAction(raw: string): Promise<
  ActionResult<Awaited<ReturnType<typeof classifyBulkEmailEntries>>>
> {
  try {
    const {tenant,input} = await requireZielgruppenView("CONTACT_READ");
    const entries = checkedEntries(raw);
    const rows = await classifyBulkEmailEntries({ tenantId: tenant.id, entries });
    await requireCurrentAccess(input, "CONTACT_READ");
    return { ok: true, data: rows };
  } catch (e) {
    return { ok: false, message: privateActionError(e, "Klassifizierung fehlgeschlagen.") };
  }
}

export async function persistZielgruppeBulkExternalContactsAction(input: {
  emails: string[];
}): Promise<ActionResult<{ externalContactIds: string[]; personIds: string[] }>> {
  try {
    const {tenant,input: authority,actorUserId} = await requireZielgruppenView("CONTACT_WRITE");
    if (!Array.isArray(input.emails) || input.emails.some(email => typeof email !== "string")) throw new Error("Ungültige Eingabe.");
    const entries = checkedEntries(input.emails.join("\n"));
    const data = await prisma.$transaction(async tx => {
      await requireCurrentAccess(authority, "CONTACT_WRITE", tx);
      const classified = await classifyBulkEmailEntries({ tenantId: tenant.id, entries }, tx);
      if (classified.some(row => row.state === "INVALID" || row.state === "POSSIBLE_TYPO")) throw new Error("Bitte ungültige E-Mail-Adressen korrigieren.");
      const externalContactIds: string[] = [];
      const personIds: string[] = [];
      for (const row of classified) {
        if (row.state === "EXISTING_PERSON" && row.personId) personIds.push(row.personId);
        else if (row.state === "EXISTING_EXTERNAL" && row.externalContactId) externalContactIds.push(row.externalContactId);
        else if (row.state === "NEW_EXTERNAL" && row.normalized) {
          // Never silently reactivate an archived address through an import.
          const existing = await tx.communicationExternalContact.findUnique({
            where: {tenantId_emailNormalized: {tenantId: tenant.id, emailNormalized: row.normalized}},
            select: { id: true, status: true },
          });
          if (existing) {
            if (existing.status !== "ACTIVE") throw new Error("Archivierter Kontakt kann nicht automatisch reaktiviert werden.");
            externalContactIds.push(existing.id);
            continue;
          }
          const created = await tx.communicationExternalContact.create({data: {
            tenantId: tenant.id, emailNormalized: row.normalized, sourceKey: "ZIELGRUPPEN_BULK",
            createdByUserId: authority.userId,
          }, select: {id: true}});
          await writeAuditRecord(tx, {
            actorUserId, effectiveUserId: authority.userId, tenantId: tenant.id,
            moduleKey: "communication", entityType: "CommunicationExternalContact", entityId: created.id,
            action: "communication.externalContact.created", afterJson: { sourceKey: "ZIELGRUPPEN_BULK" },
          });
          externalContactIds.push(created.id);
        }
      }
      await requireCurrentAccess(authority, "CONTACT_WRITE", tx);
      return { externalContactIds: [...new Set(externalContactIds)], personIds: [...new Set(personIds)] };
    }, {isolationLevel:"Serializable"});
    await requireCurrentAccess(authority, "CONTACT_WRITE");
    return { ok: true, data };
  } catch (e) {
    return { ok: false, message: privateActionError(e, "Speichern fehlgeschlagen.") };
  }
}

export async function searchZielgruppePersonsAction(query: string): Promise<
  ActionResult<
    Array<{ personId: string; displayName: string; email: string | null }>
  >
> {
  try {
    const {tenant,input,access} = await requireZielgruppenView();
    const rows = await searchRequirementAudiencePersons(tenant.id, query, 20, 0, access.contactRead);
    const current = await requireCurrentAccess(input, "VIEW");
    if (access.contactRead && !current.contactRead) throw new Error("Keine Berechtigung.");
    return {
      ok: true,
      data: rows.map((r) => ({
        personId: r.personId,
        displayName: r.displayName,
        email: access.contactRead ? r.email : null,
      })),
    };
  } catch (e) {
    return { ok: false, message: privateActionError(e, "Suche fehlgeschlagen.") };
  }
}
