import { PlanningPage } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default function Page(props: Pick<Parameters<typeof PlanningPage>[0], "searchParams">) {
  return <PlanningPage searchParams={props.searchParams} />;
}
