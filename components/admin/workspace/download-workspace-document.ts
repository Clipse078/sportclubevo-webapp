/** Use the authenticated download endpoint directly. Preserve the server filename. */
export function downloadWorkspaceDocument(documentId: string, versionId?: string) {
  const anchor = window.document.createElement("a");
  const query = versionId === undefined ? "" : "?versionId=" + encodeURIComponent(versionId);
  anchor.href = "/api/workspace/documents/" + encodeURIComponent(documentId) + "/download" + query;
  anchor.download = "";
  anchor.hidden = true;
  window.document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
  }
}
