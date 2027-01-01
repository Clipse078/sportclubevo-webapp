import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";
import { loadFinanceBudgetPageNode } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default async function Page(props: Pick<Parameters<typeof loadFinanceBudgetPageNode>[0], "searchParams">) {
  return loadFinanceBudgetPageNode({searchParams:props.searchParams, SceWorkspaceChrome, FinanceWorkspaceTabs});
}
