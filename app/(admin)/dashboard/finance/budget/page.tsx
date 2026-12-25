import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";
import { FinanceBudgetPage } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default function Page(props: Pick<Parameters<typeof FinanceBudgetPage>[0], "searchParams">) {
  return <FinanceBudgetPage searchParams={props.searchParams} SceWorkspaceChrome={SceWorkspaceChrome} FinanceWorkspaceTabs={FinanceWorkspaceTabs} />;
}
