/**
 * SCE-COMM-03 — authoritative Zielgruppe recipient preview (current-state only).
 */

import { requireAnyPermission } from "@/lib/permissions/require-any-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getActiveTenant } from "@/lib/tenants/active-tenant";
import type { ZielgruppeEditorDefinition } from "@/lib/communication/zielgruppen/editor-model";
import {
  buildStructuralExclusionFromEditor,
  editorDefinitionToAudienceSpec,
} from "@/lib/communication/zielgruppen/rule-mapper";
import { resolveCommunicationRecipients } from "@/lib/communication/platform/recipient-resolution/resolve-recipients";
import { resolveAudienceCandidates } from "@/lib/communication/platform/recipient-resolution/audience-candidate-resolver";
import type { CommunicationChannel } from "@/lib/communication/platform/channels";
import { buildZielgruppePreviewProvenance } from "@/lib/communication/zielgruppen/audience-provenance-service";
import { prisma } from "@/lib/db/prisma";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { resolveSenderCommunicationScope } from "@/lib/communication/platform/recipient-resolution/sender-communication-scope";

export type ZielgruppeRecipientPreviewRow = {
  kind: "PERSON" | "EXTERNAL";
  personId?: string;
  externalContactId?: string;
  displayName: string;
  email?: string | null;
  includedPaths: Array<{ code: string; label: string }>;
};

export type ZielgruppeRecipientPreviewResult = {
  candidates: number;
  excluded: number;
  effective: number;
  externalCount: number;
  scopeNotice: string | null;
  recipients: ZielgruppeRecipientPreviewRow[];
  hasMore: boolean;
};

async function resolveRoleKeys(tenantId: string, roleIds: string[]): Promise<string[]> {
  if (roleIds.length === 0) return [];
  const roles = await prisma.role.findMany({
    where: { id: { in: roleIds }, tenantId, scope: "TENANT", isArchived: false, isTemplate: false },
    select: { key: true },
  });
  // Dropping an invalid exclusion/intersection role can broaden a preview.
  if (roles.length !== new Set(roleIds).size) throw new Error("Ungültige Zieldefinition.");
  return roles.map((r) => r.key);
}

export async function previewZielgruppeRecipients(input: {
  definition: ZielgruppeEditorDefinition;
  channel?: CommunicationChannel;
  page?: number;
  pageSize?: number;
}): Promise<ZielgruppeRecipientPreviewResult> {
  const session = await requireAnyPermission([
    PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_VIEW,
    PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE,
  ]);
  const tenant = await getActiveTenant();
  if (!tenant) throw new Error("Tenant nicht gefunden.");
  const senderUserId = session.user.effectiveUserId ?? session.user.id;

  async function checkAccess() {
    const access = await readFreshRecordSources(prisma, {
      tenantId: tenant!.id, tenantKey: tenant!.key, userId: senderUserId,
    });
    const has = (key: string) => !!access && !access.denied.has(key) &&
      (access.tenant.includes(key) || access.platform.includes(key));
    if (!has(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_VIEW) && !has(PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE)) {
      throw new Error("Keine Berechtigung.");
    }
    return has(PERMISSIONS.PEOPLE_CONTACT_VIEW) || has(PERMISSIONS.PEOPLE_CONTACT_MANAGE);
  }
  const contactDetails = await checkAccess();
  const context = { kind: "ORGANISATION" as const, tenantId: tenant.id };
  const roleKeys = await resolveRoleKeys(tenant.id, input.definition.roleIds);
  const excludeRoleKeys = await resolveRoleKeys(tenant.id, input.definition.excludeRoleIds);
  const audience = editorDefinitionToAudienceSpec(input.definition, roleKeys);
  const structuralExclusion =
    buildStructuralExclusionFromEditor(input.definition, excludeRoleKeys) ?? undefined;

  const [resolution, audienceCandidates] = await Promise.all([
    resolveCommunicationRecipients(
      {
        tenantId: tenant.id,
        senderActor: { userId: senderUserId },
        audience,
        context,
        channel: input.channel ?? "IN_APP",
        category: "CLUB_OPERATIONAL",
        mode: "PREVIEW",
      },
      { structuralExclusionSelectors: structuralExclusion },
    ),
    resolveAudienceCandidates({
      tenantId: tenant.id,
      audience,
      structuralExclusionSelectors: structuralExclusion,
      senderUserId,
    }),
  ]);

  const scopeInput = { tenantId: tenant.id, senderUserId, context, mode: "PREVIEW" as const };
  const currentScope = await resolveSenderCommunicationScope(scopeInput);
  const scopeLimited = resolution.metadata.senderScopeLimitedPreview || currentScope.previewScopeLimited;
  const outside = new Set(resolution.excludedRecipients
    .filter(row => row.reasonCodes.includes("OUTSIDE_SENDER_SCOPE")).map(row => row.personId));
  const candidates = resolution.candidatePersonIds.filter(id =>
    currentScope.scope.allowedSubjectPersonIds.has(id) && !outside.has(id));
  const visible = new Set(candidates);
  const effectivePersonIds = resolution.effectiveRecipientPersonIds.filter(id => visible.has(id));
  const externalContactIds = !scopeLimited && contactDetails ? audienceCandidates.candidateExternalContactIds : [];
  const provenanceRows = scopeLimited
    ? (await prisma.person.findMany({
        where: { tenantId: tenant.id, id: { in: effectivePersonIds }, isActive: true },
        select: { id: true, firstName: true, lastName: true, displayName: true },
      })).map(person => ({
        kind: "PERSON" as const, personId: person.id,
        displayName: person.displayName?.trim() || `${person.firstName} ${person.lastName}`.trim(),
        includedPaths: [{ code: "ROLE", label: "Im Berechtigungsumfang" }],
      })).sort((a,b) => a.displayName.localeCompare(b.displayName, "de"))
    : await buildZielgruppePreviewProvenance({
        tenantId: tenant.id,
        definition: input.definition,
        roleKeys,
        senderUserId,
        effectivePersonIds,
        externalContactIds,
        includeContactDetails: contactDetails,
      });

  // Private data fetched before a revocation must not escape in a response.
  const finalContactDetails = await checkAccess();
  const finalScope = await resolveSenderCommunicationScope(scopeInput);
  if ((contactDetails && !finalContactDetails) ||
      (!scopeLimited && finalScope.previewScopeLimited) ||
      candidates.some(id => !finalScope.scope.allowedSubjectPersonIds.has(id))) {
    throw new Error("Berechtigungsumfang geändert. Bitte Vorschau aktualisieren.");
  }

  const page = Math.max(1, input.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, input.pageSize ?? 25));
  const slice = provenanceRows.slice((page - 1) * pageSize, page * pageSize);

  return {
    candidates: candidates.length,
    excluded: candidates.length - effectivePersonIds.length,
    effective: effectivePersonIds.length,
    externalCount: externalContactIds.length,
    scopeNotice: scopeLimited
      ? "Empfänger für deinen aktuellen Berechtigungsumfang"
      : null,
    recipients: slice,
    hasMore: provenanceRows.length > page * pageSize,
  };
}
