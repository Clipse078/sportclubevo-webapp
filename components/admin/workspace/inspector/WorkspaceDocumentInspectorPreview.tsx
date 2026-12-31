"use client";

import NextImage from "next/image";
import { useEffect, useState } from "react";
import { Maximize2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { WorkspaceDocumentInspectorDocumentDto } from "@/lib/workspace/document-inspector/document-inspector-dto";
import {
  resolveWorkspaceFileType,
  type WorkspaceFileCategory,
} from "@/lib/workspace/file-type-util";
import { WorkspaceFileIcon } from "@/components/admin/workspace/WorkspaceFileIcon";
import {
  WorkspaceVersionScanBadge,
  workspaceScanBlocksContentDelivery,
} from "@/components/admin/workspace/WorkspaceVersionScanBadge";
import { Dialog } from "@/components/ui/Dialog";
import { isWorkspaceInlinePreviewSupported } from "@/lib/workspace/storage/preview-policy";
import { readWorkspacePreview, workspacePinnedPreviewUrl, WORKSPACE_INSPECTOR_PREVIEW_LIMIT } from "@/lib/workspace/preview-client";

type Props = {
  document: WorkspaceDocumentInspectorDocumentDto;
  folderName?: string;
};

function PreviewBlockedNotice({
  scan,
  reasonKey,
}: {
  scan: NonNullable<WorkspaceDocumentInspectorDocumentDto["currentVersion"]>["scan"];
  reasonKey: string;
}) {
  const t = useTranslations("Workspace.scan");
  return (
    <div
      className="flex min-h-[7rem] flex-col items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-4 text-center"
      data-testid="workspace-inspector-preview-blocked"
    >
      <WorkspaceVersionScanBadge scan={scan} />
      <p className="text-xs text-[var(--text-2)]">
        {reasonKey === "blocked"
          ? t("previewBlockedInfected")
          : reasonKey === "checkFailed"
            ? t("previewBlockedCheckFailed")
            : t("previewBlockedGeneric")}
      </p>
    </div>
  );
}

type PreviewProps = {documentId:string;versionId:string;mimeType:string;sizeBytes:number;name:string;category:"image"|"pdf"};

function LoadedPreview({documentId,versionId,mimeType,sizeBytes,name,category,onRetry}:PreviewProps & {onRetry:()=>void}) {
  const t=useTranslations("Workspace.preview");
  const [result,setResult]=useState<{kind:"loading"}|{kind:"error"}|{kind:"ready";url:string}>({kind:"loading"});
  const [expanded,setExpanded]=useState(false);
  useEffect(()=>{
    let active=true, url:string|undefined;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),20000);
    readWorkspacePreview({documentId,versionId,mimeType,sizeBytes,signal:controller.signal}).then(blob=>{
      if (!active || controller.signal.aborted) return;
      url=URL.createObjectURL(blob);
      setResult({kind:"ready",url});
    }).catch(()=>{if(active)setResult({kind:"error"})}).finally(()=>clearTimeout(timer));
    return ()=>{active=false;clearTimeout(timer);controller.abort();if(url)URL.revokeObjectURL(url)};
  },[documentId,versionId,mimeType,sizeBytes]);

  if(result.kind==="loading")return <div role="status" className="flex min-h-28 items-center justify-center gap-2 rounded-xl bg-[var(--surface-2)] p-3 text-xs text-[var(--muted)]">
    <div aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--blue)]"/>
    {t("loadingPreview")}
  </div>;
  if(result.kind==="error")return <div role="status" data-testid="workspace-inspector-preview-error" className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-center">
    <WorkspaceFileIcon category={category} size="lg"/>
    <p className="text-xs text-[var(--muted)]">{t("previewNotAvailable")}</p>
    <button type="button" onClick={onRetry} className="fca-button-secondary min-h-11" data-testid="workspace-inspector-preview-retry">{t("retryPreview")}</button>
  </div>;
  const previewUrl = result.url;
  function content(large:boolean) {
    return category==="image"
      ? <NextImage unoptimized loading="eager" width={960} height={720} src={previewUrl} alt={name} className={large?"h-auto max-h-[65vh] max-w-full object-contain":"h-auto max-h-40 w-full object-contain"} onError={()=>setResult({kind:"error"})}/>
      : <iframe title={name} src={result.kind==="ready"?result.url:undefined} className={large?"h-[70vh] w-full border-0 bg-white":"h-40 w-full border-0 bg-white"} onError={()=>setResult({kind:"error"})}/>;
  }
  return <>
    <div data-testid="workspace-inspector-preview-ready" className="relative flex min-h-28 items-center justify-center overflow-hidden rounded-xl bg-[var(--surface-2)]">
      <button type="button" className="absolute right-2 top-2 z-10 inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)]/90 text-[var(--text-2)] hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]" aria-label={t("expandPreview")} data-testid="workspace-inspector-preview-expand" onClick={()=>setExpanded(true)}>
        <Maximize2 className="h-4 w-4" aria-hidden="true"/>
      </button>
      {content(false)}
    </div>
    <Dialog open={expanded} onClose={()=>setExpanded(false)} title={name} size={category==="pdf"?"workspace":"lg"}>
      {expanded?<div className="flex max-h-[70vh] items-center justify-center overflow-auto bg-[var(--surface-2)] p-2">{content(true)}</div>:null}
    </Dialog>
  </>;
}

