import { getTranslations } from "next-intl/server";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { PlanningPage } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default async function Page(props: Pick<Parameters<typeof PlanningPage>[0], "searchParams">) {
  return <PlanningPage searchParams={props.searchParams} header={{title:(await getTranslations("Finance.financeHub"))("planning")}} SceWorkspaceChrome={SceWorkspaceChrome} />;
}
