import { prisma } from "@/lib/db/prisma";
import type { loadFinanceWorkspaceContext } from "@/lib/finance/server/finance-page-context";
import { loadPeriodActivity } from "@/lib/finance/services/finance-management-reporting-query-service";
import { PeriodActivity } from "./PeriodActivity";

type Workspace = Awaited<ReturnType<typeof loadFinanceWorkspaceContext>>;

export async function readFinanceActivity(workspace: Workspace, yearId: string | null) {
  if (!workspace.showActualsNav && !workspace.enabledCapabilities.has("REPORTING")) return null;
  return loadPeriodActivity(prisma, workspace.ctx, yearId);
}

export function FinanceActivityPresentation({activity, locale}: {
  activity: Awaited<ReturnType<typeof readFinanceActivity>>;
  locale: Workspace["formattingLocale"];
}) {
  return activity ? <PeriodActivity key={activity.id} {...activity} locale={locale}/> : null;
}

type Props = {
  workspace: Awaited<ReturnType<typeof loadFinanceWorkspaceContext>>;
  yearId: string | null;
};
export async function FinanceActivity({workspace, yearId}:Props) {
  const activity = await readFinanceActivity(workspace, yearId);
  return <FinanceActivityPresentation activity={activity} locale={workspace.formattingLocale}/>;
}
