import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";
import { FinanceForecastPage } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default function Page(props: Pick<Parameters<typeof FinanceForecastPage>[0], "searchParams">) {
  return <FinanceForecastPage searchParams={props.searchParams} SceWorkspaceChrome={SceWorkspaceChrome} FinanceWorkspaceTabs={FinanceWorkspaceTabs} />;
}
