import { hasZielgruppeMutationAuthority, type ZielgruppeActor } from "./mutation-authority";
import { writeAuditRecord } from "@/lib/audit/audit-record";
/**
 * SCE-COMM-02 — tenant-scoped Zielgruppen CRUD (organisation-wide communication resource).
 */

import { OrgUnitStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { ZielgruppeEditorDefinition } from "@/lib/communication/zielgruppen/editor-model";
import {
  audienceSpecToEditorDefinition,
  buildRuleJsonFromEditor,
  extractRoleKeysFromAudience,
  ruleJsonToEditorDefinition,
} from "@/lib/communication/zielgruppen/rule-mapper";
import { parseTargetGroupRuleJson } from "@/lib/communication/zielgruppen/rule-document";
import { emptyZielgruppeEditorDefinition } from "@/lib/communication/zielgruppen/editor-model";
import {
  validateZielgruppeDescription,
  validateZielgruppeEditorDefinition,
  validateZielgruppeEditorShape,
  validateZielgruppeName,
} from "@/lib/communication/zielgruppen/validation";
import { summarizeZielgruppeDefinition } from "@/lib/communication/zielgruppen/summary";
import { resolveZielgruppeRuleCharacter } from "@/lib/communication/zielgruppen/zielgruppen-display";
import { summarizeZielgruppeEditorDefinition } from "@/lib/communication/audience/human-audience-summary";
import { countZielgruppeUsageByIds, type ZielgruppeUsageViewer } from "@/lib/communication/zielgruppen/usage-references";

import { restrictedSavedAudienceIds, savedAudienceIds, savedRuleContainsRestrictedAudience, UNSUPPORTED_SAVED_AUDIENCE } from "./saved-sponsor-scope";

function groupChildren(ruleJson:unknown):string[] {
  return savedAudienceIds(parseTargetGroupRuleJson(ruleJson).audience);
}

function groupEditorReadOnly(ruleJson:unknown):boolean {
  const parsed=parseTargetGroupRuleJson(ruleJson);
  if (parsed.audience) {
    const c=parsed.audience.components[0];
    return groupChildren(ruleJson).length>0 || parsed.audience.components.length>1 ||
      !!c?.dynamicRule && (c.dynamicRule.type!=="intersection" ||
        c.dynamicRule.clauses.some(clause=>!["orgUnitIds","teamIds","roleKeys"].includes(clause.type)));
  }
  const rule=parsed.resolverClause;
  if (!rule) return false;
  const supported = (type:string)=>["orgUnitIds","teamIds","personIds"].includes(type);
  return rule.type==="union" ? rule.clauses.some(c=>!supported(c.type)) : !supported(rule.type);
}

/** Unsupported sponsored/invalid nested groups remain persisted but are not
 * exposed as generic groups. Safe nested groups can still be selected, but
 * the current visual editor cannot roundtrip them. */
async function visibleGenericGroups<T extends {ruleJson:unknown}>(tenantId:string,rows: T[]):Promise<T[]> {
  const direct = rows.filter(row => !savedRuleContainsRestrictedAudience(row.ruleJson));
  const references = new Map(direct.map(row=>[row,groupChildren(row.ruleJson)]));
  const restricted = await restrictedSavedAudienceIds(tenantId,[...references.values()].flat());
  return direct.filter(row=>!references.get(row)!.some(id=>restricted.has(id)));
}

export class ZielgruppeManagementError extends Error {
  constructor(
    message: string,
    readonly code: "VALIDATION" | "NOT_FOUND" | "CONFLICT" | "FORBIDDEN" = "VALIDATION",
  ) {
    super(message);
    this.name = "ZielgruppeManagementError";
  }
}

export type ListZielgruppenOptions = {
  tenantId: string;
  search?: string;
  statusFilter?: "ACTIVE" | "ARCHIVED" | "ALL";
  usageViewer?: Omit<ZielgruppeUsageViewer,"tenantId">;
};

export type ZielgruppeListRow = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  status: OrgUnitStatus;
  createdAt: Date;
  updatedAt: Date;
  summaryHeadline: string;
  summaryParts: string[];
  ruleCharacterLabel: string;
  humanSummary: string;
  usageReferenceCount: number;
  nestedReadOnly?: boolean;
};

