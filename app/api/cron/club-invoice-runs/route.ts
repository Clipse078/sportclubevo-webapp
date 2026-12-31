import { prisma } from "@/lib/db/prisma";
import { isExternalSideEffectConfigured } from "@/lib/server/external-side-effect-policy";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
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
        const club = await prisma.tenant.findFirst({
          where: { id: tenantId, status: "ACTIVE" }, select: { key: true },
        });
        if (!club) return new Set<string>();
        const rights=await readFreshRecordSources(prisma,{tenantId,tenantKey:club.key,userId});
        if(!rights) return new Set<string>();
        return {
          permissionKeys:new Set([...rights.platform,...rights.tenant].filter(key=>!rights.denied.has(key))),
          deniedPermissionKeys:rights.denied,
        };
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
