import { Prisma, type NotificationType } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getAuthorizedPersonIdsForUser } from "@/lib/participation/authorization";
import { getEffectiveNotificationPreference } from "./preference-service";
import { requirementPersonalExecutionHref, requirementPersonalInboxHref } from "./deduplication";

const types = ["REQUIREMENT_ASSIGNED", "REQUIREMENT_REMINDER", "REQUIREMENT_OVERDUE", "REQUIREMENT_CHANGED", "REQUIREMENT_CANCELLED"] as const satisfies readonly NotificationType[];
type RequirementNoticeType = typeof types[number];
export const REQUIREMENT_CHANGE_COPY = {
  title: "Anforderung aktualisiert",
  body: "Eine Anforderung wurde geändert. Öffne SportClubEvo, um die Details sicher anzusehen.",
} as const;
export function isRequirementNotice(type: unknown): type is RequirementNoticeType {
  return typeof type === "string" && (types as readonly string[]).includes(type);
}
const emailCopy: Record<RequirementNoticeType,{title:string;body:string}> = {
  REQUIREMENT_ASSIGNED: { title:"Neue Anforderung", body:"Eine neue Anforderung steht bereit. Öffne SportClubEvo, um die Details sicher anzusehen." },
  REQUIREMENT_REMINDER: { title:"Erinnerung an eine Anforderung", body:"Bitte prüfe die offene Anforderung in SportClubEvo." },
  REQUIREMENT_OVERDUE: { title:"Anforderung überfällig", body:"Die Frist einer offenen Anforderung ist abgelaufen. Öffne SportClubEvo, um die Details sicher anzusehen." },
  REQUIREMENT_CHANGED: REQUIREMENT_CHANGE_COPY,
  REQUIREMENT_CANCELLED: { title:"Anforderung aufgehoben", body:"Eine Anforderung wurde aufgehoben. Öffne SportClubEvo, um die Details sicher anzusehen." },
};
export function requirementNoticeEmailCopy(type: RequirementNoticeType) { return emailCopy[type]; }
const other: Prisma.NotificationWhereInput = { AND: [
  { type: { notIn: [...types] } }, { OR: [{ entityType: null }, { entityType: { not: "REQUIREMENT" } }] },
] };
const requirementNotice: Prisma.NotificationWhereInput = { OR: [{ type: { in: [...types] } },{ entityType:"REQUIREMENT" }] };
const limit=5000;
type ScopedNotice={id:string;recipientId:string;type?:RequirementNoticeType;status?:"ACTIVE"|"CLOSED"|"CANCELLED";resolutionStatus?:"OPEN"|"RESOLVED";dueAt?:Date|null;deduplicationKey?:string};

/** Reuse the persisted canonical recipient relation for new events. Historical
 * assigned/reminder/overdue/cancelled rows can only resolve through their exact
 * server-generated key and matching requirement/tenant; never by title/href.
 * All returned IDs are bounded before building the Prisma count/page/update
 * predicate. A missing, malformed, foreign or ambiguous reference grants no access. */
async function scopedNotices(tenantId:string,userId:string,subjects:string[],notificationId?:string,unreadOnly=false,deliveryDetail=false):Promise<ScopedNotice[]> {
  if (!subjects.length || subjects.length>limit) return [];
  const rows=await prisma.$queryRaw<ScopedNotice[]>(Prisma.sql`
    SELECT n.id, rr.id AS "recipientId"
      ${deliveryDetail?Prisma.sql`, n.type::text AS type, r.status::text AS status, rr."resolutionStatus"::text AS "resolutionStatus", r."dueAt", n."deduplicationKey"`:Prisma.empty}
    FROM "Notification" n
    JOIN "RequirementRecipient" rr ON rr.id = COALESCE(n."requirementNoticeRecipientId",
      CASE WHEN n.type <> 'REQUIREMENT_CHANGED' THEN split_part(n."deduplicationKey", ':', 2) END)
    JOIN "Requirement" r ON r.id=rr."requirementId" AND r."tenantId"=rr."tenantId"
    CROSS JOIN LATERAL (SELECT n.type::text || ':' || rr.id || ':' || n."recipientUserId" AS prefix) k
    WHERE n."tenantId"=${tenantId} AND n."recipientUserId"=${userId}
      AND n."entityType"='REQUIREMENT' AND n."entityId"=r.id
      AND rr."tenantId"=${tenantId} AND rr."removedAt" IS NULL AND rr."subjectPersonId" IN (${Prisma.join(subjects)})
      AND (
        (n.type='REQUIREMENT_CANCELLED' AND r.status='CANCELLED' AND n."deduplicationKey"=k.prefix)
        OR (r.status IN ('ACTIVE','CLOSED') AND (
          (n.type='REQUIREMENT_ASSIGNED' AND n."deduplicationKey"=k.prefix)
          OR (n.type IN ('REQUIREMENT_REMINDER','REQUIREMENT_OVERDUE','REQUIREMENT_CHANGED')
            AND left(n."deduplicationKey",length(k.prefix)+1)=k.prefix||':'
            AND length(n."deduplicationKey")>length(k.prefix)+1)
        ))
      )
      ${notificationId===undefined?Prisma.empty:Prisma.sql`AND n.id=${notificationId}`}
      ${unreadOnly?Prisma.sql`AND n."readAt" IS NULL`:Prisma.empty}
    ORDER BY n.id LIMIT ${limit+1}
  `);
  // No partial or misleading badge/count when the safety limit is exceeded.
  return rows.length>limit?[]:rows;
}