async function resolveRoleKeysForTenant(tenantId: string, roleIds: string[], db:Prisma.TransactionClient=prisma): Promise<string[]> {
  if (roleIds.length === 0) return [];
  const roles = await db.role.findMany({
    where: { id: { in: roleIds }, tenantId, scope: "TENANT", isArchived:false, isTemplate:false },
    select: { id: true, key: true },
  });
  if (roles.length !== roleIds.length) {
    throw new ZielgruppeManagementError("Ungültige Rollenauswahl.", "VALIDATION");
  }
  return roles.map((r) => r.key);
}

async function assertTenantScopedSelectors(
  tenantId: string,
  definition: ZielgruppeEditorDefinition,
  db:Prisma.TransactionClient=prisma,
): Promise<void> {
  if (definition.orgUnitIds.length > 0) {
    const rows = await db.orgUnit.findMany({
      where: { tenantId, id: { in: definition.orgUnitIds } },
      select: { id: true, tenantId: true },
    });
    if (rows.length !== definition.orgUnitIds.length || rows.some((r) => r.tenantId !== tenantId)) {
      throw new ZielgruppeManagementError("Ungültige Organisationseinheit.", "FORBIDDEN");
    }
  }

  if (definition.teamIds.length > 0) {
    const rows = await db.team.findMany({
      where: { tenantId, id: { in: definition.teamIds } },
      select: { id: true, tenantId: true },
    });
    if (rows.length !== definition.teamIds.length || rows.some((r) => r.tenantId !== tenantId)) {
      throw new ZielgruppeManagementError("Ungültiges Team.", "FORBIDDEN");
    }
  }

  if (definition.excludeOrgUnitIds.length > 0) {
    const rows = await db.orgUnit.findMany({
      where: { tenantId, id: { in: definition.excludeOrgUnitIds } },
      select: { id: true, tenantId: true },
    });
    if (
      rows.length !== definition.excludeOrgUnitIds.length ||
      rows.some((r) => r.tenantId !== tenantId)
    ) {
      throw new ZielgruppeManagementError("Ungültige Ausschluss-Organisationseinheit.", "FORBIDDEN");
    }
  }

  if (definition.excludeTeamIds.length > 0) {
    const rows = await db.team.findMany({
      where: { tenantId, id: { in: definition.excludeTeamIds } },
      select: { id: true, tenantId: true },
    });
    if (rows.length !== definition.excludeTeamIds.length || rows.some((r) => r.tenantId !== tenantId)) {
      throw new ZielgruppeManagementError("Ungültiges Ausschluss-Team.", "FORBIDDEN");
    }
  }

  if (definition.excludeRoleIds.length > 0) {
    const rows = await db.role.findMany({
      where: { id: { in: definition.excludeRoleIds }, tenantId, scope: "TENANT", isArchived:false, isTemplate:false },
      select: { id: true },
    });
    if (rows.length !== definition.excludeRoleIds.length) {
      throw new ZielgruppeManagementError("Ungültige Ausschluss-Rolle.", "FORBIDDEN");
    }
  }

  const personIds = [
    ...definition.includePersonIds,
    ...definition.excludePersonIds,
  ];
  const externalIds = [
    ...definition.includeExternalContactIds,
    ...definition.excludeExternalContactIds,
  ];
  if (externalIds.length > 0) {
    const rows = await db.communicationExternalContact.findMany({
      where: { tenantId, id: { in: externalIds } },
      select: { id: true, tenantId: true },
    });
    if (rows.length !== externalIds.length || rows.some((r) => r.tenantId !== tenantId)) {
      throw new ZielgruppeManagementError("Ungültige externe Kontakte.", "FORBIDDEN");
    }
  }

  if (personIds.length > 0) {
    const rows = await db.person.findMany({
      where: { tenantId, id: { in: personIds } },
      select: { id: true, tenantId: true },
    });
    if (rows.length !== personIds.length || rows.some((r) => r.tenantId !== tenantId)) {
      throw new ZielgruppeManagementError("Ungültige Personenauswahl.", "FORBIDDEN");
    }
  }
}

