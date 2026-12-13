import { prisma } from "@/lib/db/prisma";
import type { loadFinanceWorkspaceContext } from "@/lib/finance/server/finance-page-context";
import { loadPeriodActivity } from "@/lib/finance/services/finance-management-reporting-query-service";
import { PeriodActivity } from "./PeriodActivity";

type Props = {
  workspace: Awaited<ReturnType<typeof loadFinanceWorkspaceContext>>;
  yearId: string | null;
};
export async function FinanceActivity({workspace, yearId}:Props) {
  if (!workspace.showActualsNav && !workspace.enabledCapabilities.has("REPORTING")) return null;
  const activity = await loadPeriodActivity(prisma,workspace.ctx,yearId);
  if (!activity) return null;
  return <PeriodActivity key={activity.id} {...activity} locale={workspace.formattingLocale}/>;
}
