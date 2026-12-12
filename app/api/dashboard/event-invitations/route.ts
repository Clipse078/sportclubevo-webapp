import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { requireMeetingAccess } from "@/lib/visibility/visibility-guards";
import { deliverInvitations, prepareInvitations } from "@/lib/calendar/event-invitations";

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") return new Response(null, { status: 415 });
  const input = await request.json().catch(() => null);
  const key = input?.resourceKey;
  if (typeof key !== "string" || !/^(meeting|training-session|event):[\w-]{1,128}$/.test(key)) {
    return new Response(null, { status: 400 });
  }
  let tenantId: string;
  let actorId: string;
  if (key.startsWith("meeting:")) {
    const access = await requireStrategicApiContext([PERMISSIONS.MEETINGS_MANAGE]);
    if (!access.ok) return access.response;
    const guard = await requireMeetingAccess({ actor: access.context.actor, id: key.slice(8), access: "write" });
    if (!guard.ok) return guard.response;
    tenantId = access.context.tenantId;
    actorId = access.context.actorUserId;
  } else {
    const access = await requireApiAnyPermission([
      key.startsWith("training-session:") ? PERMISSIONS.TRAININGS_MANAGE : PERMISSIONS.EVENTS_MANAGE,
    ]);
    if (!access.ok) return new Response(null, { status: access.status });
    const user = access.session.user;
    if (!user.activeTenantId) return new Response(null, { status: 403 });
    tenantId = user.activeTenantId;
    actorId = user.effectiveUserId ?? user.id;
  }
  const reminder = input.reminder === true;
  if (reminder && !key.startsWith("meeting:")) return new Response(null, { status: 400 });
  const plan = await prepareInvitations(tenantId, key, reminder);
  if (!plan) return new Response(null, { status: 404 });
  if (input.action === "preview") {
    return Response.json({
      version: plan.version, count: plan.pending.length, skipped: plan.skipped, alreadySent: plan.alreadySent,
    });
  }
  if (input.action !== "send" || input.version !== plan.version) return new Response(null, { status: 409 });
  return Response.json(await deliverInvitations(plan, actorId));
}
