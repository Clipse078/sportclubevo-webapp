import { prisma, moduleReadClient } from "@/lib/db/prisma";
import { sharedClubRead } from "@/lib/db/shared-club-read";
import { capacityPreview } from "@/lib/db/preview-capacity";
import { requireFinanceView, type FinanceAuthContext } from "../finance-authorization";
import { getEnabledFinanceCapabilities } from "../services/finance-capability-service";
import { getFinanceConfiguration, loadFinanceSetupSnapshot } from "../services/finance-configuration-service";

const readSetup = sharedClubRead(async tenantId => {
  const db = moduleReadClient();
  const [configuration, financeYearCount, enabledCapabilities] = await Promise.all([
    getFinanceConfiguration(db, tenantId),
    db.financeYear.count({ where: { tenantId } }),
    getEnabledFinanceCapabilities(db, tenantId),
  ]);
  return { snapshot: { configuration, financeYearCount, enabledCapabilityCount: enabledCapabilities.size }, enabledCapabilities };
});

export async function financeWorkspaceSetup(ctx: FinanceAuthContext) {
  if (capacityPreview()) {
    requireFinanceView(ctx);
    return readSetup(ctx.tenantId);
  }
  const snapshot = await loadFinanceSetupSnapshot(prisma, ctx);
  const enabledCapabilities = await getEnabledFinanceCapabilities(prisma, ctx.tenantId);
  return { snapshot, enabledCapabilities };
}
