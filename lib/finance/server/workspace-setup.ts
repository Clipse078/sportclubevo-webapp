import { prisma, moduleReadClient } from "@/lib/db/prisma";
import { sharedClubRead } from "@/lib/db/shared-club-read";
import { capacityPreview } from "@/lib/db/preview-capacity";
import { requireFinanceView, type FinanceAuthContext } from "../finance-authorization";
import { getEnabledFinanceCapabilities } from "../services/finance-capability-service";
import { getFinanceConfiguration } from "../services/finance-configuration-service";

async function querySetup(db: ReturnType<typeof moduleReadClient>, tenantId: string) {
  const [configuration, financeYearCount, enabledCapabilities] = await Promise.all([
    getFinanceConfiguration(db, tenantId),
    db.financeYear.count({ where: { tenantId } }),
    getEnabledFinanceCapabilities(db, tenantId),
  ]);
  return { snapshot: { configuration, financeYearCount, enabledCapabilityCount: enabledCapabilities.size }, enabledCapabilities };
}

const readSetup = sharedClubRead(tenantId => querySetup(moduleReadClient(), tenantId));

export async function financeWorkspaceSetup(ctx: FinanceAuthContext) {
  requireFinanceView(ctx);
  return capacityPreview() ? readSetup(ctx.tenantId) : querySetup(prisma, ctx.tenantId);
}
