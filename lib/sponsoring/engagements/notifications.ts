import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { readPermissionBatch, type EffectivePermissionsResult } from "@/lib/permissions/services/effective-permission-resolver";
import { loadEffectivePreferencesForUsers } from "@/lib/notifications/preference-service";

type WorkflowEvent = { id: string; workflowVersion: number; requestedBy?: string; sponsorId?: string };
type Kind = "request" | "question";
export function eligibleInvoiceNotificationRecipients(
  activeUserIds: readonly string[], permissions: ReadonlyMap<string, EffectivePermissionsResult>,
  kind: Kind, requestedBy?: string,
) {
  const candidates = activeUserIds.filter(id => {
    const p = permissions.get(id);
    if (!p) return false;
    const all = new Set([...p.tenant, ...p.platform]);
    return kind === "request" ? all.has(PERMISSIONS.FINANCE_VIEW) && all.has(PERMISSIONS.FINANCE_ADMIN)
      : p.tenant.includes(PERMISSIONS.SPONSORING_MANAGE);
  });
  return kind === "question" && requestedBy && candidates.includes(requestedBy) ? [requestedBy] : candidates;
}
export function invoiceNotificationKey(kind:Kind, events: readonly WorkflowEvent[], userId:string) {
  const digest = createHash("sha256").update(events.map(e=>e.id+":"+e.workflowVersion).sort().join("|")).digest("hex");
  return "sponsor-invoice:"+kind+":"+digest+":"+userId;
}
/** Atomic with the state transition. No email or push job is ever created. */
export async function notifyInvoiceWorkflow(tx: Prisma.TransactionClient, tenantId:string, kind:Kind, events:WorkflowEvent[]) {
  if (!events.length) return;
  const active = await tx.tenantMembership.findMany({
    where:{tenantId,isActive:true,user:{isActive:true},tenant:{status:"ACTIVE"}},
    select:{userId:true},orderBy:{userId:"asc"},
  });
  const ids = active.map(member=>member.userId);
  if (!ids.length) return;
  const permissions = await readPermissionBatch(tx,tenantId,ids);
  const recipients = eligibleInvoiceNotificationRecipients(ids,permissions,kind,events[0].requestedBy);
  if (!recipients.length) return;
  const preferences = await loadEffectivePreferencesForUsers(tx,tenantId,recipients,"SPONSOR_INVOICE_WORKFLOW");
  const title = kind==="question" ? "Rückfrage von Finanzen" : events.length===1 ? "Neue Rechnungsanforderung" : events.length+" Rechnungsanforderungen";
  const body = kind==="question" ? "Eine Rechnungsanforderung benötigt deine Rückmeldung im Sponsoring." : "Sponsoring hat Abrechnungen zur Prüfung übergeben.";
  const href = kind==="question" && events[0].sponsorId
    ? "/dashboard/sponsoring/"+encodeURIComponent(events[0].sponsorId)+"#sponsor-invoice-requests"
    : "/dashboard/finance/invoices#sponsor-invoice-requests";
  const data = recipients.filter(userId=>preferences.get(userId)?.inAppEnabled).map(recipientUserId=>({
    tenantId,recipientUserId,type:"SPONSOR_INVOICE_WORKFLOW" as const,category:"COMMUNICATION" as const,title,body,href,
    deduplicationKey:invoiceNotificationKey(kind,events,recipientUserId),
  }));
  if(!data.length) return;
  const created=await tx.notification.createManyAndReturn({data,skipDuplicates:true,select:{id:true}});
  if(created.length) await tx.notificationDelivery.createMany({data:created.map(notification=>({
    tenantId,notificationId:notification.id,channel:"IN_APP" as const,status:"SENT" as const,deliveredAt:new Date(),provider:"IN_APP",
  })),skipDuplicates:true});
}
