import type { WorkspaceDocumentListItemDto } from "@/lib/workspace/document-dto";

export type WorkspaceFileFilter = "all" | "pdf" | "image" | "other" | "unversioned";
export type WorkspaceFileSort = "original" | "name" | "modified";

function normalize(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

function documentKind(document: WorkspaceDocumentListItemDto): Exclude<WorkspaceFileFilter, "all"> {
  if (!document.currentVersion) return "unversioned";
  const mime = document.currentVersion.mimeType.toLowerCase();
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "image";
  return "other";
}

/** Work only on the already-authorized current folder DTOs. Never fetch or
 * infer additional rows, filenames, or counts for non-readable resources. */
export function discoverWorkspaceFiles(documents: readonly WorkspaceDocumentListItemDto[], input: {
  query: string; filter: WorkspaceFileFilter; sort: WorkspaceFileSort; locale: string;
}) {
  const terms = normalize(input.query.trim()).split(/\s+/).filter(Boolean);
  const visible = documents.filter(document => {
    if (input.filter !== "all" && documentKind(document) !== input.filter) return false;
    const haystack = normalize(document.name + " " + (document.currentVersion?.filename ?? ""));
    return terms.every(term => haystack.includes(term));
  });
  if (input.sort === "original") return visible;
  const byName = new Intl.Collator(input.locale, { sensitivity: "base", numeric: true });
  const names = (a: WorkspaceDocumentListItemDto, b: WorkspaceDocumentListItemDto) =>
    byName.compare(a.name, b.name) || a.id.localeCompare(b.id);
  return visible.sort(input.sort === "name" ? names : (a, b) =>
    new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime() || names(a, b));
}
