"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Dialog } from "@/components/ui/Dialog";
import { Button } from "@/components/ui/Button";
import { buildWorkspaceBreadcrumbs } from "@/lib/workspace/breadcrumbs";
import type { WorkspaceFolderDto } from "@/lib/workspace/dto";
import type { WorkspaceDocumentListItemDto } from "@/lib/workspace/document-dto";
import {
  createWorkspaceBatchMovePlan,
  executeWorkspaceBatchMove,
  previewWorkspaceBatchMove,
  type WorkspaceBatchMovePlan,
  type WorkspaceBatchMovePreview,
  type WorkspaceBatchMoveResult,
} from "@/lib/workspace/ui/workspace-batch-move";

type Props = {
  documents: readonly WorkspaceDocumentListItemDto[];
  folders: WorkspaceFolderDto[];
  scopeValid: boolean;
  onClose: (attempted: boolean) => void;
};

type Phase = "choose" | "previewing" | "ready" | "blocked" | "moving" | "done";

function flattenFolders(items: WorkspaceFolderDto[]): WorkspaceFolderDto[] {
  return items.flatMap(folder => [folder, ...flattenFolders(folder.children)]);
}

export function WorkspaceBatchMoveDialog({ documents, folders, scopeValid, onClose }: Props) {
  const t = useTranslations("Workspace.batchMove");
  const router = useRouter();
  const targetLabelId = useId();
  const [destination, setDestination] = useState("");
  const [phase, setPhase] = useState<Phase>("choose");
  const [preview, setPreview] = useState<WorkspaceBatchMovePreview | null>(null);
  const [confirmedPlan, setConfirmedPlan] = useState<WorkspaceBatchMovePlan | null>(null);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<WorkspaceBatchMoveResult | null>(null);
  const operation = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const busy = phase === "previewing" || phase === "moving";
  const options = flattenFolders(folders).filter(folder => folder.id !== documents[0]?.folderId);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; operation.current?.abort(); };
  }, []);

  // A list or permission refresh invalidates the preview and cancels remaining requests.
  useEffect(() => {
    if (!scopeValid) operation.current?.abort();
  }, [scopeValid]);

  function close() {
    if (operation.current || busy) return;
    onClose(Boolean(result));
    if (result) router.refresh();
  }

  function choose(id: string) {
    setDestination(id);
    setPreview(null);
    setConfirmedPlan(null);
    setPhase("choose");
  }

  async function checkImpact() {
    if (operation.current || !scopeValid || !options.some(folder => folder.id === destination)) return;
    const plan = createWorkspaceBatchMovePlan(documents, destination);
    if (!plan) return;
    const controller = new AbortController();
    operation.current = controller;
    setPhase("previewing");
    setConfirmedPlan(null);
    const next = await previewWorkspaceBatchMove(plan, fetch, controller.signal);
    if (operation.current === controller) operation.current = null;
    if (!mounted.current) return;
    setPreview(next);
    if (next.allowed && !controller.signal.aborted) {
      setConfirmedPlan(plan);
      setPhase("ready");
    } else setPhase("blocked");
  }

  async function performMove() {
    if (operation.current || !scopeValid || phase !== "ready" || !confirmedPlan || confirmedPlan.destinationFolderId !== destination || !options.some(folder => folder.id === destination)) return;
    const controller = new AbortController();
    operation.current = controller;
    setPhase("moving");
    setProgress(0);
    const next = await executeWorkspaceBatchMove(confirmedPlan, fetch, controller.signal, count => {
      if (mounted.current) setProgress(count);
    });
    if (operation.current === controller) operation.current = null;
    if (!mounted.current) return;
    setResult(next);
    setPhase("done");
  }

  const displayName = (id: string | null) => documents.find(document => document.id === id)?.name ?? "";
  const canCheck = scopeValid && !!destination && options.some(folder => folder.id === destination) && !busy;
  return (
    <Dialog open onClose={close} title={t("title", { count: documents.length })} description={t("description")}
      footer={<>
        <Button variant="secondary" className="max-md:min-h-11" disabled={busy} onClick={close}>{t(result ? "closeRefresh" : "cancel")}</Button>
        {phase === "ready" && scopeValid ? <Button variant="primary" className="max-md:min-h-11" onClick={() => void performMove()}>{t("confirm")}</Button> :
          phase !== "done" && phase !== "moving" ? <Button variant="primary" className="max-md:min-h-11" loading={phase === "previewing"} disabled={!canCheck} onClick={() => void checkImpact()}>{t("check")}</Button> : null}
      </>}
    >
      <div className="space-y-4">
        <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-[var(--border)] p-3 text-sm text-[var(--text)]" aria-label={t("selectedFiles")}>
          {documents.map(document => <li key={document.id} className="break-words">{document.name}</li>)}
        </ul>
        <label htmlFor={targetLabelId} className="block text-sm font-medium text-[var(--text)]">{t("destination")}</label>
        <select id={targetLabelId} value={destination} disabled={busy || phase === "done" || !scopeValid} onChange={event => choose(event.target.value)}
          className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
          <option value="">{t("chooseFolder")}</option>
          {options.map(folder => <option key={folder.id} value={folder.id}>{buildWorkspaceBreadcrumbs(folders, folder.id).map(item => item.name).join(" / ") || folder.name}</option>)}
        </select>
        {!scopeValid && phase !== "done" ? <p role="alert" className="text-sm text-[var(--sce-danger)]">{t("scopeChanged")}</p> : null}
        {phase === "previewing" ? <p role="status" className="text-sm">{t("checking")}</p> : null}
        {phase === "blocked" && scopeValid ? <p role="alert" className="text-sm text-[var(--sce-danger)]">{t(preview?.allowed === false && preview.reason === "denied" ? "denied" : "unavailable")}</p> : null}
        {phase === "ready" && scopeValid && preview?.allowed === true ? <div className="space-y-2">
          <p role="status" className="text-sm font-medium">{t("ready", { count: documents.length })}</p>
          {preview.reductionCount > 0 ? <p className="text-sm text-[var(--sce-warning)]">{t("reduction", { count: preview.reductionCount })}</p> : null}
          <p className="text-sm text-[var(--text-2)]">{t("confirmHint")}</p>
        </div> : null}
        {phase === "moving" ? <p role="status" className="text-sm">{t("progress", { count: progress, total: documents.length })}</p> : null}
        {result ? <div role="status" className="space-y-2 rounded-lg border border-[var(--border)] p-3 text-sm">
          <p className="font-medium">{t("moved", { count: result.moved.length, total: documents.length })}</p>
          {result.rejected ? <p className="break-words text-[var(--sce-danger)]">{t("rejected", { name: displayName(result.rejected) })}</p> : null}
          {result.unconfirmed ? <p className="break-words text-[var(--sce-warning)]">{t("unconfirmed", { name: displayName(result.unconfirmed) })}</p> : null}
          {result.notAttempted.length ? <p>{t("notAttempted", { count: result.notAttempted.length })}</p> : null}
          <p className="text-[var(--text-2)]">{t("refreshHint")}</p>
        </div> : null}
      </div>
    </Dialog>
  );
}
