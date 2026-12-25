import { FinanceActualsPage } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default function Page(props: Pick<Parameters<typeof FinanceActualsPage>[0], "searchParams">) {
  return <FinanceActualsPage searchParams={props.searchParams} />;
}
