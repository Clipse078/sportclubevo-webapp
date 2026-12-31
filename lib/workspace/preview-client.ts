import { matchesWorkspaceInlinePreviewMime, workspaceInlinePreviewMime } from "./storage/preview-policy";

export const WORKSPACE_INSPECTOR_PREVIEW_LIMIT = 16 * 1024 * 1024;
export function workspacePinnedPreviewUrl(documentId:string,versionId:string) {
  return "/api/workspace/documents/"+encodeURIComponent(documentId)+"/preview?versionId="+encodeURIComponent(versionId);
}
export function workspacePinnedDownloadUrl(documentId:string,versionId:string) {
  return "/api/workspace/documents/"+encodeURIComponent(documentId)+"/download?versionId="+encodeURIComponent(versionId);
}

/** Read only the exact selected immutable version and only a bounded body.
 * A denied request, redirect or provider MIME mismatch never becomes an iframe. */
export async function readWorkspacePreview(
  input:{documentId:string;versionId:string;mimeType:string;sizeBytes:number;signal:AbortSignal},
  transport:typeof fetch = fetch,
):Promise<Blob> {
  const mime=workspaceInlinePreviewMime(input.mimeType);
  if (!mime || !input.documentId || !input.versionId || !Number.isSafeInteger(input.sizeBytes) ||
      input.sizeBytes<0 || input.sizeBytes>WORKSPACE_INSPECTOR_PREVIEW_LIMIT) throw new Error("Preview unavailable");
  const res=await transport(workspacePinnedPreviewUrl(input.documentId,input.versionId), {
    signal:input.signal,credentials:"same-origin",cache:"no-store",redirect:"error",
  });
  const advertised=res.headers.get("content-length");
  if (!res.ok || !matchesWorkspaceInlinePreviewMime(mime,res.headers.get("content-type")??"") ||
      (advertised!==null && (!Number.isSafeInteger(Number(advertised)) || Number(advertised)<0 || Number(advertised)>WORKSPACE_INSPECTOR_PREVIEW_LIMIT))) {
    void res.body?.cancel().catch(()=>{});
    throw new Error("Preview unavailable");
  }
  const reader=res.body?.getReader();
  if (!reader) throw new Error("Preview unavailable");
  const chunks:BlobPart[]=[];
  let total=0;
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if (done) break;
      total+=value.byteLength;
      if (total>WORKSPACE_INSPECTOR_PREVIEW_LIMIT) throw new Error("Preview too large");
      chunks.push(new Uint8Array(value).buffer);
    }
    if (input.signal.aborted || total!==input.sizeBytes) throw new Error("Preview changed");
    return new Blob(chunks,{type:mime});
  } catch(error) {
    void reader.cancel().catch(()=>{});
    throw error;
  } finally { reader.releaseLock(); }
}
