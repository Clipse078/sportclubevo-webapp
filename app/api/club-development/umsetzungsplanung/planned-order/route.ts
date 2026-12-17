import { NextResponse } from "next/server";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { writeWorkspaceOrder } from "@/lib/club-development/workspace-order";

export async function PUT(req: Request) {
  const access = await requireStrategicApiContext([PERMISSIONS.INITIATIVES_MANAGE, PERMISSIONS.TASKS_MANAGE]);
  if (!access.ok) return access.response;
  const {actor,tenantId} = access.context;
  if (actor.tenantId !== tenantId) return NextResponse.json({error:"Keine Berechtigung."},{status:403});
  const body = await req.json().catch(()=>null);
  return writeWorkspaceOrder(actor,"phases",body?.before,body?.orderedIds);
}
