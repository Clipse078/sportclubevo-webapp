import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";
import { FinanceActualsPage } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default function Page(props: Pick<Parameters<typeof FinanceActualsPage>[0], "searchParams">) {
  return <FinanceActualsPage searchParams={props.searchParams} SceWorkspaceChrome={SceWorkspaceChrome} FinanceWorkspaceTabs={FinanceWorkspaceTabs} />;
}
