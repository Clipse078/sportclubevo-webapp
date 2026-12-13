import { prisma } from "@/lib/db/prisma";
import { isExternalSideEffectConfigured } from "@/lib/server/external-side-effect-policy";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { processNext } from "@/lib/finance/invoicing/runs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (
    !secret ||
    !isExternalSideEffectConfigured("cron", ["CRON_SECRET"]) ||
    request.headers.get("authorization") !== "Bearer " + secret
  )
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const until = Date.now() + 27000;
  const counts = { advanced: 0, paused: 0, stale: 0 };
  try {
    for (let i = 0; i < 16 && Date.now() < until; i++) {
      const state = await processNext(prisma, async (tenantId, userId) => {
        const active = await prisma.user.findFirst({
          where: { id: userId, isActive: true },
          select: { id: true },
        });
        const club = await prisma.tenant.findFirst({
          where: { id: tenantId, status: "ACTIVE" },
          select: { id: true },
        });
        if (!active || !club) return new Set<string>();
        const keys = await createEffectivePermissionResolver(
          prisma,
        ).getEffectivePermissions({ tenantId, userId });
        return new Set([...keys.platform, ...keys.tenant]);
      });
      if (state === "idle") break;
      counts[state]++;
    }
    return Response.json(counts);
  } catch {
    return Response.json(
      { error: "Verarbeitung unterbrochen." },
      { status: 500 },
    );
  }
}
