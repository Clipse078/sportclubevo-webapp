import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { ApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { userHasVereinsleitungWorkspaceAccess } from "@/lib/permissions/vereinsleitung-workspace-access";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { canSeeEntity } from "@/lib/visibility/visibility-filter";
import { foldSearch, matchesSearchTerms } from "./query";
import { isRecordResult, type RecordResult } from "./records";

const LIMIT = 8;
const CANDIDATES = 16;
const permitsMeetings = (key: string) => key === P.MEETINGS_VIEW || key === P.MEETINGS_MANAGE;

// Equivalent to canonical detail visibility, applied before either selection limit.
// PRIVATE role/org/group refs alone are never grants. Team/person refs do not
// grant access in canSeeEntity today, and are intentionally not query branches.
export function meetingVisibilityWhere(actor: ActorContext): Prisma.MeetingWhereInput {
  const restricted: Prisma.MeetingWhereInput[] = [
    ...actor.roleKeys.map(key => ({ visibleRoleRefs: { array_contains: [key] } })),
    ...actor.orgUnitIds.map(id => ({ visibleOrgUnitRefs: { array_contains: [id] } })),
    ...actor.targetGroupIds.map(id => ({ visibleTargetGroupRefs: { array_contains: [id] } })),
  ];
  return { OR: [
    { visibilityScope: "ORGANISATION" },
    { createdByUserId: actor.userId },
    { visibilityScope: { in: ["PRIVATE", "RESTRICTED"] }, visibleUserRefs: { array_contains: [actor.userId] } },
    ...(restricted.length ? [{ visibilityScope: "RESTRICTED" as const, OR: restricted }] : []),
  ] };
}
const select = {
  id: true, slug: true, title: true, status: true, visibilityScope: true, createdByUserId: true,
  visibleRoleRefs: true, visibleUserRefs: true, visibleTeamRefs: true, visibleOrgUnitRefs: true,
  visiblePersonRefs: true, visibleTargetGroupRefs: true,
} as const;
const statusLabels = { PLANNED: "Geplant", COMPLETED: "Abgeschlossen", CANCELLED: "Abgesagt" } as const;
function rank(title: string, term: string) {
  const value = foldSearch(title), query = foldSearch(term);
  return value === query ? 3 : value.startsWith(query) ? 2 : value.includes(query) ? 1 : 0;
}
function escapeLike(word: string) { return word.replace(/[\\%_]/g, "\\$&"); }

export async function searchMeetingRecords(access: ApiTenantPermissionContext, text: string): Promise<RecordResult[]> {
  const { tenantId, actorUserId, permissionKeys, roleKeys } = access;
  if (text.length < 2 || !permissionKeys.some(permitsMeetings) ||
      !await userHasVereinsleitungWorkspaceAccess(actorUserId, tenantId)) return [];
  const current = await getActorContext({ id: actorUserId, permissionKeys, roleKeys }, tenantId);
  if (current.userId !== actorUserId || current.tenantId !== tenantId ||
      !current.permissionKeys.some(key => permitsMeetings(key) && permissionKeys.includes(key))) return [];
  const actor = { ...current, roleKeys: current.roleKeys.filter(key => roleKeys.includes(key)) };
  const words = text.split(/\s+/).filter(Boolean);
  const where: Prisma.MeetingWhereInput = { tenantId, AND: [
    meetingVisibilityWhere(actor),
    ...words.map(word => ({ title: { contains: escapeLike(word), mode: "insensitive" as const } })),
  ] };
  const orderBy = [{ title: "asc" as const }, { id: "asc" as const }];
  const [exact, broad] = await Promise.all([
    prisma.meeting.findMany({ where: { ...where, title: { equals: text, mode: "insensitive" } }, select, orderBy, take: LIMIT }),
    prisma.meeting.findMany({ where, select, orderBy, take: CANDIDATES }),
  ]);
  return [...new Map([...exact, ...broad].map(row => [row.id, row])).values()]
    .filter(row => canSeeEntity(row, actor))
    .filter(row => words.filter(word => /\d/.test(word)).every(word => matchesSearchTerms(row.title, word)))
    .map((row): RecordResult => ({ kind: "meetings", title: row.title,
      href: "/vereinsleitung/meetings/" + row.slug, reference: null, status: statusLabels[row.status] }))
    .filter(isRecordResult)
    .sort((a,b) => rank(b.title,text) - rank(a.title,text) || a.title.localeCompare(b.title,"de-CH") || a.href.localeCompare(b.href))
    .slice(0,LIMIT);
}
