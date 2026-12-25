import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { BankingPage } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default function Page() {
  return <BankingPage SceWorkspaceChrome={SceWorkspaceChrome} />;
}