/** Canonical link for all five requirement event types. The caller has already
 * applied scopedNotices before fetching the row. Legacy links use the verified
 * recipient map; the stored href and key are not returned in the inbox read. */
export function requirementNoticeHref(type:RequirementNoticeType,recipientId:string|undefined):string {
  if(type==="REQUIREMENT_CANCELLED") return requirementPersonalInboxHref();
  return recipientId ? requirementPersonalExecutionHref(recipientId) : requirementPersonalInboxHref();
}

type RequirementReadScope={where:Prisma.NotificationWhereInput;recipientByNotice:ReadonlyMap<string,string>};
export async function readableRequirementNoticeScope(tenantId:string,userId:string,baseWhere:Prisma.NotificationWhereInput):Promise<RequirementReadScope> {
  const empty:RequirementReadScope={where:other,recipientByNotice:new Map()};
  if(typeof baseWhere.type==="object"&&baseWhere.type!==null&&Array.isArray(baseWhere.type.in)&&!baseWhere.type.in.some(isRequirementNotice)) return empty;
  const candidate=await prisma.notification.findFirst({where:{AND:[baseWhere,{tenantId,recipientUserId:userId},requirementNotice]},select:{id:true}});
  if(!candidate) return empty;
  const subjects=await getAuthorizedPersonIdsForUser(tenantId,userId);
  const rows=await scopedNotices(tenantId,userId,subjects,typeof baseWhere.id==="string"?baseWhere.id:undefined,baseWhere.readAt===null);
  if(!rows.length) return empty;
  return {where:{OR:[other,{id:{in:rows.map(row=>row.id)},type:{in:[...types]},entityType:"REQUIREMENT"}]},recipientByNotice:new Map(rows.map(row=>[row.id,row.recipientId]))};
}
// Compatibility for callers that only need the predicate.
export async function readableRequirementChangeWhere(tenantId:string,userId:string,baseWhere:Prisma.NotificationWhereInput):Promise<Prisma.NotificationWhereInput> {
  return (await readableRequirementNoticeScope(tenantId,userId,baseWhere)).where;
}

/** Final queued-email gate: exact current account/email, canonical subject,
 * record lifecycle, unread state, effective channel preference and (for old
 * reminders) unchanged due date. No provider is enabled by this function. */
export async function requirementNoticeEmailDestination(tenantId:string,userId:string,notificationId:string,expectedEmail:string,type:RequirementNoticeType):Promise<string|null> {
  const membership=await prisma.tenantMembership.findFirst({where:{tenantId,userId,isActive:true,user:{isActive:true,email:expectedEmail},tenant:{status:"ACTIVE"}},select:{id:true}});
  if(!membership) return null;
  const pref=await getEffectiveNotificationPreference(tenantId,userId,type);
  if(!pref.emailEnabled) return null;
  const subjects=await getAuthorizedPersonIdsForUser(tenantId,userId);
  const current=(await scopedNotices(tenantId,userId,subjects,notificationId,true,true))[0];
  if(!current||current.type!==type) return null;
  if(type==="REQUIREMENT_CANCELLED") return requirementPersonalInboxHref();
  if(current.status!=="ACTIVE") return null;
  if(type!=="REQUIREMENT_CHANGED"&&current.resolutionStatus!=="OPEN") return null;
  if(type==="REQUIREMENT_REMINDER"||type==="REQUIREMENT_OVERDUE"){
    if(!current.dueAt||!current.deduplicationKey) return null;
    const key=`${type}:${current.recipientId}:${userId}:${current.dueAt.toISOString()}`;
    if(type==="REQUIREMENT_OVERDUE"){
      if(current.deduplicationKey!==key||current.dueAt.getTime()>Date.now()) return null;
    }else if(![key,key+":r1",key+":r2"].includes(current.deduplicationKey)) return null;
  }
  return requirementPersonalExecutionHref(current.recipientId);
}
export function requirementChangeEmailDestination(tenantId:string,userId:string,notificationId:string,expectedEmail:string) {
  return requirementNoticeEmailDestination(tenantId,userId,notificationId,expectedEmail,"REQUIREMENT_CHANGED");
}
