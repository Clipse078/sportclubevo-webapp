import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";
import { FinanceCommitmentsPage } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default function Page(props: Pick<Parameters<typeof FinanceCommitmentsPage>[0], "searchParams">) {
  return <FinanceCommitmentsPage searchParams={props.searchParams} SceWorkspaceChrome={SceWorkspaceChrome} FinanceWorkspaceTabs={FinanceWorkspaceTabs} />;
}
