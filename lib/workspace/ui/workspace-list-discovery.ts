import type { WorkspaceFolderDto } from "@/lib/workspace/dto";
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
    if (!terms.length) return true;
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

/** Filter only the server-authorized folder tree, retaining readable ancestors
 * as navigation context. Do not synthesize hidden ancestors or fetch children. */
export function discoverWorkspaceFolders(folders: readonly WorkspaceFolderDto[], input: {
  query: string; sort: "original" | "name"; locale: string;
}): { folders: WorkspaceFolderDto[]; matches: number } {
  const terms = normalize(input.query.trim()).split(/\s+/).filter(Boolean);
  const collator = input.sort === "name" ? new Intl.Collator(input.locale, { sensitivity: "base", numeric: true }) : null;
  let matches = 0;
  function visit(nodes: readonly WorkspaceFolderDto[]): WorkspaceFolderDto[] {
    const visible: WorkspaceFolderDto[] = [];
    for (const node of nodes) {
      const children = visit(node.children);
      const label = terms.length ? normalize(node.name) : "";
      const matched = terms.every(term => label.includes(term));
      if (matched) matches++;
      if (matched || children.length) visible.push({ ...node, children });
    }
    if (collator) visible.sort((a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id));
    return visible;
  }
  return { folders: visit(folders), matches };
}
