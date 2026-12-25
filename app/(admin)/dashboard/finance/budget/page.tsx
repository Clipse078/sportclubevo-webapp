import { FinanceBudgetPage } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default function Page(props: Pick<Parameters<typeof FinanceBudgetPage>[0], "searchParams">) {
  return <FinanceBudgetPage searchParams={props.searchParams} />;
}