function CompactVersionPreview(props:PreviewProps) {
  const t=useTranslations("Workspace.preview");
  const [retry,setRetry]=useState(0);
  if(props.sizeBytes>WORKSPACE_INSPECTOR_PREVIEW_LIMIT)return <div className="flex flex-col gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs text-[var(--text-2)]">
    <p>{t("previewTooLarge")}</p>
    <a className="fca-button-secondary min-h-11" href={workspacePinnedPreviewUrl(props.documentId,props.versionId)} target="_blank" rel="noopener noreferrer">{t("openPreview")}</a>
  </div>;
  return <LoadedPreview key={retry} {...props} onRetry={()=>setRetry(a=>a+1)}/>;
}

function CompactFallbackPreview({
  category,
  label,
}: {
  category: WorkspaceFileCategory;
  label: string;
}) {
  const t = useTranslations("Workspace.preview");
  return (
    <div className="flex min-h-[5rem] items-center gap-3 rounded-xl border border-[var(--border)]/80 bg-[var(--surface-2)]/80 px-3 py-3">
      <WorkspaceFileIcon category={category} size="md" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-[var(--text)]">{label}</p>
        <p className="text-xs text-[var(--text-2)]">{t("previewNotAvailableHint")}</p>
      </div>
    </div>
  );
}

export function WorkspaceDocumentInspectorPreview({ document }: Props) {
  const ft = useTranslations("Workspace.fileTypes");
  const currentVersion = document.currentVersion;
  const scan = currentVersion?.scan;
  const mimeType = currentVersion?.mimeType ?? "application/octet-stream";
  const fileTypeInfo = resolveWorkspaceFileType(mimeType, currentVersion?.filename);

  function categoryLabel(): string {
    switch (fileTypeInfo.category) {
      case "pdf":
        return ft("pdf");
      case "word":
        return ft("word");
      case "excel":
        return ft("excel");
      case "powerpoint":
        return ft("powerpoint");
      case "image":
        return ft("image");
      case "text":
        return ft("text");
      default:
        return ft("unknown");
    }
  }

  const label = categoryLabel();

  if (workspaceScanBlocksContentDelivery(scan)) {
    const reason =
      scan?.contentAvailabilityReason === "BLOCKED"
        ? "blocked"
        : scan?.contentAvailabilityReason === "CHECK_FAILED"
          ? "checkFailed"
          : "generic";
    return <PreviewBlockedNotice scan={scan} reasonKey={reason} />;
  }

  if (currentVersion && document.currentVersionId===currentVersion.id && document.availableActions.preview &&
      isWorkspaceInlinePreviewSupported(mimeType) && (fileTypeInfo.category==="image" || fileTypeInfo.category==="pdf")) {
    return <CompactVersionPreview key={document.id+":"+currentVersion.id} documentId={document.id} versionId={currentVersion.id} mimeType={mimeType} sizeBytes={currentVersion.sizeBytes} name={document.name} category={fileTypeInfo.category}/>;
  }
  return <CompactFallbackPreview category={fileTypeInfo.category} label={label} />;
}
