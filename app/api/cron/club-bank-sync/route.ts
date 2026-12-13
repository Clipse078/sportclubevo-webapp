import { prisma } from "@/lib/db/prisma";
import { isExternalSideEffectConfigured } from "@/lib/server/external-side-effect-policy";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { syncBank } from "@/lib/finance/invoicing/bank-sync";
import { providers, unrestricted } from "@/lib/finance/invoicing/blink";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(req: Request) {
  if (
    !isExternalSideEffectConfigured("cron", ["CRON_SECRET"]) ||
    req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  const banks=providers();
  if (!banks.length) return Response.json({ enabled: false });
  const links = await prisma.clubBankLink.findMany({
    where: {
      state: { in: ["ACTIVE", "RETRY"] },
      AND: [{OR:banks.map(p=>({provider:p.id,...(!unrestricted(p) ? {tenantId:{in:p.tenantIds ?? []}} : {})}))}],
      OR: [
        { attemptedAt: null },
        { attemptedAt: { lt: new Date(Date.now() - 6 * 3600000) } },
      ],
    },
    orderBy: { attemptedAt: { sort: "asc", nulls: "first" } },
    take: 3,
  });
  const totals = { synced: 0, failed: 0 };
  await Promise.all(
    links.map(async (l) => {
      const { actorId: userId, tenantId } = l;
      try {
        const [user, tenant] = await Promise.all([
          prisma.user.findFirst({
            where: { id: userId, isActive: true },
            select: { id: true },
          }),
          prisma.tenant.findFirst({
            where: { id: tenantId, status: "ACTIVE" },
            select: { id: true },
          }),
        ]);
        if (!user || !tenant) throw Error();
        const keys = await createEffectivePermissionResolver(
          prisma,
        ).getEffectivePermissions({ tenantId, userId });
        await syncBank(
          prisma,
          {
            tenantId,
            userId,
            permissionKeys: new Set([...keys.platform, ...keys.tenant]),
          },
          l,
          { ip: "AUTO", agent: "AUTO" },
        );
        totals.synced++;
      } catch {
        totals.failed++;
        await prisma.clubBankLink.updateMany({
          where: {
            id: l.id,
            tenantId,
            state: { in: ["ACTIVE", "RETRY"] },
            attemptedAt: l.attemptedAt,
          },
          data: { state: "RETRY", attemptedAt: new Date() },
        });
      }
    }),
  );
  return Response.json(totals);
}
