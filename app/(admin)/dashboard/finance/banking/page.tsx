import { getTranslations } from "next-intl/server";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { BankingPage } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default async function Page() {
  return <BankingPage header={{title:(await getTranslations("Finance.financeHub"))("banking")}} SceWorkspaceChrome={SceWorkspaceChrome} />;
}
