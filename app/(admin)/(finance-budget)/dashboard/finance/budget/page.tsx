import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";
import { SeasonProvider } from "@/components/admin/finance/SeasonProvider";
import { currentFinanceSeason } from "@/lib/finance/server/current-finance-season";
import { loadFinanceBudgetPageNode } from "@/app/(admin)/dashboard/finance/budget/WorkspaceView";

export const dynamic = "force-dynamic";

export default async function Page(props: Pick<Parameters<typeof loadFinanceBudgetPageNode>[0], "searchParams">) {
  // The finance season and authorised page can resolve together. Keep the
  // existing provider and route loading surface, not a second async layout.
  const [period, content] = await Promise.all([
    currentFinanceSeason(),
    loadFinanceBudgetPageNode({searchParams:props.searchParams, SceWorkspaceChrome, FinanceWorkspaceTabs}),
  ]);
  return <SeasonProvider {...period}>{content}</SeasonProvider>;
}
