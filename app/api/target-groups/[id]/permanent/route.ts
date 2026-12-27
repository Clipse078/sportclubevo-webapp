import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { zielgruppeActorFromSession } from "@/lib/communication/zielgruppen/mutation-authority";
import { getTenantFromSession } from "@/lib/tenants/queries";
import {
  getTargetGroupDeletionImpact, deleteTargetGroupPermanently, TargetGroupDeletionError,
} from "@/lib/org/target-group-delete-service";

type Params = { params: Promise<{ id: string }> };
function response(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const session = await auth();
  if (!session?.user?.id) return response({ error: "Unauthorized" }, 401);
  const activeTenantId = session.user.activeTenantId;
  if (!activeTenantId) return response({ error: "Kein Mandanten-Kontext." }, 403);
  const tenant = await getTenantFromSession(activeTenantId);
  if (!tenant || tenant.id !== activeTenantId || tenant.status !== "ACTIVE") {
    return response({ error: "Keine Berechtigung." }, 403);
  }
  const actor = zielgruppeActorFromSession(session.user, tenant.key);
  if (!actor) return response({ error: "Keine Berechtigung." }, 403);
  const { id } = await params;
  const input = { tenantId: tenant.id, userId: actor.userId, targetGroupId: id };
  try {
    if (request.nextUrl.searchParams.get("confirm") !== "true") {
      const impact = await getTargetGroupDeletionImpact(input);
      return response({ impact, requiresConfirmation: true });
    }
    const version = request.nextUrl.searchParams.get("version") ?? "";
    await deleteTargetGroupPermanently({ ...input, version });
    revalidatePath("/dashboard/communication/zielgruppen");
    return response({ message: "Zielgruppe wurde endgültig gelöscht." });
  } catch (error) {
    if (error instanceof TargetGroupDeletionError) return response({ error: error.message }, error.status);
    return response({ error: "Zielgruppe konnte nicht geprüft werden." }, 500);
  }
}
