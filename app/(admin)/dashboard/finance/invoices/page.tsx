import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { ClubInvoicesPage } from "./WorkspaceView";
export const dynamic = "force-dynamic";
export default async function Page(props: Pick<Parameters<typeof ClubInvoicesPage>[0],"searchParams">) {
  return <ClubInvoicesPage searchParams={props.searchParams} header={{title:"Rechnungsverwaltung"}} SceWorkspaceChrome={SceWorkspaceChrome} />;
}
