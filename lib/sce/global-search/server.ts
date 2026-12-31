import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { ApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { userHasVereinsleitungWorkspaceAccess } from "@/lib/permissions/vereinsleitung-workspace-access";
import { canSeeTarget } from "@/lib/visibility/can-see-target";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { buildTaskReadWhere } from "@/lib/tasks/task-authorization";
import { taskWorkspaceHref } from "@/lib/tasks/task-navigation";
import { parseScePublicReference } from "@/lib/club-development/sce-public-reference";
import { parseTenantPublicReference, resolveTenantPublicReferenceDisplay } from "@/lib/tenant-public-reference/sce-tenant-public-reference";
import { TARGET_STATUS_LABELS } from "@/lib/targets/target-presentation";
import { TASK_STATUS_LABELS } from "@/lib/tasks/management-labels";
import { foldSearch, matchesSearchTerms } from "./query";
import { searchDocumentRecords, searchFolderRecords } from "./document-records";
import { searchMeetingRecords } from "./meeting-records";
import { searchDirectoryRecords } from "./directory-records";
import { isRecordResult, recordIntent, type RecordKind, type RecordResult } from "./records";

const LIMIT = 8;
const CANDIDATES = 16;
export const SEARCH_PERMISSIONS = [P.TARGETS_VIEW, P.TARGETS_MANAGE, P.TASKS_VIEW, P.PEOPLE_VIEW, P.TEAMS_VIEW, P.TEAMS_MANAGE, P.ORG_VIEW, P.ORG_MANAGE, P.WORKSPACE_VIEW, P.WORKSPACE_MANAGE, P.MEETINGS_VIEW, P.MEETINGS_MANAGE] as const;

// Canonical target guard also checks the hydrated actor below. Filter before take/rank,
// including the explicit PRIVATE user allowlist (not permitted by the old coarse list filter).
export function targetVisibilityWhere(actor: ActorContext): Prisma.TargetWhereInput {
  const restricted: Prisma.TargetWhereInput[] = [
    ...actor.roleKeys.map(key => ({ visibleRoleRefs: { array_contains: [key] } })),
    ...actor.orgUnitIds.map(id => ({ visibleOrgUnitRefs: { array_contains: [id] } })),
    ...actor.targetGroupIds.map(id => ({ visibleTargetGroupRefs: { array_contains: [id] } })),
  ];
  return {
    OR: [
      { visibilityScope: "ORGANISATION" },
      { createdByUserId: actor.userId },
      { visibilityScope: { in: ["PRIVATE", "RESTRICTED"] }, visibleUserRefs: { array_contains: [actor.userId] } },
      ...(restricted.length ? [{ visibilityScope: "RESTRICTED" as const, OR: restricted }] : []),
    ],
  };
}

type Match = { scePublicNumber: bigint } | { tenantPublicNumber: bigint };
export function referenceMatch(reference: string, tenantCode: string | null): Match | null {
  const legacy = parseScePublicReference(reference);
  if (legacy) return { scePublicNumber: legacy.sequenceNumber };
  const local = parseTenantPublicReference(reference);
  return local && local.shortCode === tenantCode ? { tenantPublicNumber: local.tenantPublicNumber } : null;
}

// Escape LIKE metacharacters, not just SQL injection. Prisma sends bound values.
function literal(value: string) { return value.replace(/[\\%_]/g, "\\$&"); }
function textConditions(text: string) {
  return text.split(/\s+/).filter(Boolean).map(word => ({
    title: { contains: literal(word), mode: "insensitive" as const },
  }));
}
function rank(row: RecordResult, text: string) {
  const title = foldSearch(row.title), term = foldSearch(text);
  return title === term ? 3 : title.startsWith(term) ? 2 : title.includes(term) ? 1 : 0;
}
type SearchRow = { id: string; title: string | null; scePublicNumber: bigint | null; tenantPublicNumber: bigint | null };
const COMMON = { id: true, title: true, scePublicNumber: true, tenantPublicNumber: true } as const;
const orderBy = [{ title: "asc" as const }, { id: "asc" as const }];
const TARGET_VISIBILITY = {
  visibilityScope: true, createdByUserId: true, visibleRoleRefs: true,
  visibleUserRefs: true, visibleTeamRefs: true, visibleOrgUnitRefs: true,
  visiblePersonRefs: true, visibleTargetGroupRefs: true,
} as const;

// A second bounded query for exact title avoids missing it behind alphabetically
// earlier substring results. Neither query selects descriptions or contact fields.
async function candidates<T extends SearchRow>(
  text: string, exactReference: boolean,
  read: (titleExact: boolean, take: number) => Promise<T[]>,
): Promise<T[]> {
  if (exactReference) return read(false, 1);
  if (!text) return read(false, CANDIDATES);
  const [exact, broad] = await Promise.all([read(true, LIMIT), read(false, CANDIDATES)]);
  return [...new Map([...exact, ...broad].map(row => [row.id, row])).values()];
}

export async function searchRecords(access: ApiTenantPermissionContext, raw: string): Promise<RecordResult[]> {
  const intent = recordIntent(raw);
  if (!intent.eligible) return [];
  const { tenantId, actorUserId, permissionKeys } = access;
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId, status: "ACTIVE" },
    select: { key: true, publicReferenceShortCode: true } });
  if (!tenant) return [];
  if (intent.scope === "meetings") return searchMeetingRecords(access, intent.text.trim());
  const tenantCode = tenant.publicReferenceShortCode;
  const match = intent.reference ? referenceMatch(intent.reference, tenantCode) : null;
  if (intent.reference && !match) return [];
  const text = intent.text.trim();
  const selected = (kind: RecordKind) => !intent.scope || intent.scope === kind;
  const allowStrategic = permissionKeys.some(k => k === P.TARGETS_VIEW || k === P.TARGETS_MANAGE);
  const strategic = allowStrategic && (selected("strategies") || selected("goals"))
    ? userHasVereinsleitungWorkspaceAccess(actorUserId, tenantId) : Promise.resolve(false);
  const directoryAllowed = !!text && !intent.reference && !intent.owner && !intent.status;
  const discover = Promise.all([
    directoryAllowed ? searchDirectoryRecords(access, text, { people: selected("people"), teams: selected("teams"), orgUnits: selected("orgUnits") }) : [],
    directoryAllowed && intent.scope === "documents" ? searchDocumentRecords(access, text, tenant.key) : [],
    directoryAllowed && intent.scope === "folders" ? searchFolderRecords(access, text, tenant.key) : [],
  ]);
  const [actor, taskContext, owner, [directoryRows, documentRows, folderRows]] = await Promise.all([
    strategic.then(allowed => allowed ? getActorContext({ id: actorUserId, roleKeys: access.roleKeys, permissionKeys }, tenantId) : null),
    selected("tasks") && permissionKeys.includes(P.TASKS_VIEW)
      ? buildTaskServiceContextForActor(actorUserId, tenantId, { includeReferenceCode: false }) : null,
    intent.owner ? strategic.then(allowed => allowed ? prisma.person.findFirst({
      where: { tenantId, userId: actorUserId, isActive: true }, select: { id: true },
    }) : null) : null,
    discover,
  ]);
  const actorAllowed = actor?.tenantId === tenantId && actor.userId === actorUserId &&
    actor.permissionKeys.some(k => k === P.TARGETS_VIEW || k === P.TARGETS_MANAGE);
  const scopedActor = actorAllowed ? { ...actor!, roleKeys: actor!.roleKeys.filter(k => access.roleKeys.includes(k)) } : null;
  const tasks = taskContext?.tenantId === tenantId && taskContext.userId === actorUserId &&
    taskContext.permissionKeys.includes(P.TASKS_VIEW)
    ? { ...taskContext, permissionKeys: taskContext.permissionKeys.filter(k => permissionKeys.includes(k)) } : null;
  const commonMatch = match ?? {};
  const terms = textConditions(text);
  const exactTitle = { title: { equals: text, mode: "insensitive" as const } };
  const titleWhere = (exact: boolean) => exact ? exactTitle : {};
  const strategicOwner = !intent.owner || !!owner;

  function result(kind: RecordKind, row: SearchRow, status: string | null): RecordResult {
    const href = kind === "strategies" ? "/vereinsleitung/club-entwicklung?strategyId=" + encodeURIComponent(row.id)
      : kind === "goals" ? "/vereinsleitung/targets/" + encodeURIComponent(row.id) : taskWorkspaceHref(row.id);
    return { kind, title: row.title || "Strategie", href, status,
      reference: resolveTenantPublicReferenceDisplay({ tenantShortCode: tenantCode,
        tenantPublicNumber: row.tenantPublicNumber, legacyScePublicNumber: row.scePublicNumber }) };
  }

  const [strategies, goals, taskRows] = await Promise.all([
    scopedActor && selected("strategies") && strategicOwner ? candidates(text, !!match, (exact, take) =>
      prisma.clubStrategy.findMany({ where: { tenantId, ...commonMatch, ...titleWhere(exact), AND: terms,
        ...(intent.owner ? { responsiblePersonId: owner!.id } : {}),
        ...(intent.status === "abgeschlossen" ? { lifecycle: "Abgeschlossen" } :
          intent.status === "aktiv" ? { lifecycle: "Aktiv" } : {}),
      }, select: { ...COMMON, lifecycle: true }, orderBy, take })) : [],
    scopedActor && selected("goals") && strategicOwner ? candidates(text, !!match, (exact, take) =>
      prisma.target.findMany({ where: { tenantId, ...commonMatch, ...titleWhere(exact),
        AND: [targetVisibilityWhere(scopedActor), ...terms],
        ...(intent.owner ? { responsiblePersonId: owner!.id } : {}),
        ...(intent.status === "abgeschlossen" ? { status: "COMPLETED" } : intent.status === "aktiv" ? { status: "ACTIVE" } : {}),
      }, select: { ...COMMON, ...TARGET_VISIBILITY, status: true }, orderBy, take })) : [],
    tasks && selected("tasks") ? candidates(text, !!match, (exact, take) =>
      prisma.task.findMany({ where: { ...commonMatch, ...titleWhere(exact),
        AND: [buildTaskReadWhere(tasks), ...terms],
        ...(intent.owner ? { assignees: { some: { tenantId, userId: actorUserId } } } : {}),
        ...(intent.status === "abgeschlossen" ? { status: "DONE" } :
          intent.status === "offen" ? { status: { in: ["OPEN", "IN_PROGRESS", "WAITING"] } } : {}),
      }, select: { ...COMMON, status: true }, orderBy, take })) : [],
  ]);
  const results = [
    ...strategies.map(row => result("strategies", row, row.lifecycle)),
    ...goals.filter(row => scopedActor && canSeeTarget(row, scopedActor)).map(row => result("goals", row, TARGET_STATUS_LABELS[row.status])),
    ...taskRows.map(row => result("tasks", row, TASK_STATUS_LABELS[row.status])),
    ...directoryRows,
    ...documentRows,
    ...folderRows,
  ].filter(isRecordResult).filter(row => text.split(/\s+/).filter(word => /\d/.test(word)).every(word => matchesSearchTerms(row.title, word)));
  // An unexpected legacy collision must never select a record arbitrarily.
  if (match && results.length !== 1) return [];
  return results.sort((a, b) => rank(b, text) - rank(a, text) ||
    a.title.localeCompare(b.title, "de-CH") || a.href.localeCompare(b.href)).slice(0, LIMIT);
}