export async function listZielgruppenForManagement(
  options: ListZielgruppenOptions,
): Promise<ZielgruppeListRow[]> {
  const { tenantId, search, statusFilter = "ACTIVE" } = options;
  const where: Prisma.TargetGroupWhereInput = { tenantId };

  if (statusFilter === "ACTIVE") {
    where.status = { not: "ARCHIVED" };
  } else if (statusFilter === "ARCHIVED") {
    where.status = "ARCHIVED";
  }

  if (search?.trim()) {
    const term = search.trim();
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      { description: { contains: term, mode: "insensitive" } },
      { key: { contains: term, mode: "insensitive" } },
    ];
  }

  const rows = await prisma.targetGroup.findMany({
    where,
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      key: true,
      name: true,
      description: true,
      status: true,
      ruleJson: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const visible = await visibleGenericGroups(tenantId, rows);
  const usageCounts = options.usageViewer
    ? await countZielgruppeUsageByIds({tenantId,...options.usageViewer},visible.map(row=>row.id))
    : new Map<string,number>();
  const mapped = visible.map((row) => {
      const definition = ruleJsonToEditorDefinition(row.ruleJson);
      const summary = summarizeZielgruppeDefinition(definition);
      const ruleCharacter = resolveZielgruppeRuleCharacter(definition);
      const usageReferenceCount = usageCounts.get(row.id) ?? 0;
      const nestedReadOnly = groupEditorReadOnly(row.ruleJson);
      return {
        id: row.id,
        key: row.key,
        name: row.name,
        description: row.description,
        status: row.status,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
        summaryHeadline: nestedReadOnly ? "Erweiterte Zielgruppe" : summary.headline,
        summaryParts: summary.parts,
        ruleCharacterLabel: nestedReadOnly ? "Schreibgeschützt" : ruleCharacter.label,
        humanSummary: nestedReadOnly ? "Erweiterte Regeln · schreibgeschützt" : summarizeZielgruppeEditorDefinition(definition),
        nestedReadOnly,
        usageReferenceCount,
      };
    });
  return mapped;
}

export async function getZielgruppeForManagement(tenantId: string, targetGroupId: string) {
  const row = await prisma.targetGroup.findUnique({
    where: { id: targetGroupId, tenantId },
  });
  if (!row || row.tenantId !== tenantId || !(await visibleGenericGroups(tenantId,[row])).length) return null;
  const nestedReadOnly = groupEditorReadOnly(row.ruleJson);

  const parsed = parseTargetGroupRuleJson(row.ruleJson);
  let definition =
    parsed.audience != null
      ? audienceSpecToEditorDefinition(parsed.audience)
      : parsed.resolverClause != null
        ? ruleJsonToEditorDefinition(row.ruleJson)
        : emptyZielgruppeEditorDefinition();

  const roleKeys =
    parsed.audience != null
      ? extractRoleKeysFromAudience(parsed.audience)
      : [];
  if (roleKeys.length > 0) {
    const roles = await prisma.role.findMany({
      where: { tenantId, key: { in: roleKeys } },
      select: { id: true },
    });
    definition = { ...definition, roleIds: roles.map((r) => r.id) };
  }

  const excludeRoleKeys = parsed.structuralExclusion?.roleKeys ?? [];
  if (excludeRoleKeys.length > 0) {
    const roles = await prisma.role.findMany({
      where: { tenantId, key: { in: excludeRoleKeys } },
      select: { id: true },
    });
    definition = { ...definition, excludeRoleIds: roles.map((r) => r.id) };
  }

  return {
    ...row,
    nestedReadOnly,
    definition,
    summary: summarizeZielgruppeDefinition(definition),
  };
}

async function requireMutation(db:Prisma.TransactionClient,tenantId:string,actor:ZielgruppeActor) {
  if (!await hasZielgruppeMutationAuthority(db,tenantId,actor)) throw new ZielgruppeManagementError("Keine Berechtigung.","FORBIDDEN");
}

async function groupWrite<T>(tenantId:string,actor:ZielgruppeActor,run:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T> {
  try {
    return await prisma.$transaction(async tx=>{
      await requireMutation(tx,tenantId,actor);
      const result=await run(tx);
      await requireMutation(tx,tenantId,actor);
      return result;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  } catch(error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002","P2025","P2034"].includes(error.code)) {
      throw new ZielgruppeManagementError("Zielgruppe wurde geändert. Bitte neu laden.","CONFLICT");
    }
    throw error;
  }
}

export async function createZielgruppe(input: {
  tenantId: string;
  actor:ZielgruppeActor;
  source?:{id:string;updatedAt:Date};
  name: string;
  description?: string | null;
  key?: string;
  status?: OrgUnitStatus;
  definition: ZielgruppeEditorDefinition;
}) {
  return groupWrite(input.tenantId,input.actor,async tx=>{
    if(input.source && !await tx.targetGroup.findFirst({where:{id:input.source.id,tenantId:input.tenantId,updatedAt:input.source.updatedAt},select:{id:true}})) throw new ZielgruppeManagementError("Zielgruppe wurde geändert. Bitte neu laden.","CONFLICT");
    const nameErr = validateZielgruppeName(input.name);
    if (nameErr) throw new ZielgruppeManagementError(nameErr);
    const descErr = validateZielgruppeDescription(input.description);
    if (descErr) throw new ZielgruppeManagementError(descErr);

    const shapeError=validateZielgruppeEditorShape(input.definition);
    if (shapeError) throw new ZielgruppeManagementError(shapeError);
    await assertTenantScopedSelectors(input.tenantId, input.definition,tx);
    const roleKeys = await resolveRoleKeysForTenant(input.tenantId, input.definition.roleIds,tx);
    const defErr = validateZielgruppeEditorDefinition(input.definition, roleKeys);
    if (defErr) throw new ZielgruppeManagementError(defErr);

    if (input.key !== undefined && (typeof input.key !== "string" || input.key.length > 200)) throw new ZielgruppeManagementError("Ungültiger Key.");
    const rawKey = (input.key ?? "").trim();
    const key =
      rawKey ||
      input.name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "zielgruppe";

    const existing = await tx.targetGroup.findFirst({
      where: { tenantId: input.tenantId, key },
      select: { id: true },
    });
    if (existing) {
      throw new ZielgruppeManagementError(`Key „${key}" ist bereits vergeben.`, "CONFLICT");
    }

    const excludeRoleKeys = await resolveRoleKeysForTenant(
      input.tenantId,
      input.definition.excludeRoleIds,tx,
    );
    const ruleJson = buildRuleJsonFromEditor({
      definition: input.definition,
      roleKeys,
      excludeRoleKeys,
    });

    const created=await tx.targetGroup.create({
      data: {
        tenantId: input.tenantId,
        key,
        name: input.name.trim(),
        description: input.description?.trim() || null,
        status: input.status ?? OrgUnitStatus.ACTIVE,
        ruleJson: ruleJson as unknown as Prisma.InputJsonValue,
      },
    });
    await writeAuditRecord(tx,{tenantId:input.tenantId,actorUserId:input.actor.userId,moduleKey:"communication",entityType:"TargetGroup",entityId:created.id,action:input.source?"TARGET_GROUP_DUPLICATED":"TARGET_GROUP_CREATED",metadataJson:{status:created.status}});
    return created;
  });
}

export async function updateZielgruppe(input: {
  tenantId: string;
  actor:ZielgruppeActor;
  targetGroupId: string;
  expectedUpdatedAt?: string;
  name?: string;
  description?: string | null;
  status?: OrgUnitStatus;
  definition?: ZielgruppeEditorDefinition;
}) {
  return groupWrite(input.tenantId,input.actor,async tx=>{
    const existing = await tx.targetGroup.findUnique({
      where: { id: input.targetGroupId, tenantId: input.tenantId },
      select: { id: true, tenantId: true, updatedAt: true, status:true, ruleJson: true },
    });
    if (!existing || existing.tenantId !== input.tenantId) {
      throw new ZielgruppeManagementError("Zielgruppe nicht gefunden.", "NOT_FOUND");
    }

    if (input.expectedUpdatedAt !== undefined &&
        (typeof input.expectedUpdatedAt !== "string" ||
          existing.updatedAt.toISOString() !== input.expectedUpdatedAt)) {
      throw new ZielgruppeManagementError("Zielgruppe wurde geändert. Bitte neu laden.","CONFLICT");
    }
    if (savedRuleContainsRestrictedAudience(existing.ruleJson) || groupEditorReadOnly(existing.ruleJson)) {
      throw new ZielgruppeManagementError(UNSUPPORTED_SAVED_AUDIENCE, "FORBIDDEN");
    }
    const data: Prisma.TargetGroupUpdateInput = {};

    if (input.name !== undefined) {
      const nameErr = validateZielgruppeName(input.name);
      if (nameErr) throw new ZielgruppeManagementError(nameErr);
      data.name = input.name.trim();
    }
    if (input.description !== undefined) {
      const descErr = validateZielgruppeDescription(input.description);
      if (descErr) throw new ZielgruppeManagementError(descErr);
      data.description = input.description?.trim() || null;
    }
    if (input.status !== undefined) {
      data.status = input.status;
    }

    if (input.definition!==undefined) {
      const shapeError=validateZielgruppeEditorShape(input.definition);
      if (shapeError) throw new ZielgruppeManagementError(shapeError);
      await assertTenantScopedSelectors(input.tenantId, input.definition,tx);
      const roleKeys = await resolveRoleKeysForTenant(input.tenantId, input.definition.roleIds,tx);
      const defErr = validateZielgruppeEditorDefinition(input.definition, roleKeys);
      if (defErr) throw new ZielgruppeManagementError(defErr);
      const excludeRoleKeys = await resolveRoleKeysForTenant(
        input.tenantId,
        input.definition.excludeRoleIds,tx,
      );
      data.ruleJson = buildRuleJsonFromEditor({
        definition: input.definition,
        roleKeys,
        excludeRoleKeys,
      }) as unknown as Prisma.InputJsonValue;
    }

    const updated=await tx.targetGroup.update({
      where:{id:input.targetGroupId,tenantId:input.tenantId,updatedAt:existing.updatedAt},data,
    });
    await writeAuditRecord(tx,{tenantId:input.tenantId,actorUserId:input.actor.userId,moduleKey:"communication",entityType:"TargetGroup",entityId:updated.id,
      action:input.status==="ARCHIVED"?"TARGET_GROUP_ARCHIVED":input.status==="ACTIVE"&&existing.status==="ARCHIVED"?"TARGET_GROUP_RESTORED":"TARGET_GROUP_UPDATED",
      metadataJson:{statusBefore:existing.status,statusAfter:updated.status,definitionChanged:input.definition!==undefined,nameChanged:input.name!==undefined,descriptionChanged:input.description!==undefined}});
    return updated;
  });
}

export async function archiveZielgruppe(tenantId: string, targetGroupId: string, actor:ZielgruppeActor) {
  return updateZielgruppe({
    tenantId,actor,
    targetGroupId,
    status: OrgUnitStatus.ARCHIVED,
  });
}

export async function restoreZielgruppe(tenantId: string, targetGroupId: string, actor:ZielgruppeActor) {
  return updateZielgruppe({
    tenantId,actor,
    targetGroupId,
    status: OrgUnitStatus.ACTIVE,
  });
}

async function deriveUniqueKey(tenantId: string, baseName: string): Promise<string> {
  const slug = baseName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const candidate = slug || "zielgruppe";
  let suffix = 0;
  while (suffix < 100) {
    const key = suffix === 0 ? candidate : `${candidate}-${suffix}`;
    const existing = await prisma.targetGroup.findFirst({
      where: { tenantId, key },
      select: { id: true },
    });
    if (!existing) return key;
    suffix += 1;
  }
  throw new ZielgruppeManagementError("Bitte einen anderen Namen wählen.","CONFLICT");
}

export async function duplicateZielgruppe(input: {
  tenantId: string;
  actor:ZielgruppeActor;
  sourceTargetGroupId: string;
  name?: string;
}) {
  await requireMutation(prisma,input.tenantId,input.actor);
  const source = await getZielgruppeForManagement(input.tenantId, input.sourceTargetGroupId);
  if (!source) {
    throw new ZielgruppeManagementError("Zielgruppe nicht gefunden.", "NOT_FOUND");
  }
  if (source.nestedReadOnly) throw new ZielgruppeManagementError(UNSUPPORTED_SAVED_AUDIENCE, "FORBIDDEN");
  if (input.name !== undefined && validateZielgruppeName(input.name)) throw new ZielgruppeManagementError("Name prüfen.");
  const name = (input.name ?? `Kopie von ${source.name}`).trim();
  const key = await deriveUniqueKey(input.tenantId, name);
  return createZielgruppe({
    tenantId: input.tenantId,
    actor:input.actor,source:{id:source.id,updatedAt:source.updatedAt},
    name,
    key,
    description: source.description,
    definition: source.definition,
    status: OrgUnitStatus.ACTIVE,
  });
}
