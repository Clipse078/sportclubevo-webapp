import { getTranslations } from "next-intl/server";
import { loadWorkspaceDocumentInspectorPayload } from "@/lib/workspace/document-inspector/load-workspace-document-inspector";
import type { WorkspaceDocumentListItemDto } from "@/lib/workspace/document-dto";
import { workspacePinnedDownloadUrl } from "@/lib/workspace/preview-client";
import { WorkspaceDocumentInspectorPreview } from "./inspector/WorkspaceDocumentInspectorPreview";
import { WorkspaceVersionScanBadge } from "./WorkspaceVersionScanBadge";
import { formatWorkspaceFileSize } from "./workspace-document-formatters";

/** For an explicitly readable document with no readable parent: no folder
 * name, ID, navigation, upload or mutation controls are sent to the client. */
export async function WorkspaceDirectDocumentPanel({tenantId, document, locale, timeZone}:{tenantId:string;document:WorkspaceDocumentListItemDto;locale:string;timeZone:string}){
  const t=await getTranslations("Workspace.preview");
  const payload=await loadWorkspaceDocumentInspectorPayload({tenantId,document:{...document,folderId:null},folderName:"",locale,timeZone,tenantCanDelete:false});
  const doc={...payload.document,folderId:null};
  return <section className="mx-auto max-w-3xl space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6" data-testid="workspace-direct-document">
    <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{doc.name}</h2>
    {doc.currentVersion && <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--text-2)]">v{doc.currentVersion.versionNumber} · {formatWorkspaceFileSize(doc.currentVersion.sizeBytes)} <WorkspaceVersionScanBadge scan={doc.currentVersion.scan}/></div>}
    <WorkspaceDocumentInspectorPreview document={doc}/>
    {doc.availableActions.download && doc.currentVersion && doc.currentVersion.id===doc.currentVersionId && <a className="fca-button-primary inline-flex min-h-11 items-center" href={workspacePinnedDownloadUrl(doc.id,doc.currentVersion.id)}>{t("downloadButton")}</a>}
  </section>;
}
